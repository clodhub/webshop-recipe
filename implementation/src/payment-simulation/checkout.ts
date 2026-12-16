import type { CheckoutSummary, Failure } from '../../components/payments/server/index.ts';
export type {
  CheckoutRequest, CheckoutSummary, PaymentEvent, Failure, CheckoutResult,
  VerifyResult, RefundRequest, RefundResult, Payments,
} from '../../components/payments/server/index.ts';
export type { SheetRequest, SheetPayment, SheetResult, NativePayments } from '../../components/native-payments/server/index.ts';
import { instant, moneyValue, sumMoney, validateMoney } from '../booking/values.ts';

type Money = number;
export type LineItem = { name: string; description?: string; amount: Money; quantity?: number };
export type SimulatedCheckout = {
  kind: "checkout" | "sheet";
  summary: CheckoutSummary;
  lineItems: Array<LineItem & { quantity: number }>;
  successUrl: string | null;
  cancelUrl: string | null;
  expiresAt: Date | null;
  language: string | null;
};

export interface SimulatedPayments {
  complete(id: string): Promise<CheckoutSummary | null>;
  signedEvent(summary: CheckoutSummary): Promise<{ body: string; signature: string }>;
  details(id: string): Promise<SimulatedCheckout | null>;
}

export type CheckedLine = LineItem & { quantity: number };
export type CheckedRequest = {
  lineItems: CheckedLine[];
  customerEmail: string | null;
  language: string | null;
  metadata: Record<string, string>;
  successUrl: string;
  cancelUrl: string;
  expiresAt: Date | null;
  amountTotal: Money;
};

export const CHECKOUT_ID = "{CHECKOUT_ID}";
export const COMPLETED_EVENT = "checkout.session.completed";
export const INTENT_SUCCEEDED_EVENT = "payment_intent.succeeded";
export const MINIMUM_EXPIRY_MS = 30 * 60 * 1000;
export const MAXIMUM_EXPIRY_MS = 24 * 60 * 60 * 1000;

const REQUEST_FIELDS = new Set(["idempotencyKey", "requestedAt", "lineItems", "customerEmail", "language", "metadata", "successUrl", "cancelUrl", "expiresAt"]);
const LINE_FIELDS = new Set(["name", "description", "amount", "quantity"]);
const REFUND_FIELDS = new Set(["paymentReference", "idempotencyKey", "requestedAt", "amount"]);
const SHEET_FIELDS = new Set(["idempotencyKey", "requestedAt", "lineItems", "customerEmail", "metadata", "ephemeralKeyVersion"]);
// A Stripe API version: a date, then the release name from 2024 on (2020-08-27, 2026-02-25.clover).
export const API_VERSION_FORM = /^\d{4}-\d{2}-\d{2}(?:\.[a-z]+)?$/;
const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
const LANGUAGE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const REFERENCE = /^[A-Za-z0-9_]{1,255}$/;
// Printable ASCII without surrounding spaces: what an HTTP header carries unchanged.
const IDEMPOTENCY_KEY = /^[\x21-\x7E](?:[\x20-\x7E]{0,253}[\x21-\x7E])?$/;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// A copy that keeps every key as its own property, "__proto__" included.
export function copyMetadata(metadata: Record<string, string>): Record<string, string> {
  const copy: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata)) {
    Object.defineProperty(copy, key, { value, enumerable: true, writable: true, configurable: true });
  }
  return copy;
}

function isAddress(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

const refused = (message: string) => ({ ok: false as const, code: "INVALID_REQUEST" as const, message });

type Checked<T> = { ok: true; value: T } | Failure;

export function checkCreation(request: unknown, now: Date): Failure | null {
  if (!isPlainObject(request) || typeof request.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(request.idempotencyKey)
    || typeof request.requestedAt !== 'string') return refused('Creation requires a stable key and requestedAt');
  let timestamp: string;
  try { timestamp = instant(request.requestedAt); } catch { return refused('requestedAt is a canonical instant'); }
  const age = now.getTime() - Date.parse(timestamp);
  if (!Number.isFinite(age) || age < -300000) return refused('requestedAt is in the future');
  return age >= 23 * 60 * 60 * 1000 ? { ok: false, code: 'UNKNOWN_OUTCOME', message: 'Creation requires reconciliation after 23 hours' } : null;
}

function checkLines(lineItems: unknown, expectedCurrency?: string): Checked<{ lines: CheckedLine[]; amountTotal: Money }> {
  if (!Array.isArray(lineItems) || lineItems.length < 1 || lineItems.length > 20) return refused("lineItems holds 1 to 20 items");
  const lines: CheckedLine[] = [];
  let amountTotal = 0;
  let currency = expectedCurrency;
  for (const [index, item] of lineItems.entries()) {
    const where = `lineItems[${index}]`;
    if (!isPlainObject(item)) return refused(`${where} is not an object`);
    for (const key of Object.keys(item)) if (!LINE_FIELDS.has(key)) return refused(`${where}: unknown field ${key}`);
    const { name, description } = item;
    let value;
    try { value = validateMoney(item.amount); } catch { return refused(`${where}.amount is a money value`); }
    if (currency && value.currency !== currency) return refused('Line currencies do not match');
    currency = value.currency;
    const amount = value.amountMinor;
    const quantity = item.quantity === undefined ? 1 : item.quantity;
    if (typeof name !== "string" || name.trim() === "" || name.length > 250) return refused(`${where}.name is 1 to 250 characters`);
    if (description !== undefined && typeof description !== "string") return refused(`${where}.description is text`);
    if (typeof description === "string" && description.length > 500) return refused(`${where}.description is at most 500 characters`);
    if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 1) return refused(`${where}.amount is a whole number of minor units, at least 1`);
    if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1) return refused(`${where}.quantity is a whole number, at least 1`);
    const line: CheckedLine = { name, amount, quantity };
    if (typeof description === "string" && description !== "") line.description = description;
    lines.push(line);
    const product = BigInt(amount) * BigInt(quantity);
    if (BigInt(amountTotal) + product > BigInt(Number.MAX_SAFE_INTEGER)) return refused('The total is too large');
    amountTotal = sumMoney([amountTotal, Number(product)], currency);
  }
  if (!Number.isSafeInteger(amountTotal)) return refused("the total is too large");
  return { ok: true, value: { lines, amountTotal } };
}

function checkEmail(customerEmail: unknown): Checked<string | null> {
  if (customerEmail === undefined) return { ok: true, value: null };
  if (typeof customerEmail !== "string") return refused("customerEmail is text");
  if (customerEmail === "") return { ok: true, value: null };
  if (customerEmail.length > 800 || !EMAIL.test(customerEmail)) return refused("customerEmail is not an email address");
  return { ok: true, value: customerEmail };
}

function checkMetadata(metadata: unknown): Checked<Record<string, string>> {
  if (!isPlainObject(metadata)) return refused("metadata is an object of texts");
  const entries = Object.entries(metadata);
  if (entries.length > 50) return refused("metadata holds at most 50 keys");
  const kept: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (key.length < 1 || key.length > 40 || /[[\]]/.test(key)) return refused(`metadata key ${JSON.stringify(key)} is 1 to 40 characters without square brackets`);
    if (typeof value !== "string" || value.length > 500) return refused(`metadata ${JSON.stringify(key)} is text of at most 500 characters`);
    if (value !== "") Object.defineProperty(kept, key, { value, enumerable: true, writable: true, configurable: true });
  }
  return { ok: true, value: kept };
}

// The request as com.clodhub/payments allows it, copied: empty description, email, language and metadata values left out.
export function checkRequest(request: unknown, now: Date, currency?: string): { ok: true; request: CheckedRequest } | Failure {
  if (!isPlainObject(request)) return refused("the checkout request is not an object");
  for (const key of Object.keys(request)) if (!REQUEST_FIELDS.has(key)) return refused(`unknown field ${key}`);
  const { lineItems, customerEmail, language, metadata, successUrl, cancelUrl, expiresAt } = request;

  const lines = checkLines(lineItems, currency);
  if (!lines.ok) return lines;
  const email = checkEmail(customerEmail);
  if (!email.ok) return email;

  let code: string | null = null;
  if (language !== undefined) {
    if (typeof language !== "string") return refused("language is text");
    if (language !== "") {
      if (!LANGUAGE.test(language)) return refused("language is a language code such as en, es or pt-BR");
      code = language;
    }
  }

  const kept = checkMetadata(metadata);
  if (!kept.ok) return kept;
  if (!isAddress(successUrl)) return refused("successUrl is an absolute http or https address");
  if (!isAddress(cancelUrl)) return refused("cancelUrl is an absolute http or https address");

  let expiry: Date | null = null;
  if (expiresAt !== undefined) {
    if (typeof expiresAt !== 'string') return refused("expiresAt is a canonical instant");
    try { instant(expiresAt); } catch { return refused("expiresAt is a canonical instant"); }
    const parsed = new Date(expiresAt);
    const ahead = parsed.getTime() - Date.parse(request.requestedAt as string);
    if (ahead < MINIMUM_EXPIRY_MS || ahead > MAXIMUM_EXPIRY_MS) return refused("expiresAt is from 30 minutes to 24 hours ahead");
    expiry = parsed;
  }

  return {
    ok: true,
    request: {
      lineItems: lines.value.lines, customerEmail: email.value, language: code, metadata: kept.value, successUrl, cancelUrl, expiresAt: expiry,
      amountTotal: lines.value.amountTotal,
    },
  };
}

export type CheckedSheet = { lineItems: CheckedLine[]; customerEmail: string | null; metadata: Record<string, string>; ephemeralKeyVersion: string; amountTotal: Money };

// A sheet payment as com.clodhub/payments allows it, copied as checkRequest copies a checkout.
export function checkSheet(request: unknown, currency?: string): { ok: true; request: CheckedSheet } | Failure {
  if (!isPlainObject(request)) return refused("the sheet payment request is not an object");
  for (const key of Object.keys(request)) if (!SHEET_FIELDS.has(key)) return refused(`unknown field ${key}`);
  const lines = checkLines(request.lineItems, currency);
  if (!lines.ok) return lines;
  const email = checkEmail(request.customerEmail);
  if (!email.ok) return email;
  const kept = checkMetadata(request.metadata);
  if (!kept.ok) return kept;
  const version = request.ephemeralKeyVersion;
  if (typeof version !== "string" || !API_VERSION_FORM.test(version)) {
    return refused("ephemeralKeyVersion is the Stripe API version of the app's SDK, such as 2020-08-27");
  }
  return {
    ok: true,
    request: { lineItems: lines.value.lines, customerEmail: email.value, metadata: kept.value, ephemeralKeyVersion: version, amountTotal: lines.value.amountTotal },
  };
}

// What a sheet payment says on the provider's dashboard: its line items' names.
export function sheetDescription(lines: CheckedLine[]): string {
  const text = lines.map((line) => (line.quantity > 1 ? `${line.name} x ${line.quantity}` : line.name)).join(", ");
  return text.length > 500 ? `${text.slice(0, 497)}...` : text;
}

export type CheckedRefund = { paymentReference: string; idempotencyKey: string; amount: Money | null };

// A refund the provider would accept the form of; anything else is the provider's refusal (PROVIDER_ERROR).
export function checkRefund(request: unknown): { ok: true; refund: CheckedRefund } | { ok: false; message: string } {
  if (!isPlainObject(request)) return { ok: false, message: "the refund request is not an object" };
  for (const key of Object.keys(request)) if (!REFUND_FIELDS.has(key)) return { ok: false, message: `unknown field ${key}` };
  const { paymentReference, idempotencyKey, amount } = request;
  if (typeof paymentReference !== "string" || !REFERENCE.test(paymentReference)) return { ok: false, message: "paymentReference does not name a payment" };
  if (typeof idempotencyKey !== "string" || !IDEMPOTENCY_KEY.test(idempotencyKey)) {
    return { ok: false, message: "idempotencyKey is 1 to 255 printable ASCII characters" };
  }
  let value: Money | null = null;
  if (amount !== undefined) {
    try { value = validateMoney(amount).amountMinor; } catch { return { ok: false, message: 'amount is a money value' }; }
    if (value < 1) return { ok: false, message: 'amount is positive' };
  }
  return { ok: true, refund: { paymentReference, idempotencyKey, amount: value } };
}

function textMetadata(value: unknown): Record<string, string> {
  const metadata: Record<string, string> = {};
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string") Object.defineProperty(metadata, key, { value: item, enumerable: true, writable: true, configurable: true });
    }
  }
  return metadata;
}

const currencyOf = (value: unknown, fallback: string) => (typeof value === "string" && /^[A-Za-z]{3}$/.test(value) ? value.toUpperCase() : fallback);

// A Stripe checkout session (from the API, a webhook event or the simulated mode) as a summary.
export function sessionSummary(session: unknown, currency: string): CheckoutSummary | null {
  if (!isPlainObject(session) || typeof session.id !== "string") return null;
  const intent = session.payment_intent;
  const paymentReference = typeof intent === "string" ? intent : isPlainObject(intent) && typeof intent.id === "string" ? intent.id : null;
  const enteredEmail = isPlainObject(session.customer_details) ? session.customer_details.email : null;
  const givenEmail = session.customer_email;
  const customerEmail = typeof enteredEmail === "string" && enteredEmail !== ""
    ? enteredEmail
    : typeof givenEmail === "string" && givenEmail !== "" ? givenEmail : null;
  return {
    id: session.id,
    paid: session.payment_status === "paid",
    status: session.payment_status === 'paid' ? 'paid' : session.status === 'expired' ? 'expired' : 'pending',
    amountTotal: moneyValue(typeof session.amount_total === "number" ? session.amount_total : 0, currencyOf(session.currency, currency)),
    currency: currencyOf(session.currency, currency),
    metadata: textMetadata(session.metadata),
    paymentReference,
    customerEmail,
  };
}

// A Stripe payment intent (a sheet payment) as a summary: its id is also what a refund names, once it has succeeded.
export function intentSummary(intent: unknown, currency: string): CheckoutSummary | null {
  if (!isPlainObject(intent) || typeof intent.id !== "string" || !intent.id.startsWith("pi_")) return null;
  const paid = intent.status === "succeeded";
  const email = intent.receipt_email;
  return {
    id: intent.id,
    paid,
    status: paid ? 'paid' : intent.status === 'canceled' ? 'cancelled' : 'pending',
    amountTotal: moneyValue(typeof intent.amount === "number" ? intent.amount : 0, currencyOf(intent.currency, currency)),
    currency: currencyOf(intent.currency, currency),
    metadata: textMetadata(intent.metadata),
    paymentReference: paid ? intent.id : null,
    customerEmail: typeof email === "string" && email !== "" ? email : null,
  };
}

// The summary of a completed checkout or a succeeded sheet payment; null for any other event.
export function completedCheckout(event: unknown, currency: string): CheckoutSummary | null {
  if (!isPlainObject(event) || !isPlainObject(event.data)) return null;
  if (event.type === COMPLETED_EVENT) return sessionSummary(event.data.object, currency);
  if (event.type === INTENT_SUCCEEDED_EVENT) return intentSummary(event.data.object, currency);
  return null;
}

export function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
