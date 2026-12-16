// Simulated payments use transactional storage and a public signing secret.
import {
  CHECKOUT_ID, COMPLETED_EVENT, INTENT_SUCCEEDED_EVENT, MAXIMUM_EXPIRY_MS, checkCreation, checkRefund, checkRequest, checkSheet, completedCheckout, copyMetadata,
  type CheckedLine, type CheckoutSummary, type Payments, type NativePayments, type RefundResult, type SimulatedCheckout, type SimulatedPayments,
} from "./checkout.ts";
import { SIGNATURE_HEADER, signatureFor, verify } from "./signature.ts";
import { local, moneyValue, portable, stableJson } from '../booking/values.ts';
import type { Context, TransactionalState } from '../booking/state.ts';

type TestPayments = Payments & NativePayments & { mode: "simulated"; simulated: SimulatedPayments; payment(id: string): Promise<CheckoutSummary | null> };

export const SIMULATED_WEBHOOK_SECRET = "whsec_simulated";

// A checkout (cs_sim_...) or a sheet payment (pi_sim_...), with what its request gave.
type Entry = {
  id: string;
  kind: "checkout" | "sheet";
  currency: string;
  lineItems: CheckedLine[];
  customerEmail: string | null;
  language: string | null;
  metadata: Record<string, string>;
  successUrl: string | null;
  cancelUrl: string | null;
  expiresAt: Date | null;
  amountTotal: number;
  createdAt: Date;
  paymentReference: string | null;
  cancelled?: boolean;
};
type Refund = { id: string; paymentReference: string; amount: number | null; settledAmount: number };
type Store = {
  checkouts: Map<string, Entry>;
  byReference: Map<string, Entry>;
  refunded: Map<string, number>;
  refunds: Map<string, Refund>;
  requests: Map<string, { fingerprint: string; result: unknown }>;
};

// One store per process, shared by every simulated client, so the checkout route, the payment page and the webhook route
// of a Next.js application (each its own module copy) see the same checkouts.
const REGISTRY = Symbol.for("clodhub.stripe-payments.simulated");

function store(): Store {
  const host = globalThis as unknown as Record<symbol, Store | undefined>;
  const found = host[REGISTRY] ??= { checkouts: new Map(), byReference: new Map(), refunded: new Map(), refunds: new Map(), requests: new Map() };
  found.requests ??= new Map();
  return found;
}

function randomHex(bytes: number): string {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function summaryOf(entry: Entry, now: Date): CheckoutSummary {
  return {
    id: entry.id,
    paid: entry.paymentReference !== null,
    status: entry.paymentReference ? 'paid' : entry.cancelled ? 'cancelled' : expired(entry, now) ? 'expired' : 'pending',
    amountTotal: moneyValue(entry.amountTotal, entry.currency),
    currency: entry.currency,
    metadata: copyMetadata(entry.metadata),
    paymentReference: entry.paymentReference,
    // As Stripe: a payment intent carries no email unless it was given one for the receipt.
    customerEmail: entry.kind === "checkout" ? entry.customerEmail : null,
  };
}

// As Stripe: a checkout at expiresAt, or 24 hours after creation when the request gave none; a sheet payment never.
function expired(entry: Entry, now: Date): boolean {
  if (entry.kind === "sheet") return false;
  const end = entry.expiresAt ? entry.expiresAt.getTime() : entry.createdAt.getTime() + MAXIMUM_EXPIRY_MS;
  return now.getTime() >= end;
}

// The event Stripe would send, with the fields completedCheckout reads: checkout.session.completed for a checkout,
// payment_intent.succeeded for a sheet payment (pi_ ids).
function eventFor(summary: CheckoutSummary, created: number): Record<string, unknown> {
  const metadata = copyMetadata(summary.metadata);
  const currency = summary.currency.toLowerCase();
  const object = summary.id.startsWith("pi_")
    ? {
        id: summary.id, object: "payment_intent", amount: summary.amountTotal.amountMinor, amount_received: summary.paid ? summary.amountTotal.amountMinor : 0, currency,
        metadata, receipt_email: summary.customerEmail, status: summary.paid ? "succeeded" : "requires_payment_method",
      }
    : {
        id: summary.id, object: "checkout.session", amount_total: summary.amountTotal.amountMinor, currency,
        customer_details: summary.customerEmail === null ? null : { email: summary.customerEmail }, customer_email: summary.customerEmail, metadata,
        mode: "payment", payment_intent: summary.paymentReference, payment_status: summary.paid ? "paid" : "unpaid", status: "complete",
      };
  return {
    id: `evt_sim_${randomHex(12)}`, object: "event", created, livemode: false,
    type: summary.id.startsWith("pi_") ? INTENT_SUCCEEDED_EVENT : COMPLETED_EVENT, data: { object },
  };
}

export type SimulatedOptions = { currency: string; now: () => Date; checkoutUrl: (id: string) => string;
  durable?: () => Promise<{ store: TransactionalState; context: Context }> };

export function simulatedPayments(options: SimulatedOptions): TestPayments {
  const { now, checkoutUrl } = options;
  const currency = options.currency.toUpperCase();
  const shared = store();
  const find = (shared: Store, id: unknown) => (typeof id === "string" ? shared.checkouts.get(id) : undefined);
  const providerError = (message: string) => ({ ok: false as const, code: "PROVIDER_ERROR" as const, message });
  const run = async <T>(operation: string, key: string, payload: unknown, action: (store: Store) => T): Promise<T> => {
    if (!options.durable) {
      const identity = stableJson([currency, operation, key]), fingerprint = stableJson(portable(payload, currency));
      const previous = shared.requests.get(identity);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw Object.assign(new Error('Payment key was reused with different fields'), { code: 'conflict' });
        return structuredClone(previous.result) as T;
      }
      const result = action(shared);
      shared.requests.set(identity, { fingerprint, result: structuredClone(result) });
      return result;
    }
    const { store, context } = await options.durable();
    return store.change(context, 'simulated-payments', operation, key, portable(payload, currency), current => {
      const state = local(current);
      const rows = new Map<string, Entry>((state?.checkouts ?? []).map((row: Entry) => [row.id, row]));
      const memory: Store = { checkouts: rows, byReference: new Map([...rows.values()].filter(row => row.paymentReference)
        .map(row => [row.paymentReference!, row])), refunds: new Map(state?.refunds ?? []),
        refunded: new Map((state?.refunded ?? []).map((row: { reference: string; amount: number }) => [row.reference, row.amount])), requests: new Map() };
      const result = action(memory);
      return { state: portable({ currency, checkouts: [...memory.checkouts.values()], refunds: [...memory.refunds.entries()],
        refunded: [...memory.refunded.entries()].map(([reference, amount]) => ({ reference, amount })) }, currency),
        result: portable(result, currency) };
    }).then(result => local(result));
  };
  const runPayment = async <T extends { ok: boolean }>(operation: string, key: string, payload: unknown, action: (store: Store) => T)
    : Promise<T | import('./checkout.ts').Failure> => {
    try { return await run(operation, key, payload, action); }
    catch (error) {
      return { ok: false, code: (error as { code?: string }).code === 'conflict' ? 'CONFLICT' : 'PROVIDER_ERROR',
        message: 'Simulated payment operation could not complete' };
    }
  };
  const inspect = async (id: string) => {
    if (!options.durable) return find(shared, id);
    const { store, context } = await options.durable();
    const state = local(await store.read(context, 'simulated-payments'));
    return state?.checkouts.find((row: Entry) => row.id === id) as Entry | undefined;
  };

  return {
    mode: "simulated",
    currency,
    signatureHeader: SIGNATURE_HEADER,
    publishableKey: null,

    async createCheckout(request) {
      const admission = checkCreation(request, now());
      if (admission) return admission;
      return runPayment<Awaited<ReturnType<Payments['createCheckout']>>>('checkout', request.idempotencyKey, request, shared => {
      const at = now();
      const checked = checkRequest(request, at, currency);
      if (!checked.ok) return checked;
      const { lineItems, customerEmail, language, metadata, successUrl, cancelUrl, expiresAt, amountTotal } = checked.request;
      const id = `cs_sim_${randomHex(12)}`;
      shared.checkouts.set(id, {
        id, kind: "checkout", currency, lineItems, customerEmail, language, metadata, successUrl, cancelUrl, expiresAt, amountTotal,
        createdAt: at, paymentReference: null,
      });
      return { ok: true, id, url: checkoutUrl(id) };
      });
    },

    async createSheetPayment(request) {
      const admission = checkCreation(request, now());
      if (admission) return admission;
      const result = await runPayment<{ ok: true; id: string } | import('./checkout.ts').Failure>('sheet', request.idempotencyKey, request, shared => {
      const checked = checkSheet(request, currency);
      if (!checked.ok) return checked;
      const { lineItems, customerEmail, metadata, amountTotal } = checked.request;
      const id = `pi_sim_${randomHex(12)}`;
      shared.checkouts.set(id, {
        id, kind: "sheet", currency, lineItems, customerEmail, language: null, metadata, successUrl: null, cancelUrl: null, expiresAt: null,
        amountTotal, createdAt: now(), paymentReference: null,
      });
      return { ok: true, id };
      });
      return result.ok ? { ...result, clientSecret: `${result.id}_secret_simulated`, customer: `cus_${result.id}`,
        ephemeralKey: `ek_${result.id}` } : result;
    },

    verifyEvent(rawBody, signature) {
      return verify(rawBody, signature, SIMULATED_WEBHOOK_SECRET, now());
    },

    completedCheckout(event) {
      return completedCheckout(event, currency);
    },

    async checkout(id) {
      const entry = await inspect(id);
      return entry ? summaryOf(entry, now()) : null;
    },
    async payment(id) {
      const entry = await inspect(id);
      return entry ? summaryOf(entry, now()) : null;
    },
    async cancelPayment(id) {
      return runPayment<Awaited<ReturnType<NativePayments['cancelPayment']>>>('cancel', id, { id }, shared => {
        const entry = find(shared, id);
        if (!entry || entry.kind !== 'sheet') return { ok: false, code: 'INVALID_REQUEST', message: 'Unknown native payment' };
        if (!entry.paymentReference) entry.cancelled = true;
        return { ok: true, payment: summaryOf(entry, now()) };
      });
    },

    async refund(request): Promise<RefundResult> {
      const admission = checkCreation(request, now());
      if (admission) return admission;
      return runPayment<RefundResult>('refund', request.idempotencyKey, request, shared => {
      const checked = checkRefund(request);
      if (!checked.ok) return providerError(checked.message);
      const { paymentReference, idempotencyKey, amount } = checked.refund;
      const earlier = shared.refunds.get(idempotencyKey);
      if (earlier) {
        if (earlier.paymentReference !== paymentReference || earlier.amount !== amount) {
          return providerError(`the idempotency key ${idempotencyKey} was first used with other values`);
        }
        return { ok: true, id: earlier.id, already: true, status: 'succeeded' };
      }
      const entry = shared.byReference.get(paymentReference);
      if (!entry) return providerError(`no payment ${paymentReference}`);
      const refunded = shared.refunded.get(paymentReference) ?? 0;
      const left = entry.amountTotal - refunded;
      if (request.amount && request.amount.currency !== entry.currency) return providerError('Refund currency does not match');
      if (left <= 0) {
        const previous = [...shared.refunds.values()].find(row => row.paymentReference === paymentReference);
        return previous ? { ok: true, id: previous.id, already: true, status: 'succeeded' } : providerError('No refund receipt is available');
      }
      const value = amount ?? left;
      if (value > left) return providerError(`the refund of ${value} is more than the ${left} left of the payment`);
      const id = `re_sim_${randomHex(12)}`;
      shared.refunded.set(paymentReference, refunded + value);
      shared.refunds.set(idempotencyKey, { id, paymentReference, amount, settledAmount: value });
      return { ok: true, id, already: false, status: 'succeeded' };
      });
    },
    async refundStatus(id) {
      let refunds = shared.refunds;
      let entries = [...shared.checkouts.values()];
      if (options.durable) {
        const { store, context } = await options.durable();
        const state = local(await store.read(context, 'simulated-payments'));
        refunds = new Map(state?.refunds ?? []);
        entries = state?.checkouts ?? [];
      }
      const refund = [...refunds.values()].find(row => row.id === id);
      if (!refund) return null;
      const entry = entries.find(row => row.paymentReference === refund.paymentReference);
      return entry ? { id, paymentReference: refund.paymentReference, amount: moneyValue(refund.settledAmount, entry.currency), status: 'succeeded' } : null;
    },

    simulated: {
      async complete(id) {
        return run('complete', String(id), { id }, shared => {
        const entry = find(shared, id);
        if (!entry) return { summary: null };
        if (entry.paymentReference === null && !entry.cancelled && !expired(entry, now())) {
          // A sheet payment is refunded by its own id, as Stripe refunds a payment intent; a checkout gets the intent it paid.
          entry.paymentReference = entry.kind === "sheet" ? entry.id : `pi_sim_${randomHex(12)}`;
          shared.byReference.set(entry.paymentReference, entry);
        }
        return { summary: summaryOf(entry, now()) };
        }).then(result => result.summary);
      },

      async signedEvent(summary) {
        const created = Math.floor(now().getTime() / 1000);
        const body = JSON.stringify(eventFor(summary, created));
        return { body, signature: await signatureFor(SIMULATED_WEBHOOK_SECRET, body, created) };
      },

      async details(id): Promise<SimulatedCheckout | null> {
        const entry = await inspect(id);
        if (!entry) return null;
        return {
          kind: entry.kind,
          summary: summaryOf(entry, now()),
          lineItems: entry.lineItems.map((line) => ({ ...line })),
          successUrl: entry.successUrl === null ? null : entry.successUrl.replaceAll(CHECKOUT_ID, entry.id),
          cancelUrl: entry.cancelUrl,
          expiresAt: entry.expiresAt ? new Date(entry.expiresAt.getTime()) : null,
          language: entry.language,
        };
      },
    },
  };
}
