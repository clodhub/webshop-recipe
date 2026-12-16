// Recipe-owned booking workflow with explicit capability collaborators.
import { RESERVATIONS_COLLECTION, createReservations, type BookingView } from '../booking/index.ts';
import { unconfiguredPayments } from '../booking/no-payments.ts';
import * as hours from '../../components/opening-hours/server/index.ts';
import * as slots from '../../components/appointment-slots/server/index.ts';
import * as policy from '../../components/booking-policy/server/index.ts';
import * as basket from '../../components/basket/server/index.ts';
import * as money from '../../components/money/server/index.ts';
import { settings } from '../config.ts';
import { catalogue } from '../content/index.ts';
import { notifyBooking, reservationTexts } from '../emails/booking.ts';
import { activeSchedule, bookingCalendar } from './hours.ts';
import { calendar, calendarNames } from './calendar.ts';
import { emailVerificationOffered, isAddress, isVerified } from './email-verification.ts';
import { giftCardsService } from './gift-cards.ts';
import { homeVisitsForBooking } from './home-visits.ts';
import { clientKey } from './host.ts';
import { defaultLocale, languageFor, pathPrefix } from './language.ts';
import { count, secondsUntil, uncount } from './limits.ts';
import { memberPricingService } from './member-pricing.ts';
import { currency } from './money.ts';
import { payments, paymentsOffered, simulatedReference, type CheckoutSummary, type SheetPayment } from './payments.ts';
import { appointmentCapacity } from './capacity.ts';
import { durableBookingState } from './booking-state.ts';
import type { MoneyValue } from '../booking/values.ts';

type Reservations = ReturnType<typeof createReservations>;

export type ScheduleInfoView = {
  id: string; hours: Record<string, Array<{ open: string; close: string }>>; closedDays: number[]; byAppointmentDays: number[]; updatedAt: string | null;
};
export type BookingDatesView = { timeZone: string; earliestDate: string; firstDate: string; closedDays: number[]; byAppointmentDays: number[] };
export type AvailabilityView = { ok: true; date: string; minutes: number; slots: Array<{ start: string; end: string }> } | { ok: false; status: number; code: string };
type Refusal = { ok: false; status: number; code: string; retryAfter?: number };
export type ReserveView = { ok: true; kind: 'ignored'; path: string } | { ok: true; kind: 'confirmed' } | { ok: true; kind: 'checkout'; url: string } | Refusal;
export type CancelPreviewView = {
  items: Array<{ itemName: string; minutes: number }>; date: string; time: string; timeZone: string; startsAt: string; minutes: number; clientName: string;
  status: string; by: 'customer' | 'owner'; refundEligible: boolean; giftCardForfeited: boolean; freeCancellationDeadline: string; language: string;
  deposit: number | null; currency: string; giftCardCode: string | null; homeVisit: boolean;
};
export type CancelView = { ok: true; refund: 'none' | 'pending' | 'refunded' | 'not_eligible' | 'failed'; by: 'customer' | 'owner'; cardConsumed: boolean } | { ok: false; status: number; code: string };
export type StatusView = { status: string; cancelReason?: string };
export type QuoteLine = { itemSlug: string; itemName: string; minutes: number; price: number; listPrice: number; available: boolean };
export type QuoteView =
  | {
      ok: true; lines: QuoteLine[]; minutes: number; calloutFee: number; total: number; deposit: number; balance: number; depositPercent: number;
      currency?: string; values?: Record<'calloutFee' | 'total' | 'deposit' | 'balance' | 'giftCard', MoneyValue>;
      member: 'none' | 'applied' | 'invalid'; giftCard: { status: 'none' | 'applied' | 'invalid' | 'not_applicable'; value: number };
      homeVisit: { status: 'none' | 'inside' | 'outside' | 'unavailable'; distanceKm: number | null }; freeCancellationDeadline: string | null;
    }
  | { ok: false; status: number; code: string };

// The deposit's payment: the provider's checkout page, or what an app's payment sheet needs.
export type PaymentView = { kind: 'checkout'; id: string; url: string } | ({ kind: 'sheet' } & SheetPayment);
// A booking just made: its id, the customer's token, and the deposit's payment when one is due.
export type BookView =
  | { ok: true; id: string; token: string; status: 'awaiting_payment' | 'confirmed'; payment: PaymentView | null }
  | Refusal;
// A stored booking as its customer's token shows it, with the booking policy's answers for now.
export type StoredBookingView = BookingView;

export const bookingOffered = true;
const KEY = Symbol.for('shop.reservations');
// Bookings a client may make in an hour, counted by its address as the host wrote it (an IPv6 address by its /64): a household
// or an office behind one address books a few visits, while a script that fills the free times is held back.
const BOOKINGS_PER_HOUR = 10;
const mutationAllowed = () => {
  if (process.env.BOOKING_MAINTENANCE === '1') throw new Error('Booking is paused for storage transfer');
};

async function open(): Promise<Reservations> {
  const [durable, calendarClient, giftCards, memberPricing, texts] = await Promise.all([
    durableBookingState(), calendar(), giftCardsService(), memberPricingService(), reservationTexts(),
  ]);
  const homeVisits = homeVisitsForBooking();
  const service = createReservations({
    organisationId: durable.context.organisationId,
    records: durable.records,
    journal: durable.journal,
    capacity: await appointmentCapacity(),
    payments: paymentsOffered ? payments() : unconfiguredPayments(currency),
    calendar: calendarClient,
    calendars: calendarNames(),
    hours,
    slots,
    policy: { ...policy, settings: policy.installedSettings() },
    catalogue,
    basket: { ...basket, ...basket.installedSettings() },
    money: { ...money, currency },
    bookingCalendar,
    activeSchedule,
    leadDays: hours.installedSettings().leadDays,
    bufferMinutes: slots.installedSettings().bufferMinutes,
    stepMinutes: slots.installedSettings().stepMinutes,
    ...(giftCards ? { giftCards } : {}),
    ...(memberPricing ? { memberPricing } : {}),
    ...(homeVisits ? { homeVisits } : {}),
    notify: notifyBooking,
    siteAddress: new URL(settings.siteAddress).origin,
    pathPrefix,
    ownerLanguage: defaultLocale,
    labels: texts.labels,
    depositLabel: texts.depositLabel,
  });
  await service.ensureIndexes();
  return service;
}

function service(): Promise<Reservations> {
  const host = globalThis as unknown as Record<symbol, Promise<Reservations> | undefined>;
  host[KEY] ??= open().catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

// On a live shop, the bookings among those the filter finds whose deposit was paid with the simulated payments: such a booking is
// none to its customer (its token, the wallet, the success page), while the owner's link still opens and cancels it.
async function simulatedBookings(filter: Record<string, unknown>): Promise<Set<string>> {
  if (!settings.live) return new Set();
  const found = (await (await durableBookingState()).records.collection(RESERVATIONS_COLLECTION).find(filter)) as Array<{ _id: unknown; checkoutId?: unknown; paymentReference?: unknown }>;
  return new Set(found.filter((doc) => simulatedReference(doc.checkoutId) || simulatedReference(doc.paymentReference)).map((doc) => String(doc._id)));
}

const customersOwn = async (token: unknown) => typeof token !== 'string' || token === '' || (await simulatedBookings({ cancelToken: token })).size === 0;

export async function scheduleInfo(): Promise<ScheduleInfoView> {
  const info = await (await service()).scheduleInfo();
  return { ...info, updatedAt: info.updatedAt ? info.updatedAt.toISOString() : null };
}

// The booking page's calendar: the shop's time zone, the first date it may offer and the first open one, and the closed days.
export async function bookingDates(): Promise<BookingDatesView> {
  const info = await scheduleInfo();
  const timeZone = bookingCalendar.timeZone;
  const leadDays = hours.installedSettings().leadDays;
  return {
    timeZone, earliestDate: hours.earliestBookableDate(timeZone, leadDays), firstDate: hours.firstBookableDate(info.hours, timeZone, leadDays),
    closedDays: info.closedDays, byAppointmentDays: info.byAppointmentDays,
  };
}

export async function availability(query: { date: unknown; minutes: unknown; travel: boolean }): Promise<AvailabilityView> {
  return (await service()).availability(query);
}

// The request's fields in one of the shop's languages, and the deposit's payment: with sheet (the Stripe API version of the app's
// SDK) a payment for the app's sheet, else the provider's page, after which the customer comes back to
// /reserve/success?checkout=<id>, or on leaving it to /reserve/cancelled.
function bookingRequest(input: unknown, sheet: string | null, request: Request) {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const language = languageFor(typeof fields.language === 'string' ? fields.language : null);
  const site = new URL(settings.siteAddress).origin + pathPrefix(language);
  const payment = sheet ? { kind: 'sheet' as const, ephemeralKeyVersion: sheet }
    : { kind: 'checkout' as const, successUrl: `${site}/reserve/success?checkout={CHECKOUT_ID}`, cancelUrl: `${site}/reserve/cancelled` };
  return { fields: { ...fields, language, requestKey: request.headers.get('Idempotency-Key') ?? fields.requestKey }, payment };
}

// A booking request, counted for its client before it is made, so requests sent together cannot pass the limit, and taken back
// when it makes no booking (a refusal, or a filled honeypot): the count holds the bookings made.
async function counted<T extends ReserveView | BookView>(request: Request, make: () => Promise<T>): Promise<T | Refusal> {
  if (await (await durableBookingState()).journal.has(request.headers.get('Idempotency-Key'))) return make();
  const key = `booking from\n${clientKey(request)}`;
  const window = await count(key, 60 * 60);
  if (window.count > BOOKINGS_PER_HOUR) {
    await uncount(key);
    return { ok: false, status: 429, code: 'TOO_MANY_REQUESTS', retryAfter: secondsUntil(window.endsAt) };
  }
  const result = await make();
  if (result.ok ? 'kind' in result && result.kind === 'ignored' : result.status < 500) await uncount(key);
  return result;
}

// What a booking request passes before it is made: an address the email check accepts, and for a booking with nothing to pay
// one its customer confirmed (this browser's cookie, or an app's verificationToken), so nobody books in another's name or fills
// the free times without a mailbox of their own. A request the booking itself refuses (a filled honeypot, a service, a code or
// a place that does not apply) goes on, to be refused with its own code.
async function admitted(fields: Record<string, unknown>, request: Request, token: string | null): Promise<Refusal | null> {
  if (!emailVerificationOffered || (typeof fields.honeypot === 'string' && fields.honeypot !== '')) return null;
  if (!isAddress(fields.email)) return typeof fields.email === 'string' && fields.email.trim() !== '' ? { ok: false, status: 400, code: 'INVALID_EMAIL' } : null;
  if (await isVerified(request.headers.get('cookie'), fields.email, token)) return null;
  // Priced as reserve prices it: a home visit with the point of its address.
  const home = fields.homeVisitAddress;
  const quote = await (await service()).quote(typeof home === 'object' && home !== null ? { ...fields, point: home } : fields);
  if (!quote.ok || quote.deposit > 0 || quote.lines.some((line) => !line.available)) return null;
  if (quote.member === 'invalid' || ['invalid', 'not_applicable'].includes(quote.giftCard.status)) return null;
  if (quote.homeVisit.status === 'outside' || quote.homeVisit.status === 'unavailable') return null;
  return { ok: false, status: 403, code: 'EMAIL_NOT_VERIFIED' };
}

// The booking form's request: confirmed at once, or the deposit's payment page.
export async function reserve(input: unknown, request: Request): Promise<ReserveView> {
  mutationAllowed();
  const { fields, payment } = bookingRequest(input, null, request);
  return counted(request, async (): Promise<ReserveView> => {
    const refused = await admitted(fields, request, null);
    if (refused) return refused;
    const result = await (await service()).reserve(fields, payment);
    if (!result.ok || result.kind === 'ignored') return result;
    if (result.kind === 'confirmed') return { ok: true, kind: 'confirmed' };
    if (result.kind === 'checkout') return { ok: true, kind: 'checkout', url: result.checkout.url };
    throw new Error(`booking ${result.id}: a sheet payment came back for a checkout`);
  });
}

export async function confirmBookingPayment(summary: CheckoutSummary): Promise<string> {
  mutationAllowed();
  const result = await (await service()).confirmPayment(summary);
  if (result.outcome === 'ignored' && result.reason === 'capacity_unavailable') throw new Error('Capacity confirmation requires retry');
  return 'reason' in result ? `${result.outcome}:${result.reason}` : result.outcome;
}

export async function cancelPreview(token: unknown): Promise<CancelPreviewView | null> {
  if (!(await customersOwn(token))) return null;
  const preview = await (await service()).preview(token);
  if (!preview) return null;
  return { ...preview, startsAt: preview.startsAt.toISOString(), freeCancellationDeadline: preview.freeCancellationDeadline.toISOString() };
}

export async function cancelBooking(token: unknown): Promise<CancelView> {
  mutationAllowed();
  if (!(await customersOwn(token))) return { ok: false, status: 404, code: 'NOT_FOUND' };
  return (await service()).cancel(token);
}

export async function bookingStatus(checkoutId: unknown): Promise<StatusView | null> {
  if (settings.live && simulatedReference(checkoutId)) return null;
  return (await service()).status(checkoutId);
}

// The summary the booking page shows before the request is sent, priced as reserve prices it.
export async function quoteBooking(input: unknown): Promise<QuoteView> {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const quote = await (await service()).quote({ ...fields, language: languageFor(typeof fields.language === 'string' ? fields.language.trim() || null : null) });
  if (!quote.ok) return quote;
  const value = (amountMinor: number): MoneyValue => {
    if (!Number.isSafeInteger(amountMinor)) throw new RangeError('Money requires exact minor units');
    return { amountMinor, currency };
  };
  return { ...quote, currency, values: { calloutFee: value(quote.calloutFee), total: value(quote.total), deposit: value(quote.deposit),
    balance: value(quote.balance), giftCard: value(quote.giftCard.value) },
    freeCancellationDeadline: quote.freeCancellationDeadline ? quote.freeCancellationDeadline.toISOString() : null };
}

// A date and time on the shop's clock as an instant.
export function shopInstant(date: string, time: string): Date {
  return hours.zonedInstant(date, time, bookingCalendar.timeZone);
}

// Takes a booking for the shop API: its id, the customer's token, and the deposit's payment when one is due; with options.sheet
// (the Stripe API version of the app's SDK) a payment for the app's sheet instead of a checkout, and with verificationToken the
// app's confirmation of the customer's address. A filled honeypot is REFUSED.
export async function book(input: unknown, request: Request, options: { sheet?: string | null; verificationToken?: string | null } = {}): Promise<BookView> {
  mutationAllowed();
  const { fields, payment } = bookingRequest(input, options.sheet ?? null, request);
  return counted(request, async (): Promise<BookView> => {
    const refused = await admitted(fields, request, options.verificationToken ?? null);
    if (refused) return refused;
    const result = await (await service()).reserve(fields, payment);
    if (!result.ok) return result;
    if (result.kind === 'ignored') return { ok: false, status: 400, code: 'REFUSED' };
    const paid = result.kind === 'checkout' ? { kind: 'checkout' as const, ...result.checkout } : result.kind === 'sheet' ? { kind: 'sheet' as const, ...result.sheet } : null;
    return { ok: true, id: result.id, token: result.token, status: result.kind === 'confirmed' ? 'confirmed' : 'awaiting_payment', payment: paid };
  });
}

// The booking with this id whose customer's token this is; null when there is none.
export async function storedBooking(id: string, token: string): Promise<StoredBookingView | null> {
  const view = await (await service()).find(id, token);
  return view && (await simulatedBookings({ _id: id })).size === 0 ? view : null;
}

// The bookings made with an address that end after the moment given, soonest first, for the customer's wallet.
export async function bookingsOf(email: string, endsAfter: Date): Promise<StoredBookingView[]> {
  const views = await (await service()).bookingsByEmail(email, { endsAfter });
  const simulated = views.length ? await simulatedBookings({ _id: { $in: views.map((view) => view.id) } }) : new Set<string>();
  return views.filter((view) => !simulated.has(view.id));
}

export async function recoverBookings(limit = 50) {
  mutationAllowed();
  return (await service()).recover(limit);
}
