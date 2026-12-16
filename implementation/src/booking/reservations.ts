import { DEFAULT_LABELS, eventText } from "./event-text.ts";
import { createHash } from "node:crypto";
import { depositAmounts, instant, moneyValue, sumMoney, validateMoney } from "./values.ts";
import type {
  BookingView, CancelPreview, CancelResult, CheckoutSummary, ConfirmOutcome, EventLabels, Failure, GiftCard, HomeVisit, LocalText, PaymentChoice, QuoteLine,
  QuoteResult, RecordsCollection, RefundOutcome, Reservation, ReservationEvent, ReservationItem, Reservations, ReservationsDeps, ReserveCode, ReserveResult, PaymentIntent, CalendarIntent,
} from "./types.ts";

export const RESERVATIONS_COLLECTION = "reservations";
// One document per gift card while a booking with it is counted and stored.
const LOCKS_COLLECTION = "reservationLocks";
// How long a lock lasts if its server stops before letting go, and how a booking waits for a card another booking holds:
// LOCK_ATTEMPTS tries LOCK_WAIT_MS apart, two seconds in all.
const LOCK_SECONDS = 10;
const LOCK_ATTEMPTS = 100;
const LOCK_WAIT_MS = 20;

// The deposit's line on the payment page; {date} and {time} are the booking's.
export const DEFAULT_DEPOSIT_LABEL: LocalText = { en: "Booking deposit: {date}, {time}", es: "Depósito de la reserva: {date}, {time}" };

const LANGUAGE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 100, phone: 40, email: 254, message: 2000 };
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const whole = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const isSecret = (value: unknown): value is string => typeof value === "string" && value !== "" && value.length <= 200;
const isDuplicateKey = (error: unknown) => isObject(error) && error.code === "duplicate-key";
// An address as bookings keep it: trimmed and in lower case.
const addressOf = (value: unknown) => text(value).toLowerCase();

function functions(value: unknown, name: string, names: string[]): void {
  if (!isObject(value)) throw new RangeError(`${name} is required`);
  for (const key of names) if (typeof value[key] !== "function") throw new RangeError(`${name}.${key} is a function`);
}

function checkDeps(deps: ReservationsDeps): void {
  if (!isObject(deps)) throw new RangeError("deps is an object");
  if (typeof deps.organisationId !== "string" || !deps.organisationId || deps.organisationId.length > 100) {
    throw new RangeError("organisationId is a stable identifier of at most 100 characters");
  }
  functions(deps.records, "records", ["collection"]);
  functions(deps.journal, "journal", ["begin", "prepare", "complete", "pending"]);
  functions(deps.capacity, "capacity", ["hold", "confirm", "release"]);
  functions(deps.payments, "payments", ["createCheckout", "createSheetPayment", "checkout", "payment", "cancelPayment", "refund", "refundStatus"]);
  functions(deps.calendar, "calendar", ["eventReference", "busy", "createEvent", "deleteEvent"]);
  functions(deps.hours, "hours", ["isDate", "isTime", "checkBooking", "windowsOn", "closedDays", "earliestBookableDate", "zonedInstant", "wallTime"]);
  functions(deps.slots, "slots", ["availableSlots", "eventInterval", "overlaps", "busyWindow"]);
  functions(deps.policy, "policy",
    ["depositAndBalance", "freeCancellationDeadline", "refundEligible", "cardConsumedByCancellation", "holdActive", "checkoutExpiry", "checkDuration"]);
  functions(deps.catalogue, "catalogue", ["languages", "item", "option"]);
  functions(deps.basket, "basket", ["parseRequestedLines", "totalMinutes"]);
  functions(deps.money, "money", ["formatMoney"]);
  for (const name of ["activeSchedule", "notify", "pathPrefix"] as const) {
    if (typeof deps[name] !== "function") throw new RangeError(`${name} is a function`);
  }
  const settings = deps.policy.settings;
  if (!isObject(settings)) throw new RangeError("policy.settings holds the booking policy's settings");
  for (const key of ["depositPercent", "freeCancellationHours", "holdMinutes", "checkoutMinutes", "minimumMinutes", "maximumMinutes"] as const) {
    if (!whole(settings[key])) throw new RangeError(`policy.settings.${key} is a whole number`);
  }
  const calendars = deps.calendars;
  const named = (value: unknown) => typeof value === "string" && value.trim() !== "";
  if (!isObject(calendars) || !named(calendars.bookings) || (calendars.travel !== undefined && !named(calendars.travel))
    || !Array.isArray(calendars.busy) || calendars.busy.length === 0 || !calendars.busy.every(named)) {
    throw new RangeError("calendars names bookings, optionally travel, and the busy calendars");
  }
  for (const key of ["leadDays", "bufferMinutes", "stepMinutes"] as const) if (!whole(deps[key])) throw new RangeError(`${key} is a whole number`);
  if (deps.stepMinutes < 1) throw new RangeError("stepMinutes is at least 1");
  if (!Number.isSafeInteger(deps.basket.gapMinutes) || deps.basket.gapMinutes < 0) throw new RangeError("basket.gapMinutes is a whole number");
  if (!isObject(deps.bookingCalendar) || typeof deps.bookingCalendar.timeZone !== "string") throw new RangeError("bookingCalendar names the shop's time zone");
  try {
    new Intl.DateTimeFormat("en", { timeZone: deps.bookingCalendar.timeZone });
  } catch {
    throw new RangeError(`bookingCalendar.timeZone ${deps.bookingCalendar.timeZone} is not a time zone`);
  }
  if (typeof deps.money.currency !== "string" || !/^[A-Z]{3}$/.test(deps.money.currency)) throw new RangeError("money.currency is an ISO 4217 code");
  if (deps.payments.currency !== deps.money.currency) throw new RangeError(`the payments client takes ${deps.payments.currency}, the shop's money is ${deps.money.currency}`);
  if (typeof deps.siteAddress !== "string" || !ORIGIN.test(deps.siteAddress.replace(/\/+$/, ""))) throw new RangeError("siteAddress is the site's origin, such as https://example.com");
  if (deps.ownerLanguage !== undefined && (typeof deps.ownerLanguage !== "string" || !LANGUAGE.test(deps.ownerLanguage))) throw new RangeError("ownerLanguage is a language code");
  if (deps.giftCards !== undefined) {
    functions(deps.giftCards, "giftCards", ["usable", "cardValue", "consume"]);
    if (deps.giftCards.currency !== deps.money.currency) throw new RangeError(`gift cards are in ${deps.giftCards.currency}, the shop's money is ${deps.money.currency}`);
  }
  if (deps.memberPricing !== undefined) functions(deps.memberPricing, "memberPricing", ["activeRule", "resolveItemPrice"]);
  if (deps.homeVisits !== undefined) {
    functions(deps.homeVisits, "homeVisits", ["eligibility", "quote", "parseAddress"]);
    const visits = deps.homeVisits;
    if (!isObject(visits.base) || typeof visits.base.lat !== "number" || typeof visits.base.lng !== "number") throw new RangeError("homeVisits.base is the shop's point");
    if (!Array.isArray(visits.eligibleSlugs)) throw new RangeError("homeVisits.eligibleSlugs lists the items offered at home");
    if (!isObject(visits.settings)) throw new RangeError("homeVisits.settings holds the home visit settings");
  }
  if (deps.labels !== undefined && !isObject(deps.labels)) throw new RangeError("labels is an object of event words");
  if (deps.depositLabel !== undefined && !isObject(deps.depositLabel)) throw new RangeError("depositLabel is text by language code");
}

function checkPayment(payment: PaymentChoice): void {
  const ok = payment?.kind === "checkout" ? typeof payment.successUrl === "string" && typeof payment.cancelUrl === "string"
    : payment?.kind === "sheet" && typeof payment.ephemeralKeyVersion === "string" && payment.ephemeralKeyVersion !== "";
  if (!ok) throw new RangeError("payment is {kind: checkout, successUrl, cancelUrl} or {kind: sheet, ephemeralKeyVersion}");
}

const refuse = (code: ReserveCode, status: 400 | 409 | 500 = 400): ReserveResult => ({ ok: false, status, code });
const ignored = (reason: Extract<ConfirmOutcome, { outcome: "ignored" }>["reason"]): ConfirmOutcome => ({ outcome: "ignored", reason });

// The shop's bookings over the reservations collection, with every collaborator passed in.
export function createReservations(deps: ReservationsDeps): Reservations {
  checkDeps(deps);
  const now = deps.now ?? (() => new Date());
  const timeZone = deps.bookingCalendar.timeZone;
  const settings = deps.policy.settings;
  const currency = deps.money.currency;
  const siteAddress = deps.siteAddress.replace(/\/+$/, "");
  const languages = deps.catalogue.languages();
  if (!Array.isArray(languages) || languages.length === 0) throw new RangeError("the catalogue has no language");
  const ownerLanguage = deps.ownerLanguage ?? languages[0];
  const labels: EventLabels = { ...DEFAULT_LABELS, ...deps.labels };
  const depositLabel: LocalText = { ...DEFAULT_DEPOSIT_LABEL, ...deps.depositLabel };
  const travelCalendar = deps.calendars.travel ?? deps.calendars.bookings;
  const busyCalendars = [...deps.calendars.busy];
  const reservations = () => deps.records.collection(RESERVATIONS_COLLECTION) as RecordsCollection;
  const log = (message: string, error?: unknown) =>
    error === undefined ? console.error(`reservations: ${message}`) : console.error(`reservations: ${message}:`, error);

  function paymentExpiry(reservation: Reservation): Date {
    if (reservation.paymentExpiresAt) return reservation.paymentExpiresAt;
    if (reservation.paymentRequest?.kind === "checkout" && reservation.paymentRequest.request.expiresAt) {
      return new Date(instant(reservation.paymentRequest.request.expiresAt));
    }
    const minimum = Math.ceil((reservation.createdAt.getTime() + 31 * 60_000) / 1000) * 1000;
    return new Date(Math.max(minimum, deps.policy.checkoutExpiry(reservation.createdAt, settings.checkoutMinutes).getTime()));
  }

  function paymentIntent(reservation: Reservation, payment: PaymentChoice): PaymentIntent {
    const shared = { lineItems: [{ name: depositText(reservation.language, reservation.date, reservation.time),
      amount: moneyValue(reservation.deposit, reservation.currency), quantity: 1 }],
      customerEmail: reservation.clientEmail, metadata: { kind: "reservation", reservationId: reservation._id },
      idempotencyKey: `booking:${reservation._id}`, requestedAt: instant(reservation.createdAt) };
    return payment.kind === "checkout" ? { kind: "checkout", request: { ...shared, language: reservation.language,
      successUrl: payment.successUrl, cancelUrl: payment.cancelUrl,
      expiresAt: instant(paymentExpiry(reservation)) } }
      : { kind: "sheet", request: { ...shared, ephemeralKeyVersion: payment.ephemeralKeyVersion } };
  }

  async function nativeHandoff(reservation: Reservation): Promise<ReserveResult> {
    const saved = reservation.paymentResult;
    if (reservation.status === "confirmed") return { ok: true, kind: "confirmed", id: reservation._id, token: reservation.cancelToken };
    if (reservation.status === "cancelled") return refuse("SLOT_TAKEN", 409);
    if (!saved?.ok || saved.kind !== "sheet" || reservation.paymentRequest?.kind !== "sheet") return refuse("BOOKING_PENDING", 500);
    const summary = await deps.payments.payment(saved.sheet.id);
    if (summary?.paid) {
      await service.confirmPayment(summary);
      const current = await read(reservation._id);
      return current?.status === "confirmed" ? { ok: true, kind: "confirmed", id: current._id, token: current.cancelToken }
        : refuse("BOOKING_PENDING", 500);
    }
    if (summary && ["cancelled", "failed", "expired"].includes(summary.status)) return refuse("SLOT_TAKEN", 409);
    if (now().getTime() >= paymentExpiry(reservation).getTime()) return refuse("BOOKING_PENDING", 500);
    const made = await deps.payments.createSheetPayment(reservation.paymentRequest.request);
    if (!made.ok || made.id !== saved.sheet.id) {
      await reservations().updateOne({ _id: reservation._id }, { $set: { paymentAttention: made.ok || made.code === "CONFLICT" ? "conflict" : "unknown_outcome" } });
      return refuse("BOOKING_PENDING", 500);
    }
    return { ok: true, kind: "sheet", id: saved.id, token: saved.token,
      sheet: { id: made.id, clientSecret: made.clientSecret, customer: made.customer, ephemeralKey: made.ephemeralKey } };
  }

  // The booking's language: one the catalogue has, else its base language, else the catalogue's first.
  function languageOf(value: unknown): string {
    if (typeof value !== "string" || !LANGUAGE.test(value)) return languages[0];
    if (languages.includes(value)) return value;
    const base = value.split("-")[0];
    return languages.includes(base) ? base : languages[0];
  }

  function depositText(language: string, date: string, time: string): string {
    const template = depositLabel[language] ?? depositLabel[language.split("-")[0]] ?? depositLabel.en ?? "{date} {time}";
    const [year, month, day] = date.split("-").map(Number);
    let shown = date;
    try {
      shown = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
    } catch {
      // A language Intl does not know keeps the date as YYYY-MM-DD.
    }
    return template.replace(/\{date\}/g, shown).replace(/\{time\}/g, time);
  }

  async function notify(event: ReservationEvent): Promise<boolean> {
    try {
      await deps.notify(event);
      return true;
    } catch (error) {
      log(`the ${event.type} notice for ${event.reservation._id} failed`, error);
      return false;
    }
  }

  const cancelUrl = (reservation: Reservation) =>
    `${siteAddress}${deps.pathPrefix(reservation.language)}/reservations/cancel?token=${encodeURIComponent(reservation.cancelToken)}`;
  const ownerCancelUrl = (reservation: Reservation) =>
    `${siteAddress}${deps.pathPrefix(ownerLanguage)}/reservations/cancel?token=${encodeURIComponent(reservation.ownerCancelToken)}`;

  // The instants a booking keeps busy: its length, widened by the travel time of a home visit.
  const span = (reservation: Pick<Reservation, "date" | "time" | "timeZone" | "minutes" | "homeVisit">) =>
    deps.slots.eventInterval(deps.hours, {
      date: reservation.date, time: reservation.time, timeZone: reservation.timeZone, durationMinutes: reservation.minutes,
      travelMinutes: reservation.homeVisit?.travelMinutes ?? 0,
    });

  // Calendar failure does not establish availability.
  async function slotState(start: Date, end: Date): Promise<"free" | "taken" | "unknown"> {
    let busy;
    try {
      busy = await deps.calendar.busy({ calendars: [...busyCalendars], from: instant(start), to: instant(end) });
    } catch (error) {
      log("the busy calendars failed", error);
      return "unknown";
    }
    if (busy === null) {
      log("the busy calendars cannot be reached");
      return "unknown";
    }
    return deps.slots.overlaps(start, end, busy) ? "taken" : "free";
  }

  async function read(id: string): Promise<Reservation | null> {
    return (await reservations().findOne({ _id: id })) as Reservation | null;
  }

  async function cancelAwaiting(reservation: Reservation, reason: Reservation["cancelReason"]): Promise<boolean> {
    const claimed = await reservations().findOneAndUpdate({ _id: reservation._id, status: "awaiting_payment" }, { $set: {
      status: "cancelled", cancelledAt: now(), cancelledBy: "shop", cancelReason: reason, reconciliation: "capacity_release",
      calendarDeletionPending: Boolean(reservation.calendarEvent || reservation.calendarIntent || reservation.calendarCreationStarted),
    } }, { returnDocument: "after" });
    if (!claimed) return false;
    await deps.capacity.release(reservation.allocationId);
    await reservations().updateOne({ _id: reservation._id, status: "cancelled" }, { $unset: { reconciliation: true } });
    return true;
  }

  async function concurrentResult(reservation: Reservation): Promise<ReserveResult> {
    const current = await read(reservation._id);
    return current?.status === "confirmed" ? { ok: true, kind: "confirmed", id: current._id, token: current.cancelToken }
      : current?.status === "cancelled" ? refuse("SLOT_TAKEN", 409) : refuse("BOOKING_PENDING", 500);
  }

  const consumptionRequestId = (id: string) => createHash("sha256")
    .update(JSON.stringify(["booking-gift-consumption", deps.organisationId, id])).digest("hex");

  async function consumeCard(reservation: Reservation): Promise<boolean> {
    if (!reservation.giftCardCode || !reservation.cardConsumptionRequestId || !deps.giftCards) {
      throw new Error("Gift-card consumption requires its original durable request identifier");
    }
    const consumed = await deps.giftCards.consume(reservation.giftCardCode, reservation.cardConsumptionRequestId);
    await reservations().updateOne({ _id: reservation._id }, { $set: { giftCardConsumed: consumed, cardConsumptionPending: false } });
    return consumed;
  }

  function calendarIntent(reservation: Reservation): CalendarIntent {
    const { start, end } = span(reservation);
    const words = eventText(reservation, { hours: deps.hours, money: deps.money, labels });
    const reference = createHash("sha256").update(JSON.stringify(["booking-calendar", deps.organisationId, reservation._id])).digest("hex");
    return { clientReference: `booking-${reference}`, calendar: reservation.homeVisit !== null ? travelCalendar : deps.calendars.bookings,
      start: instant(start), end: instant(end), summary: words.summary, description: words.description, timeZone: reservation.timeZone };
  }

  async function removeCalendar(reservation: Reservation): Promise<boolean> {
    const reference = reservation.calendarEvent ?? (reservation.calendarIntent ? deps.calendar.eventReference(reservation.calendarIntent) : null);
    if (!reference && reservation.calendarCreationStarted) throw new Error("Legacy calendar creation requires reconciliation");
    if (reference) {
      await reservations().updateOne({ _id: reservation._id },
        { $set: { calendarEvent: reference, calendarDeletionPending: true } });
      if (!await deps.calendar.deleteEvent(reference)) return false;
    }
    await reservations().updateOne({ _id: reservation._id },
      { $set: { calendarEvent: null, calendarDeletionPending: false, calendarCreated: false } });
    return true;
  }

  async function ensureCalendar(reservation: Reservation): Promise<Reservation | null> {
    let stored = await read(reservation._id);
    if (!stored || !["awaiting_payment", "confirmed"].includes(stored.status) || stored.calendarDeletionPending) return null;
    if (stored.calendarAttention) throw new Error("The original calendar event requires reconciliation");
    if (stored.calendarCreated || stored.calendarEvent && !stored.calendarIntent) return stored;
    if (!stored.calendarIntent) {
      if (stored.calendarCreationStarted) throw new Error("Legacy calendar creation requires reconciliation");
      const intent = calendarIntent(stored);
      const claimed = await reservations().findOneAndUpdate({ _id: stored._id, status: stored.status, calendarIntent: { $exists: false } },
        { $set: { calendarIntent: intent, calendarEvent: deps.calendar.eventReference(intent), calendarCreated: false } },
        { returnDocument: "after" });
      stored = (claimed as Reservation | null) ?? await read(stored._id);
      if (!stored || !["awaiting_payment", "confirmed"].includes(stored.status) || stored.calendarDeletionPending) return null;
    }
    if (!stored.calendarIntent || !stored.calendarEvent) throw new Error("The original calendar intent is unavailable");
    const admitted = await reservations().findOneAndUpdate({ _id: stored._id, status: stored.status,
      calendarAttention: { $exists: false }, $or: [{ calendarDeletionPending: false }, { calendarDeletionPending: { $exists: false } }] },
      { $set: { calendarCreationStarted: true } }, { returnDocument: "after" });
    if (!admitted) return null;
    let created;
    try { created = await deps.calendar.createEvent(stored.calendarIntent); }
    catch (error) {
      if ((error as { code?: string }).code === "CONFLICT") {
        await reservations().updateOne({ _id: stored._id }, { $set: { calendarAttention: "conflict" } });
      }
      throw error;
    }
    if (!created) throw new Error("The original calendar creation remains unknown");
    if (created.status === "deleted") {
      await reservations().updateOne({ _id: stored._id }, { $set: {
        calendarEvent: stored.calendarEvent, calendarCreated: false, calendarDeletionPending: true, calendarAttention: "deleted",
      } });
      throw new Error("The original calendar event requires confirmed deletion");
    }
    if (created.status !== "active" || created.id !== stored.calendarEvent.id || created.calendar !== stored.calendarEvent.calendar) {
      await reservations().updateOne({ _id: stored._id },
        { $set: { calendarAttention: "conflict" } });
      throw new Error("The original calendar event is not active");
    }
    await reservations().updateOne({ _id: stored._id }, { $set: { calendarCreated: true } });
    const current = await read(stored._id);
    if (current?.status === "cancelled") {
      await removeCalendar({ ...current, calendarEvent: stored.calendarEvent });
      return null;
    }
    return current;
  }

  async function afterConfirmation(reservation: Reservation): Promise<void> {
    const stored = await ensureCalendar(reservation);
    if (!stored || stored.status !== "confirmed") return;
    if (stored.confirmationNotified) return;
    await deps.notify({
      type: "confirmed", reservation: stored, language: stored.language, deposit: stored.deposit, balance: stored.balance,
      cancelUrl: cancelUrl(stored), ownerCancelUrl: ownerCancelUrl(stored),
      freeCancellationDeadline: deps.policy.freeCancellationDeadline(stored.startsAt, settings.freeCancellationHours),
    });
    await reservations().updateOne({ _id: stored._id }, { $set: { confirmationNotified: true } });
  }

  // The whole deposit back, once per booking: the key refund:<id> makes a repeat return the first refund.
  async function refund(reservation: Reservation): Promise<{ ok: true; id: string | null } | { ok: false; error: string; pending?: boolean; id?: string }> {
    if (!reservation.paymentReference) return { ok: false, error: "the payment has no reference" };
    try {
      if (reservation.refundStatus === "refunded") return { ok: true, id: reservation.refundId ?? null };
      if (reservation.refundId) {
        const status = await deps.payments.refundStatus(reservation.refundId);
        if (!status || status.status === "pending") return { ok: false, pending: true, id: reservation.refundId, error: "Refund status is pending" };
        return status.status === "succeeded" ? { ok: true, id: status.id } : { ok: false, id: status.id, error: `Refund is ${status.status}` };
      }
      if (reservation.refundAttention === "conflict") return { ok: false, pending: true, error: "Refund requires reconciliation" };
      if (!reservation.refundRequest) {
        const request = { paymentReference: reservation.paymentReference, idempotencyKey: `refund:${reservation._id}`, requestedAt: instant(now()) };
        const changed = await reservations().findOneAndUpdate({ _id: reservation._id, refundRequest: { $exists: false } },
          { $set: { refundRequest: request, refundStatus: "pending" } }, { returnDocument: "after" });
        reservation = (changed as Reservation | null) ?? await read(reservation._id) ?? reservation;
      }
      if (!reservation.refundRequest) throw new Error("Refund intent was not recorded");
      const result = await deps.payments.refund(reservation.refundRequest);
      if (!result.ok) {
        if (result.code === "UNKNOWN_OUTCOME" || result.code === "CONFLICT") {
          await reservations().updateOne({ _id: reservation._id }, { $set: {
            refundAttention: result.code === "CONFLICT" ? "conflict" : "unknown_outcome" } });
        }
        return { ok: false, pending: ["PROVIDER_ERROR", "UNKNOWN_OUTCOME", "CONFLICT"].includes(result.code), error: `${result.code}: ${result.message}` };
      }
      await reservations().updateOne({ _id: reservation._id }, { $set: { refundId: result.id } });
      return result.status === "succeeded" ? { ok: true, id: result.id }
        : { ok: false, id: result.id, pending: result.status === "pending", error: `Refund is ${result.status}` };
    } catch (error) {
      return { ok: false, pending: true, error: String(error) };
    }
  }

  async function recordRefund(id: string, outcome: { ok: true; id: string | null } | { ok: false; error: string; pending?: boolean; id?: string }): Promise<void> {
    try {
      await reservations().updateOne({ _id: id }, {
        $set: outcome.ok ? { refundStatus: "refunded", refundedAt: now(), ...(outcome.id ? { refundId: outcome.id } : {}) }
          : { refundStatus: outcome.pending ? "pending" : "failed", ...(outcome.id ? { refundId: outcome.id } : {}) },
      });
    } catch (error) {
      log(`the refund of booking ${id} was not recorded`, error);
    }
  }

  // Bookings that hold a gift card: confirmed ones, and those waiting for payment for less than holdMinutes.
  async function cardHolds(code: string): Promise<number> {
    const found = await reservations().find({ giftCardCode: code, status: { $in: ["confirmed", "awaiting_payment"] } });
    const at = now();
    return found.filter((doc) => doc.status === "confirmed" || doc.deposit === 0 || (doc.paymentSummary as CheckoutSummary | undefined)?.paid
      || deps.policy.holdActive(doc.createdAt as Date, at, settings.holdMinutes)).length;
  }

  // Runs `work` while this booking holds the gift card's lock, a document of the records store that every server instance
  // sees, so bookings with one card are counted and stored one at a time. A lock left by a server that stopped is taken over
  // once it ends. Null when the card stays locked for LOCK_ATTEMPTS tries.
  async function withCardLock<T>(code: string, work: () => Promise<T>): Promise<T | null> {
    const locks = deps.records.collection(LOCKS_COLLECTION) as RecordsCollection;
    const id = `gift-card:${code}`;
    const owner = crypto.randomUUID();
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
      const at = now();
      const lock = { owner, expiresAt: new Date(at.getTime() + LOCK_SECONDS * 1000) };
      let held: boolean;
      try {
        await locks.insertOne({ _id: id, ...lock });
        held = true;
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
        held = (await locks.findOneAndUpdate({ _id: id, expiresAt: { $lte: at } }, { $set: lock }, { returnDocument: "after" })) !== null;
      }
      if (held) {
        try {
          return await work();
        } finally {
          await locks.deleteOne({ _id: id, owner });
        }
      }
      await new Promise((resolve) => setTimeout(resolve, LOCK_WAIT_MS));
    }
    return null;
  }

  // A booking as its customer's token shows it: expired once a booking awaiting payment is past its payment's end.
  function viewOf(found: Reservation): BookingView {
    const at = now();
    const startsAt = found.startsAt;
    const paymentExpiresAt = found.status === "awaiting_payment" ? paymentExpiry(found) : null;
    const hasDeposit = Boolean(found.paymentReference);
    return {
      id: found._id, token: found.cancelToken, status: paymentExpiresAt !== null && found.deposit > 0 && !found.paymentSummary?.paid
        && at.getTime() >= paymentExpiresAt.getTime() ? "expired" : found.status,
      language: found.language, date: found.date, time: found.time, timeZone: found.timeZone, startsAt,
      endsAt: new Date(startsAt.getTime() + found.minutes * 60_000), minutes: found.minutes, items: found.items.map((item) => ({ ...item })),
      currency: found.currency, total: found.total, calloutFee: found.calloutFee, deposit: found.deposit, balance: found.balance,
      depositPaid: found.deposit > 0 && found.paidAt !== undefined, homeVisit: found.homeVisit, memberCode: found.memberCode,
      giftCardCode: found.giftCardCode, giftCardValue: found.giftCardValue,
      freeCancellationDeadline: deps.policy.freeCancellationDeadline(startsAt, settings.freeCancellationHours),
      refundOnCancel: found.status === "confirmed"
        && deps.policy.refundEligible({ startsAt, now: at, by: "customer", freeCancellationHours: settings.freeCancellationHours, hasDeposit }),
      paymentExpiresAt, createdAt: found.createdAt, cancelledAt: found.cancelledAt ?? null, cancelledBy: found.cancelledBy ?? null,
      cancelReason: found.cancelReason ?? null, refundStatus: found.refundStatus ?? null,
    };
  }

  async function finishReservation(plan: Reservation, payment: PaymentChoice): Promise<ReserveResult> {
    if (plan.currency !== currency) return refuse("REQUEST_CONFLICT", 409);
    let reservation = await read(plan._id);
    if (reservation?.status === "confirmed") return { ok: true, kind: "confirmed", id: plan._id, token: plan.cancelToken };
    if (reservation?.status === "cancelled") return refuse("SLOT_TAKEN", 409);
    if (reservation?.paymentResult) return reservation.paymentResult.ok && reservation.paymentResult.kind === "sheet"
      ? nativeHandoff(reservation) : reservation.paymentResult;
    if (reservation?.paymentAttention === "conflict") return refuse("BOOKING_PENDING", 500);
    if (reservation?.paymentStartedAt) return startPayment(reservation, payment);
    const expiresAt = paymentExpiry(reservation ?? plan);
    const confirmedAllocation = reservation?.deposit === 0 && await deps.capacity.status(reservation.allocationId) === "confirmed";
    if (!confirmedAllocation && now().getTime() >= expiresAt.getTime()) {
      if (reservation) {
        if (!await cancelAwaiting(reservation, "checkout_failed")) return concurrentResult(reservation);
      }
      return refuse("SLOT_TAKEN", 409);
    }
    if (!confirmedAllocation) {
      const current = span(plan);
      const available = await slotState(current.start, current.end);
      if (available === "unknown") return refuse("AVAILABILITY_UNAVAILABLE", 500);
      if (available === "taken") {
        if (reservation) {
          if (!await cancelAwaiting(reservation, "slot_lost")) return concurrentResult(reservation);
        }
        return refuse("SLOT_TAKEN", 409);
      }
    }
    if (!reservation) {
      const busySpan = span(plan);
      let allocationId: string;
      try { allocationId = await deps.capacity.hold(plan._id, busySpan.start, busySpan.end, expiresAt); }
      catch (error) {
        if ((error as { code?: string }).code === "conflict") return refuse("SLOT_TAKEN", 409);
        log("capacity acquisition requires retry", error);
        return refuse("CAPACITY_UNAVAILABLE", 500);
      }
      const document = { ...plan, allocationId };
      try {
        const inserted = plan.giftCardCode === null ? await reservations().insertOne(document)
          : await withCardLock(plan.giftCardCode, async () => {
            if (await read(plan._id)) return { insertedId: plan._id };
            const usable = await deps.giftCards!.usable(plan.giftCardCode!);
            return usable.ok && await cardHolds(plan.giftCardCode!) < usable.sessionsLeft
              ? reservations().insertOne(document) : null;
          });
        if (!inserted) {
          await deps.capacity.release(allocationId);
          return refuse("GIFT_CARD_IN_USE");
        }
      } catch (error) { if (!isDuplicateKey(error)) throw error; }
      reservation = await read(plan._id);
      if (!reservation) throw new Error("Booking was not recorded");
    }
    const id = reservation._id;
    if (reservation.deposit === 0) {
      try { await deps.capacity.confirm(reservation.allocationId); }
      catch (error) {
        if ((error as { code?: string }).code === "conflict") {
          if (!await cancelAwaiting(reservation, "slot_lost")) return concurrentResult(reservation);
          return refuse("SLOT_TAKEN", 409);
        }
        await reservations().updateOne({ _id: id }, { $set: { reconciliation: "capacity_confirmation" } });
        return refuse("CAPACITY_UNAVAILABLE", 500);
      }
      const result: ReserveResult = { ok: true, kind: "confirmed", id, token: reservation.cancelToken };
      try {
        if (!await ensureCalendar(reservation)) return concurrentResult(reservation);
      } catch (error) {
        log(`calendar confirmation for ${id} requires recovery`, error);
        return refuse("BOOKING_PENDING", 500);
      }
      const confirmed = await reservations().findOneAndUpdate({ _id: id, status: "awaiting_payment", calendarCreated: true,
        calendarAttention: { $exists: false }, $or: [{ calendarDeletionPending: false }, { calendarDeletionPending: { $exists: false } }] },
        { $set: { status: "confirmed", paymentResult: result }, $unset: { reconciliation: true } }, { returnDocument: "after" });
      if (!confirmed) return concurrentResult(reservation);
      await afterConfirmation(confirmed as Reservation);
      return result;
    }
    return startPayment(reservation, payment);
  }

  async function startPayment(reservation: Reservation, payment: PaymentChoice): Promise<ReserveResult> {
    const id = reservation._id;
    if (!reservation.paymentRequest) {
      if (reservation.paymentStartedAt) {
        await reservations().updateOne({ _id: id }, { $set: { paymentAttention: "unknown_outcome" } });
        return refuse("BOOKING_PENDING", 500);
      }
      const intent = paymentIntent(reservation, payment);
      const changed = await reservations().findOneAndUpdate({ _id: id, paymentRequest: { $exists: false } },
        { $set: { paymentRequest: intent } }, { returnDocument: "after" });
      const stored = (changed as Reservation | null) ?? await read(id);
      if (!stored?.paymentRequest) throw new Error("Payment intent was not recorded");
      reservation = stored;
    }
    const intent = reservation.paymentRequest;
    if (!intent) throw new Error("Payment intent was not recorded");
    if (!reservation.paymentStartedAt && intent.kind === "checkout"
      && (intent.request.expiresAt === undefined || Date.parse(intent.request.expiresAt) - now().getTime() < 30 * 60_000)) {
      if (!await cancelAwaiting(reservation, "checkout_failed")) return concurrentResult(reservation);
      return refuse("CHECKOUT_FAILED", 500);
    }
    await reservations().updateOne({ _id: id }, { $set: { paymentStartedAt: reservation.paymentStartedAt ?? now(), paymentKind: intent.kind } });
    let started: { ok: true; paymentId: string; result: ReserveResult } | Failure;
    try {
      if (intent.kind === "checkout") {
        const made = await deps.payments.createCheckout(intent.request);
        started = !made.ok ? made : { ok: true, paymentId: made.id,
          result: { ok: true, kind: "checkout", id, token: reservation.cancelToken, checkout: { id: made.id, url: made.url } } };
      } else {
        const made = await deps.payments.createSheetPayment(intent.request);
        started = !made.ok ? made : { ok: true, paymentId: made.id,
          result: { ok: true, kind: "sheet", id, token: reservation.cancelToken,
            sheet: { id: made.id, clientSecret: made.clientSecret, customer: made.customer, ephemeralKey: made.ephemeralKey } } };
      }
    } catch (error) {
      log(`payment creation for ${id} requires retry`, error);
      return refuse("BOOKING_PENDING", 500);
    }
    if (!started.ok) {
      if (["UNKNOWN_OUTCOME", "CONFLICT"].includes(started.code)) {
        await reservations().updateOne({ _id: id }, { $set: { paymentAttention: started.code === "CONFLICT" ? "conflict" : "unknown_outcome" } });
        return refuse("BOOKING_PENDING", 500);
      }
      if (started.code === "PROVIDER_ERROR" || reservation.paymentStartedAt) return refuse("BOOKING_PENDING", 500);
      if (!await cancelAwaiting(reservation, "checkout_failed")) return concurrentResult(reservation);
      return refuse("CHECKOUT_FAILED", 500);
    }
    await reservations().updateOne({ _id: id }, { $set: { checkoutId: started.paymentId, paymentResult: started.result } });
    return started.result;
  }

  const service: Reservations = {
    async ensureIndexes() {
      await reservations().createIndexes([
        { key: { clientEmail: 1 } }, { key: { date: 1, time: 1 } }, { key: { status: 1 } }, { key: { createdAt: -1 } }, { key: { checkoutId: 1 }, sparse: true },
        { key: { cancelToken: 1 }, unique: true, sparse: true }, { key: { ownerCancelToken: 1 }, unique: true, sparse: true },
      ]);
    },

    async scheduleInfo() {
      const { schedule, updatedAt } = await deps.activeSchedule();
      return { id: schedule.id, hours: schedule.hours, closedDays: deps.hours.closedDays(schedule.hours), byAppointmentDays: schedule.byAppointmentDays ?? [], updatedAt };
    },

    // The source's GET /api/availability (see SOURCE.md).
    async availability(query) {
      const asked: Record<string, unknown> = isObject(query) ? query : {};
      const minutes = typeof asked.minutes === "number" ? asked.minutes
        : typeof asked.minutes === "string" && /^\d{1,5}$/.test(asked.minutes) ? Number(asked.minutes) : Number.NaN;
      if (!deps.policy.checkDuration(minutes, settings).ok) return { ok: false, status: 400, code: "INVALID_DURATION" };
      if (!deps.hours.isDate(asked.date)) return { ok: false, status: 400, code: "INVALID_DATE" };
      const date = asked.date as string;
      if (date < deps.hours.earliestBookableDate(timeZone, deps.leadDays, now)) return { ok: false, status: 400, code: "TOO_SOON" };
      const { schedule } = await deps.activeSchedule();
      const windows = deps.hours.windowsOn(schedule.hours, date);
      const range = deps.slots.busyWindow(deps.hours, date, windows, timeZone);
      if (range === null) return { ok: true, date, minutes, slots: [] };
      let busy = null;
      try {
        busy = await deps.calendar.busy({ calendars: [...busyCalendars], from: instant(range.from), to: instant(range.to) });
      } catch (error) {
        log("the busy calendars failed", error);
      }
      if (busy === null) {
        log(`no slots offered on ${date}: the busy calendars cannot be reached`);
        return { ok: true, date, minutes, slots: [] };
      }
      const travel = asked.travel === true && deps.homeVisits !== undefined;
      const bufferMinutes = travel ? deps.homeVisits!.settings.travelMinutes : deps.bufferMinutes;
      const offered = deps.slots.availableSlots(deps.hours, { date, windows, timeZone, durationMinutes: minutes, bufferMinutes, stepMinutes: deps.stepMinutes, busy });
      const at = now().getTime();
      return { ok: true, date, minutes, slots: offered.filter((slot) => deps.hours.zonedInstant(date, slot.start, timeZone).getTime() > at) };
    },

    // What the booking page shows before the request is sent, priced as reserve prices it: catalogue prices (member prices with an
    // active member code), the call-out fee within the area, the gift card's value and the deposit. reserve checks the request
    // again in full, with the gift card's holds and the calendars.
    async quote(input): Promise<QuoteResult> {
      const fields: Record<string, unknown> = isObject(input) ? input : {};
      const language = languageOf(fields.language);
      const parsed = deps.basket.parseRequestedLines(fields.items, deps.basket.maximumLines === undefined ? {} : { maximumLines: deps.basket.maximumLines });
      if (!parsed.ok) return { ok: false, status: 400, code: "MISSING_FIELDS" };

      const memberCode = text(fields.memberCode);
      const active = memberCode && deps.memberPricing !== undefined ? await deps.memberPricing.activeRule(memberCode) : null;
      const lines: QuoteLine[] = parsed.lines.map((line) => {
        const item = deps.catalogue.item(line.itemSlug, language);
        const listed = item === null ? null : deps.catalogue.option(item.slug, line.minutes, language);
        const resolved = item === null ? null
          : active !== null ? deps.memberPricing!.resolveItemPrice(active.rule, item.slug, item.categorySlug, item.options, line.minutes) : listed;
        return {
          itemSlug: line.itemSlug, itemName: item?.title ?? line.itemSlug, minutes: line.minutes, price: resolved?.price ?? 0,
          listPrice: listed?.price ?? resolved?.price ?? 0, available: resolved !== null,
        };
      });
      const sold = lines.filter((line) => line.available);

      let calloutFee = 0;
      let homeVisit: Extract<QuoteResult, { ok: true }>["homeVisit"] = { status: "none", distanceKm: null };
      if (fields.isHomeVisit === true) {
        const visits = deps.homeVisits;
        const point = isObject(fields.point) ? fields.point : {};
        if (visits === undefined || typeof point.lat !== "number" || typeof point.lng !== "number"
          || visits.eligibility(sold, visits.eligibleSlugs, visits.settings).status !== "eligible") {
          homeVisit = { status: "unavailable", distanceKm: null };
        } else {
          const visit = visits.quote(visits.base, { lat: point.lat, lng: point.lng }, visits.settings);
          homeVisit = { status: visit.ok ? "inside" : "outside", distanceKm: visit.distanceKm };
          if (visit.ok) calloutFee = visit.calloutFee;
        }
      }
      const total = sumMoney([...sold.map(line => line.price), calloutFee], currency);

      let giftCard: Extract<QuoteResult, { ok: true }>["giftCard"] = { status: "none", value: 0 };
      const giftCardCode = text(fields.giftCardCode);
      if (giftCardCode) {
        const usable = deps.giftCards === undefined ? null : await deps.giftCards.usable(giftCardCode);
        if (usable === null || !usable.ok) {
          giftCard = { status: "invalid", value: 0 };
        } else {
          const value = deps.giftCards!.cardValue(usable.card, sold);
          giftCard = value > 0 ? { status: "applied", value } : { status: "not_applicable", value: 0 };
        }
      }
      const { deposit, balance } = depositAmounts(total, giftCard.value, settings.depositPercent, currency);
      const freeCancellationDeadline = deps.hours.isDate(fields.date) && deps.hours.isTime(fields.time)
        ? deps.policy.freeCancellationDeadline(deps.hours.zonedInstant(fields.date as string, fields.time as string, timeZone), settings.freeCancellationHours)
        : null;
      return {
        ok: true, lines, minutes: deps.basket.totalMinutes(lines, deps.basket.gapMinutes), calloutFee, total, deposit, balance,
        depositPercent: settings.depositPercent, member: !memberCode ? "none" : active !== null ? "applied" : "invalid", giftCard, homeVisit,
        freeCancellationDeadline,
      };
    },

    // The source's POST /api/reserve (see SOURCE.md).
    async reserve(input, payment) {
      checkPayment(payment);
      const body: Record<string, unknown> = isObject(input) ? input : {};
      const language = languageOf(body.language);
      if (body.honeypot) return { ok: true, kind: "ignored", path: `${deps.pathPrefix(language)}/` };
      let command;
      try {
        const { requestKey, verificationToken: _verification, ...fields } = body;
        command = await deps.journal.begin(requestKey, { input: fields, payment });
      } catch (error) {
        if ((error as { code?: string }).code === "invalid_input") return refuse("INVALID_REQUEST_KEY");
        if ((error as { code?: string }).code === "conflict") return refuse("REQUEST_CONFLICT", 409);
        throw error;
      }
      if (command.result) {
        if (command.result.ok && command.result.kind === "sheet") {
          const reservation = await read(command.bookingId);
          return reservation ? nativeHandoff(reservation) : refuse("BOOKING_PENDING", 500);
        }
        return command.result;
      }
      const owner = crypto.randomUUID();
      if (!await deps.journal.acquire(command, owner)) return refuse("BOOKING_PENDING", 500);
      const attempt = async (): Promise<ReserveResult> => {
      if (command.plan) return finishReservation(command.plan, payment);
      if (!Array.isArray(body.items)) return refuse("MISSING_FIELDS");
      const name = text(body.name);
      const phone = text(body.phone);
      const email = addressOf(body.email);
      const message = text(body.message);
      if (!body.date || !body.time || !name || !phone || !email) return refuse("MISSING_FIELDS");
      if (!EMAIL.test(email)) return refuse("INVALID_EMAIL");
      if (name.length > LIMITS.name || phone.length > LIMITS.phone || email.length > LIMITS.email || message.length > LIMITS.message) return refuse("TOO_LONG");

      const { schedule } = await deps.activeSchedule();
      const check = deps.hours.checkBooking(body.date, body.time, schedule.hours, { timeZone, leadDays: deps.leadDays, now });
      if (!check.ok) return refuse(check.code);
      const date = body.date as string;
      const time = body.time as string;

      if (body.items.length === 0) return refuse("MISSING_FIELDS");
      const parsed = deps.basket.parseRequestedLines(body.items, deps.basket.maximumLines === undefined ? {} : { maximumLines: deps.basket.maximumLines });
      if (!parsed.ok) return refuse("MISSING_FIELDS");
      const lines = parsed.lines;
      const minutes = deps.basket.totalMinutes(lines, deps.basket.gapMinutes);
      if (!deps.policy.checkDuration(minutes, settings).ok) return refuse("INVALID_DURATION");

      // A visit at the customer's address: a full address with its point, within the area, and only items offered at home,
      // long enough.
      let homeVisit: HomeVisit | null = null;
      let calloutFee = 0;
      if (body.isHomeVisit === true) {
        const visits = deps.homeVisits;
        if (visits === undefined) return refuse("HOME_VISIT_INELIGIBLE");
        const address = visits.parseAddress(body.homeVisitAddress);
        if (address === null) return refuse("MISSING_FIELDS");
        const quote = visits.quote(visits.base, { lat: address.lat, lng: address.lng }, visits.settings);
        if (!quote.ok) return refuse("OUTSIDE_AREA");
        const fit = visits.eligibility(lines.map((line) => ({ itemSlug: line.itemSlug, minutes: line.minutes })), visits.eligibleSlugs, visits.settings);
        if (fit.status === "ineligible") return refuse("HOME_VISIT_INELIGIBLE");
        if (fit.status === "duration_shortfall") return refuse("HOME_VISIT_TOO_SHORT");
        homeVisit = { address, distanceKm: quote.distanceKm, travelMinutes: quote.travelMinutes };
        calloutFee = quote.calloutFee;
      }

      // A member's voucher prices the items.
      const memberCode = text(body.memberCode);
      let member: Awaited<ReturnType<NonNullable<ReservationsDeps["memberPricing"]>["activeRule"]>> = null;
      if (memberCode) {
        member = deps.memberPricing === undefined ? null : await deps.memberPricing.activeRule(memberCode);
        if (member === null) return refuse("MEMBER_CODE_INVALID");
      }

      // A gift card can pay when it is usable and fewer open bookings hold it than it has sessions left.
      const giftCardCode = text(body.giftCardCode);
      let card: GiftCard | null = null;
      if (giftCardCode) {
        const usable = deps.giftCards === undefined ? null : await deps.giftCards.usable(giftCardCode);
        if (usable === null || !usable.ok) return refuse("GIFT_CARD_INVALID");
        if ((await cardHolds(usable.card.code)) >= usable.sessionsLeft) return refuse("GIFT_CARD_IN_USE");
        card = usable.card;
      }

      // Every price from the catalogue, through the member's rule when there is one.
      const items: ReservationItem[] = [];
      for (const line of lines) {
        const item = deps.catalogue.item(line.itemSlug, language);
        if (item === null) return refuse("UNKNOWN_ITEM");
        let priced: { price: number; minutes: number } | null;
        if (member !== null) {
          priced = deps.memberPricing!.resolveItemPrice(member.rule, item.slug, item.categorySlug, item.options, line.minutes);
        } else {
          const option = deps.catalogue.option(item.slug, line.minutes, language);
          priced = option === null ? null : { price: option.price, minutes: line.minutes };
        }
        if (priced === null || !whole(priced.price)) return refuse("UNKNOWN_ITEM");
        items.push({ itemSlug: item.slug, itemName: item.title, categorySlug: item.categorySlug, minutes: line.minutes, price: priced.price });
      }

      const total = sumMoney([...items.map(item => item.price), calloutFee], currency);
      const giftCardValue = card === null ? 0 : deps.giftCards!.cardValue(card, items);
      if (card !== null && giftCardValue === 0) return refuse("GIFT_CARD_NOT_APPLICABLE");
      const { deposit, balance } = depositAmounts(total, giftCardValue, settings.depositPercent, currency);

      // The time again, just before the booking is stored.
      const planned = { date, time, timeZone, minutes, homeVisit };
      const busySpan = span(planned);
      const available = await slotState(busySpan.start, busySpan.end);
      if (available === "taken") return refuse("SLOT_TAKEN", 409);
      if (available === "unknown") return refuse("AVAILABILITY_UNAVAILABLE", 500);

      const cancelToken = command.cancelToken;
      const ownerCancelToken = command.ownerCancelToken;
      if (typeof cancelToken !== "string" || !cancelToken || cancelToken === ownerCancelToken) throw new RangeError("newToken gives a different text each time");
      const createdAt = command.startedAt;
      const bookingId = command.bookingId;
      const document = {
        _id: bookingId, allocationId: "", requestKey: command.requestKey, paymentChoice: payment,
        status: "awaiting_payment", items, date, time, timeZone, startsAt: deps.hours.zonedInstant(date, time, timeZone), minutes,
        clientName: name, clientPhone: phone, clientEmail: email, message, language, currency, total, deposit, balance, calloutFee, homeVisit,
        memberCode: member === null ? null : member.voucher.code, memberName: member === null ? null : member.voucher.name,
        giftCardCode: card === null ? null : card.code, giftCardValue, giftCardConsumed: false, cancelToken, ownerCancelToken,
        calendarEvent: null, calendarCreationStarted: false,
        createdAt,
      };
      const prepared = document as Reservation;
      prepared.paymentExpiresAt = paymentExpiry(prepared);
      prepared.calendarIntent = calendarIntent(prepared);
      prepared.calendarEvent = deps.calendar.eventReference(prepared.calendarIntent);
      prepared.calendarCreated = false;
      if (deposit > 0) prepared.paymentRequest = paymentIntent(prepared, payment);
      return finishReservation(await deps.journal.prepare(command, prepared), payment);
      };
      try {
        const result = await attempt();
        if (!result.ok && ["BOOKING_PENDING", "CAPACITY_UNAVAILABLE", "AVAILABILITY_UNAVAILABLE"].includes(result.code)) return result;
        const saved = await deps.journal.complete(command, result);
        if (saved.ok && saved.kind === "sheet") {
          if (result.ok && result.kind === "sheet" && result.sheet.id === saved.sheet.id) return result;
          const reservation = await read(command.bookingId);
          return reservation ? nativeHandoff(reservation) : refuse("BOOKING_PENDING", 500);
        }
        return saved;
      } finally { await deps.journal.release(command, owner); }
    },

    async find(id, token) {
      if (!isSecret(id) || !isSecret(token)) return null;
      const found = (await reservations().findOne({ _id: id, cancelToken: token })) as Reservation | null;
      return found === null ? null : viewOf(found);
    },

    // The bookings made with an address, soonest first; the application confirms the address (email verification) first.
    async bookingsByEmail(address, options = {}) {
      const email = addressOf(address);
      if (!EMAIL.test(email) || email.length > LIMITS.email) return [];
      const after = options?.endsAfter;
      if (after !== undefined && !(after instanceof Date && Number.isFinite(after.getTime()))) throw new RangeError("endsAfter is a Date");
      const found = (await reservations().find({ clientEmail: email })) as Reservation[];
      return found.map(viewOf)
        .filter((view) => after === undefined || view.endsAt.getTime() > after.getTime())
        .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },

    // The source's payment webhook for bookings (see SOURCE.md).
    async confirmPayment(summary: CheckoutSummary) {
      if (!isObject(summary) || !isObject(summary.metadata) || summary.metadata.kind !== "reservation") return ignored("not_reservation");
      const id = summary.metadata.reservationId;
      if (typeof id !== "string" || id === "") return ignored("not_found");
      const reservation = await read(id);
      if (reservation === null) return ignored("not_found");
      let paid;
      try { paid = validateMoney(summary.amountTotal); }
      catch { return ignored("payment_mismatch"); }
      if (summary.paid !== true || summary.status !== "paid" || paid.amountMinor !== reservation.deposit
        || paid.currency !== reservation.currency || summary.currency !== reservation.currency) {
        log(`booking ${id}: the checkout did not pay its deposit (paid ${String(summary.paid)}, ${String(summary.amountTotal)} ${String(summary.currency)})`);
        return ignored("payment_mismatch");
      }
      if (reservation.checkoutId && reservation.checkoutId !== summary.id) return ignored("payment_mismatch");
      const paymentReference = typeof summary.paymentReference === "string" && summary.paymentReference !== "" ? summary.paymentReference : null;
      if (paymentReference === null) log(`booking ${id}: the payment has no reference, so it cannot be refunded here`);
      const reference = paymentReference === null ? {} : { paymentReference };
      await reservations().updateOne({ _id: id }, { $set: { paymentSummary: summary, checkoutId: summary.id, ...reference } });
      if (reservation.status === "cancelled") {
        if (reservation.refundStatus === "not_eligible") return ignored("not_awaiting_payment");
        await reservations().updateOne({ _id: id }, { $set: { paidAt: reservation.paidAt ?? now(),
          refundStatus: reservation.refundStatus === "refunded" ? "refunded" : "pending", reconciliation: "capacity_release" } });
        await deps.capacity.release(reservation.allocationId);
        const outcome = reservation.refundStatus === "refunded" ? { ok: true as const, id: reservation.refundId ?? null }
          : await refund({ ...reservation, ...reference });
        await recordRefund(id, outcome);
        return { outcome: "cancelled", reason: "slot_lost", refund: outcome.ok ? "refunded" : outcome.pending ? "pending" : "failed" };
      }
      if (reservation.status !== "awaiting_payment") return ignored("not_awaiting_payment");

      let reason: "too_late" | "slot_lost" | null = null;
      let allocationConfirmed: boolean;
      try { allocationConfirmed = await deps.capacity.status(reservation.allocationId) === "confirmed"; }
      catch { return ignored("capacity_unavailable"); }
      if (!allocationConfirmed) {
        const { schedule } = await deps.activeSchedule();
        const check = deps.hours.checkBooking(reservation.date, reservation.time, schedule.hours,
          { timeZone: reservation.timeZone, leadDays: deps.leadDays, now: () => reservation.createdAt });
        if (!check.ok) {
          reason = "too_late";
        } else {
          const { start, end } = span(reservation);
          const available = await slotState(start, end);
          if (available === "unknown") return ignored("capacity_unavailable");
          if (available === "taken") reason = "slot_lost";
        }
      }

      if (reason === null && !allocationConfirmed) {
        try { await deps.capacity.confirm(reservation.allocationId); }
        catch (error) {
          if ((error as { code?: string }).code === "conflict") reason = "slot_lost";
          else {
            await reservations().updateOne({ _id: id }, { $set: { reconciliation: "capacity_confirmation" } });
            log("capacity confirmation requires retry", error);
            return ignored("capacity_unavailable");
          }
        }
      }
      if (reason !== null) {
        const claimed = await reservations().findOneAndUpdate({ _id: id, status: "awaiting_payment" },
          { $set: { status: "cancelled", cancelledAt: now(), paidAt: now(), cancelledBy: "shop", cancelReason: reason, refundStatus: "pending",
            reconciliation: "capacity_release",
            calendarDeletionPending: Boolean(reservation.calendarEvent || reservation.calendarIntent || reservation.calendarCreationStarted), ...reference } },
          { returnDocument: "after" });
        if (claimed === null) return ignored("already_handled");
        await deps.capacity.release(reservation.allocationId);
        const outcome = await refund(claimed as Reservation);
        await recordRefund(id, outcome);
        const stored = (await read(id)) ?? (claimed as Reservation);
        const refundOutcome = outcome.ok ? "refunded" : outcome.pending ? "pending" : "failed";
        await notify({ type: "payment-cancelled", reservation: stored, language: stored.language, reason, refund: refundOutcome, deposit: stored.deposit });
        if (!outcome.ok && !outcome.pending) {
          log(`the refund of booking ${id} failed: ${outcome.error}`);
          await notify({ type: "refund-failed", reservation: stored, language: stored.language, reason, deposit: stored.deposit, error: outcome.error });
        }
        return { outcome: "cancelled", reason, refund: refundOutcome };
      }

      try {
        if (!await ensureCalendar(reservation)) return ignored("already_handled");
      } catch (error) {
        log(`calendar confirmation for ${id} requires recovery`, error);
        return ignored("capacity_unavailable");
      }
      const confirmed = await reservations().findOneAndUpdate({ _id: id, status: "awaiting_payment", calendarCreated: true,
        calendarAttention: { $exists: false }, $or: [{ calendarDeletionPending: false }, { calendarDeletionPending: { $exists: false } }] },
        { $set: { status: "confirmed", paidAt: now(), ...reference }, $unset: { reconciliation: true } }, { returnDocument: "after" });
      if (confirmed === null) return ignored("already_handled");
      await afterConfirmation(confirmed as Reservation);
      return { outcome: "confirmed" };
    },

    // The source's GET /api/reservations/cancel (see SOURCE.md).
    async preview(token) {
      if (typeof token !== "string" || token === "") return null;
      const reservation = (await reservations().findOne({ $or: [{ cancelToken: token }, { ownerCancelToken: token }] })) as Reservation | null;
      if (reservation === null || reservation.status === "awaiting_payment") return null;
      const by = reservation.ownerCancelToken === token ? "owner" : "customer";
      const terms = { startsAt: reservation.startsAt, now: now(), by, freeCancellationHours: settings.freeCancellationHours } as const;
      const hasDeposit = Boolean(reservation.paymentReference);
      const preview: CancelPreview = {
        items: reservation.items.map((item) => ({ itemName: item.itemName, minutes: item.minutes })), date: reservation.date, time: reservation.time,
        timeZone: reservation.timeZone, startsAt: reservation.startsAt, minutes: reservation.minutes, clientName: reservation.clientName,
        status: reservation.status, by, refundEligible: deps.policy.refundEligible({ ...terms, hasDeposit }),
        giftCardForfeited: deps.policy.cardConsumedByCancellation({ ...terms, hasCard: reservation.giftCardCode !== null }),
        freeCancellationDeadline: deps.policy.freeCancellationDeadline(reservation.startsAt, settings.freeCancellationHours),
        language: reservation.language, deposit: hasDeposit ? reservation.deposit : null, currency: reservation.currency,
        giftCardCode: reservation.giftCardCode, homeVisit: reservation.homeVisit !== null,
      };
      return preview;
    },

    // The source's POST /api/reservations/cancel (see SOURCE.md).
    async cancel(token): Promise<CancelResult> {
      if (typeof token !== "string" || token === "") return { ok: false, status: 400, code: "MISSING_TOKEN" };
      const tokenFilter = { $or: [{ cancelToken: token }, { ownerCancelToken: token }] };
      const cancelledAt = now();
      const current = await reservations().findOne(tokenFilter) as Reservation | null;
      if (!current) return { ok: false, status: 404, code: "NOT_FOUND" };
      const by = current.ownerCancelToken === token ? "owner" : "customer";
      const terms = { startsAt: current.startsAt, now: cancelledAt, by, freeCancellationHours: settings.freeCancellationHours } as const;
      const needsConsumption = current.giftCardCode !== null && deps.policy.cardConsumedByCancellation({ ...terms, hasCard: true });
      const cardConsumptionRequestId = needsConsumption ? current.cardConsumptionRequestId ?? consumptionRequestId(current._id) : undefined;
      const claimed = (await reservations().findOneAndUpdate({ ...tokenFilter, status: "confirmed" }, {
        $set: { status: "cancelled", cancelledAt, cancelledBy: by, reconciliation: "capacity_release",
          calendarDeletionPending: Boolean(current.calendarEvent || current.calendarIntent || current.calendarCreationStarted),
          ...(by === "owner" ? { cancelReason: "business" } : {}),
          cardConsumptionPending: needsConsumption,
          ...(cardConsumptionRequestId ? { cardConsumptionRequestId } : {}),
          ...(current.paymentReference ? { refundStatus: deps.policy.refundEligible({ ...terms, hasDeposit: true }) ? "pending" : "not_eligible" } : {}) } },
        { returnDocument: "before" })) as Reservation | null;
      if (claimed === null) {
        const existing = await reservations().findOne(tokenFilter);
        if (existing?.status === "cancelled") {
          if (existing.cancelledBy === by && existing.cancellationResult) return existing.cancellationResult as Extract<CancelResult, { ok: true }>;
          if (existing.cancelledBy === by) return { ok: false, status: 500, code: "CANCELLATION_PENDING" };
          return { ok: false, status: 400, code: "ALREADY_CANCELLED" };
        }
        if (existing?.status === "completed") return { ok: false, status: 400, code: "ALREADY_COMPLETED" };
        return { ok: false, status: 404, code: "NOT_FOUND" };
      }
      const id = claimed._id;
      try {
        await deps.capacity.release(claimed.allocationId);
        await reservations().updateOne({ _id: id }, { $unset: { reconciliation: true } });
      }
      catch (error) {
        await reservations().updateOne({ _id: id }, { $set: { reconciliation: "capacity_release" } });
        log("capacity release requires retry", error);
      }

      // A late cancellation by the customer uses up the gift card, like the deposit.
      let cardConsumed = false;
      let cardPending = false;
      if (claimed.giftCardCode !== null && deps.policy.cardConsumedByCancellation({ ...terms, hasCard: true })) {
        if (deps.giftCards === undefined) {
          cardPending = true;
          log(`booking ${id}: gift card ${claimed.giftCardCode} should be used up, but the shop has no gift cards service`);
        } else {
          try {
            cardConsumed = await consumeCard({ ...claimed, cardConsumptionRequestId });
            if (!cardConsumed) log(`booking ${id}: gift card ${claimed.giftCardCode} had no session left to use up`);
          } catch (error) {
            cardPending = true;
            log(`booking ${id}: gift card ${claimed.giftCardCode} was not used up`, error);
          }
        }
      }

      let refundOutcome: RefundOutcome = "none";
      let refundError: string | null = null;
      if (claimed.paymentReference) {
        if (!deps.policy.refundEligible({ ...terms, hasDeposit: true })) {
          refundOutcome = "not_eligible";
          try {
            await reservations().updateOne({ _id: id }, { $set: { refundStatus: "not_eligible" } });
          } catch (error) {
            log(`booking ${id}: the refund status was not recorded`, error);
          }
        } else {
          const outcome = await refund(claimed);
          await recordRefund(id, outcome);
          refundOutcome = outcome.ok ? "refunded" : outcome.pending ? "pending" : "failed";
          if (!outcome.ok && !outcome.pending) {
            refundError = outcome.error;
            log(`the refund of booking ${id} failed: ${outcome.error}`);
          }
        }
      }

      if (claimed.calendarEvent || claimed.calendarIntent || claimed.calendarCreationStarted) {
        try {
          await removeCalendar(claimed);
        } catch (error) {
          log(`booking ${id}: its calendar event was not deleted`, error);
        }
      }

      let stored: Reservation = { ...claimed, status: "cancelled", cancelledAt };
      try {
        stored = (await read(id)) ?? stored;
      } catch (error) {
        log(`booking ${id} could not be read back`, error);
      }
      const deposit = claimed.paymentReference ? claimed.deposit : 0;
      if (refundError !== null) {
        await notify({ type: "refund-failed", reservation: stored, language: stored.language, reason: by === "owner" ? "business_cancel" : "customer_cancel", deposit, error: refundError });
      }
      const result = { ok: true as const, refund: refundOutcome, by, cardConsumed };
      if (cardPending) {
        await reservations().updateOne({ _id: id }, { $set: { cardConsumptionPending: true } });
        return { ok: false, status: 500, code: "CANCELLATION_PENDING" };
      }
      await reservations().updateOne({ _id: id }, { $set: { cancellationResult: result, giftCardConsumed: cardConsumed,
        cardConsumptionPending: false } });
      const sent = await notify({ type: "cancelled", reservation: stored, language: stored.language, by, refund: refundOutcome, cardConsumed, deposit });
      await reservations().updateOne({ _id: id }, { $set: { cancellationNotified: sent } });
      return result;
    },

    // The source's GET /api/reservations/status (see SOURCE.md).
    async status(checkoutId) {
      if (typeof checkoutId !== "string" || checkoutId === "" || checkoutId.length > 255) return null;
      const found = await reservations().findOne({ checkoutId }, { projection: { status: 1, cancelReason: 1 } });
      if (found === null) return null;
      return { status: found.status as Reservation["status"], ...(found.cancelReason ? { cancelReason: found.cancelReason as Reservation["cancelReason"] } : {}) };
    },

    async recover(limit = 50) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new RangeError("Recovery limit is 1 to 100");
      const commands = await deps.journal.pending(limit);
      for (const command of commands) {
        try { await service.reserve({ ...command.payload.input, requestKey: command.requestKey }, command.payload.payment); }
        catch (error) { log(`request ${command.bookingId} requires another recovery attempt`, error); }
      }
      const records = (await reservations().find({})) as Reservation[];
      const pending = records.filter(row => row.status === "awaiting_payment" || row.reconciliation
        || row.status === "confirmed" && !row.confirmationNotified
        || row.status === "cancelled" && (row.cardConsumptionPending || row.calendarDeletionPending || row.refundStatus === "pending" || row.refundStatus === "failed" || row.calendarEvent !== null
          || row.checkoutId && !row.paidAt && row.refundStatus !== "refunded"
          || ["customer", "owner"].includes(row.cancelledBy ?? "") && (!row.cancellationResult || !row.cancellationNotified)));
      for (const reservation of pending.slice(0, limit)) {
        try {
          if (reservation.calendarDeletionPending) {
            await removeCalendar(reservation);
            if (reservation.calendarAttention === "deleted" && reservation.status !== "cancelled") continue;
          }
          if (reservation.reconciliation === "capacity_release") {
            await deps.capacity.release(reservation.allocationId);
            await reservations().updateOne({ _id: reservation._id }, { $unset: { reconciliation: true } });
          }
          if (reservation.status === "confirmed" && !reservation.confirmationNotified) {
            await afterConfirmation(reservation);
            continue;
          }
          if (reservation.status === "awaiting_payment") {
            if (reservation.deposit === 0 && reservation.paymentChoice) {
              await finishReservation(reservation, reservation.paymentChoice);
              continue;
            }
            const summary = reservation.paymentSummary ?? (reservation.checkoutId
              ? reservation.paymentKind === "sheet" ? await deps.payments.payment(reservation.checkoutId)
                : await deps.payments.checkout(reservation.checkoutId) : null);
            if (summary?.paid) { await service.confirmPayment(summary); continue; }
            if (summary && (summary.status === "cancelled"
              || reservation.paymentKind !== "sheet" && ["failed", "expired"].includes(summary.status))) {
              await cancelAwaiting(reservation, "checkout_failed");
              continue;
            }
            const expiresAt = paymentExpiry(reservation);
            if (now().getTime() >= expiresAt.getTime()) {
              if (!reservation.checkoutId && reservation.paymentStartedAt) continue;
              if (reservation.paymentKind === "sheet" && reservation.checkoutId) {
                const cancelled = await deps.payments.cancelPayment(reservation.checkoutId);
                if (!cancelled.ok) continue;
                if (cancelled.payment.paid) { await service.confirmPayment(cancelled.payment); continue; }
                if (cancelled.payment.status !== "cancelled") continue;
              } else if (reservation.checkoutId) {
                continue;
              }
              await cancelAwaiting(reservation, "checkout_failed");
            }
          } else if (reservation.status === "cancelled") {
            if (reservation.cardConsumptionPending) await consumeCard(reservation);
            if (reservation.checkoutId && !reservation.paidAt && reservation.refundStatus !== "refunded") {
              const summary = reservation.paymentKind === "sheet" ? await deps.payments.payment(reservation.checkoutId)
                : await deps.payments.checkout(reservation.checkoutId);
              if (summary?.paid) { await service.confirmPayment(summary); continue; }
            }
            if (["pending", "failed"].includes(reservation.refundStatus ?? "")) await recordRefund(reservation._id, await refund(reservation));
            if (reservation.calendarEvent || reservation.calendarDeletionPending) await removeCalendar(reservation);
            if (["customer", "owner"].includes(reservation.cancelledBy ?? "")) {
              const stored = await read(reservation._id) ?? reservation;
              if (stored.cardConsumptionPending) continue;
              const by = stored.cancelledBy as "customer" | "owner";
              const refund = stored.refundStatus === "refunded" ? "refunded" : stored.refundStatus === "not_eligible" ? "not_eligible"
                : stored.refundStatus === "pending" ? "pending" : stored.refundStatus === "failed" ? "failed" : "none";
              const result = { ok: true as const, by, refund, cardConsumed: stored.giftCardConsumed };
              await reservations().updateOne({ _id: stored._id }, { $set: { cancellationResult: result } });
              if (!stored.cancellationNotified) {
                const sent = await notify({ type: "cancelled", reservation: stored, language: stored.language, by, refund,
                  cardConsumed: stored.giftCardConsumed, deposit: stored.paymentReference ? stored.deposit : 0 });
                await reservations().updateOne({ _id: stored._id }, { $set: { cancellationNotified: sent } });
              }
            }
          }
        } catch (error) { log(`booking ${reservation._id} requires another recovery attempt`, error); }
      }
      return { attemptedRequests: commands.length, attemptedBookings: Math.min(pending.length, limit) };
    },

    eventText(reservation, override) {
      return eventText(reservation, { hours: deps.hours, money: deps.money, labels: { ...labels, ...override } });
    },
  };
  return service;
}
