// Bookings (the reservations slot) with every collaborator they need: the records store, payments, the calendar, the
// opening hours, slots, policy, basket, catalogue and money, and gift cards, member prices and home visits when offered.
import { createReservations, type BookingView } from '../../components/reservations/server/index.ts';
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
import { giftCardsService } from './gift-cards.ts';
import { homeVisitsForBooking } from './home-visits.ts';
import { defaultLocale, languageFor, pathPrefix } from './language.ts';
import { memberPricingService } from './member-pricing.ts';
import { currency } from './money.ts';
import { payments, type CheckoutSummary, type SheetPayment } from './payments.ts';
import { records } from './records.ts';

type Reservations = ReturnType<typeof createReservations>;

export type ScheduleInfoView = {
  id: string; hours: Record<string, Array<{ open: string; close: string }>>; closedDays: number[]; byAppointmentDays: number[]; updatedAt: string | null;
};
export type BookingDatesView = { timeZone: string; earliestDate: string; firstDate: string; closedDays: number[]; byAppointmentDays: number[] };
export type AvailabilityView = { ok: true; date: string; minutes: number; slots: Array<{ start: string; end: string }> } | { ok: false; status: number; code: string };
export type ReserveView = { ok: true; kind: 'ignored'; path: string } | { ok: true; kind: 'confirmed' } | { ok: true; kind: 'checkout'; url: string } | { ok: false; status: number; code: string };
export type CancelPreviewView = {
  items: Array<{ itemName: string; minutes: number }>; date: string; time: string; timeZone: string; startsAt: string; minutes: number; clientName: string;
  status: string; by: 'customer' | 'owner'; refundEligible: boolean; giftCardForfeited: boolean; freeCancellationDeadline: string; language: string;
  deposit: number | null; currency: string; giftCardCode: string | null; homeVisit: boolean;
};
export type CancelView = { ok: true; refund: 'none' | 'refunded' | 'not_eligible' | 'failed'; by: 'customer' | 'owner'; cardConsumed: boolean } | { ok: false; status: number; code: string };
export type StatusView = { status: string; cancelReason?: string };
export type QuoteLine = { itemSlug: string; itemName: string; minutes: number; price: number; listPrice: number; available: boolean };
export type QuoteView =
  | {
      ok: true; lines: QuoteLine[]; minutes: number; calloutFee: number; total: number; deposit: number; balance: number; depositPercent: number;
      member: 'none' | 'applied' | 'invalid'; giftCard: { status: 'none' | 'applied' | 'invalid' | 'not_applicable'; value: number };
      homeVisit: { status: 'none' | 'inside' | 'outside' | 'unavailable'; distanceKm: number | null }; freeCancellationDeadline: string | null;
    }
  | { ok: false; status: number; code: string };

// The deposit's payment: the provider's checkout page, or what an app's payment sheet needs.
export type PaymentView = { kind: 'checkout'; id: string; url: string } | ({ kind: 'sheet' } & SheetPayment);
// A booking just made: its id, the customer's token, and the deposit's payment when one is due.
export type BookView =
  | { ok: true; id: string; token: string; status: 'awaiting_payment' | 'confirmed'; payment: PaymentView | null }
  | { ok: false; status: number; code: string };
// A stored booking as its customer's token shows it, with the booking policy's answers for now.
export type StoredBookingView = BookingView;

export const bookingOffered = true;
const KEY = Symbol.for('shop.reservations');

async function open(): Promise<Reservations> {
  const [store, calendarClient, giftCards, memberPricing, texts] = await Promise.all([
    records(), calendar(), giftCardsService(), memberPricingService(), reservationTexts(),
  ]);
  const homeVisits = homeVisitsForBooking();
  const service = createReservations({
    records: store,
    payments: payments(),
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
function request(input: unknown, sheet: string | null) {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const language = languageFor(typeof fields.language === 'string' ? fields.language : null);
  const site = new URL(settings.siteAddress).origin + pathPrefix(language);
  const payment = sheet ? { kind: 'sheet' as const, ephemeralKeyVersion: sheet }
    : { kind: 'checkout' as const, successUrl: `${site}/reserve/success?checkout={CHECKOUT_ID}`, cancelUrl: `${site}/reserve/cancelled` };
  return { fields: { ...fields, language }, payment };
}

// The booking form's request: confirmed at once, or the deposit's payment page.
export async function reserve(input: unknown): Promise<ReserveView> {
  const { fields, payment } = request(input, null);
  const result = await (await service()).reserve(fields, payment);
  if (!result.ok || result.kind === 'ignored') return result;
  if (result.kind === 'confirmed') return { ok: true, kind: 'confirmed' };
  if (result.kind === 'checkout') return { ok: true, kind: 'checkout', url: result.checkout.url };
  throw new Error(`booking ${result.id}: a sheet payment came back for a checkout`);
}

export async function confirmBookingPayment(summary: CheckoutSummary): Promise<string> {
  const result = await (await service()).confirmPayment(summary);
  return 'reason' in result ? `${result.outcome}:${result.reason}` : result.outcome;
}

export async function cancelPreview(token: unknown): Promise<CancelPreviewView | null> {
  const preview = await (await service()).preview(token);
  if (!preview) return null;
  return { ...preview, startsAt: preview.startsAt.toISOString(), freeCancellationDeadline: preview.freeCancellationDeadline.toISOString() };
}

export async function cancelBooking(token: unknown): Promise<CancelView> {
  return (await service()).cancel(token);
}

export async function bookingStatus(checkoutId: unknown): Promise<StatusView | null> {
  return (await service()).status(checkoutId);
}

// The summary the booking page shows before the request is sent, priced as reserve prices it.
export async function quoteBooking(input: unknown): Promise<QuoteView> {
  const fields = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const quote = await (await service()).quote({ ...fields, language: languageFor(typeof fields.language === 'string' ? fields.language.trim() || null : null) });
  if (!quote.ok) return quote;
  return { ...quote, freeCancellationDeadline: quote.freeCancellationDeadline ? quote.freeCancellationDeadline.toISOString() : null };
}

// A date and time on the shop's clock as an instant.
export function shopInstant(date: string, time: string): Date {
  return hours.zonedInstant(date, time, bookingCalendar.timeZone);
}

// Takes a booking for the shop API: its id, the customer's token, and the deposit's payment when one is due; with options.sheet
// (the Stripe API version of the app's SDK) a payment for the app's sheet instead of a checkout. A filled honeypot is REFUSED.
export async function book(input: unknown, options: { sheet?: string | null } = {}): Promise<BookView> {
  const { fields, payment } = request(input, options.sheet ?? null);
  const result = await (await service()).reserve(fields, payment);
  if (!result.ok) return result;
  if (result.kind === 'ignored') return { ok: false, status: 400, code: 'REFUSED' };
  const paid = result.kind === 'checkout' ? { kind: 'checkout' as const, ...result.checkout } : result.kind === 'sheet' ? { kind: 'sheet' as const, ...result.sheet } : null;
  return { ok: true, id: result.id, token: result.token, status: result.kind === 'confirmed' ? 'confirmed' : 'awaiting_payment', payment: paid };
}

// The booking with this id whose customer's token this is; null when there is none.
export async function storedBooking(id: string, token: string): Promise<StoredBookingView | null> {
  return (await service()).find(id, token);
}

// The bookings made with an address that end after the moment given, soonest first, for the customer's wallet.
export async function bookingsOf(email: string, endsAfter: Date): Promise<StoredBookingView[]> {
  return (await service()).bookingsByEmail(email, { endsAfter });
}
