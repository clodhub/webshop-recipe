// The booking routes of the shop API (com.clodhub/reservations-http): free times, the price of a booking, booking, a
// booking's state, cancelling, and the booking as a calendar file. A booking is reached by its id and its token.
import {
  OPERATIONS, type Availability, type Booking, type BookingCancelled, type BookingCreated, type BookingStatus, type CancelReason, type CancelledBy,
  type ErrorCode, type Payment, type Place, type Quote, type RefundStatus,
} from '../reservations.ts';
import { guarded, iso, json, pathParameters, query, readBody, refuser, requestedLanguage, sheetChoice, text, type Body, type Messages, type MoneyOf, type Refuse } from './http.ts';

type Failure = { ok: false; status: number; code: string };
type Point = { lat: number; lng: number };

// A stored booking as the handler reads it (reservations' BookingView), with the booking policy's answers for now.
export type StoredBooking = {
  id: string; token: string; status: 'awaiting_payment' | 'expired' | 'confirmed' | 'cancelled' | 'completed'; language: string;
  date: string; time: string; timeZone: string; startsAt: Date; endsAt: Date; minutes: number;
  items: ReadonlyArray<{ itemSlug: string; itemName: string; minutes: number; price: number }>;
  total: number; calloutFee: number; deposit: number; balance: number; depositPaid: boolean;
  homeVisit: { address: { street: string; city: string; postalCode: string; notes: string; lat: number; lng: number }; distanceKm: number } | null;
  memberCode: string | null; giftCardCode: string | null; giftCardValue: number;
  freeCancellationDeadline: Date; refundOnCancel: boolean; createdAt: Date;
  cancelledAt: Date | null; cancelledBy: string | null; cancelReason: string | null; refundStatus: string | null;
};
export type QuoteResult =
  | {
      ok: true; minutes: number; calloutFee: number; total: number; deposit: number; balance: number; depositPercent: number;
      lines: ReadonlyArray<{ itemSlug: string; itemName: string; minutes: number; price: number; listPrice: number; available: boolean }>;
      member: 'none' | 'applied' | 'invalid'; giftCard: { status: 'none' | 'applied' | 'invalid' | 'not_applicable'; value: number };
      homeVisit: { status: 'none' | 'inside' | 'outside' | 'unavailable'; distanceKm: number | null }; freeCancellationDeadline: string | null;
    }
  | Failure;
// The deposit's payment: the provider's page, or what an app's payment sheet needs besides the shop's publishable key.
export type PaymentStarted =
  | { kind: 'checkout'; id: string; url: string }
  | { kind: 'sheet'; id: string; clientSecret: string; customer: string; ephemeralKey: string };
export type BookResult = { ok: true; id: string; token: string; status: 'awaiting_payment' | 'confirmed'; payment: PaymentStarted | null } | (Failure & { retryAfter?: number });

export type ReservationsServices = {
  offered: boolean;
  // Payments are real; otherwise every payment is simulated.
  live: boolean;
  timeZone: string;
  availability(query: { date: unknown; minutes: unknown; travel: boolean }): Promise<{ ok: true; date: string; minutes: number; slots: ReadonlyArray<{ start: string; end: string }> } | Failure>;
  // A date and time on the shop's clock as an instant.
  instant(date: string, time: string): Date;
  quote(input: Body): Promise<QuoteResult>;
  // With sheet (the app SDK's Stripe API version), the deposit is a payment for the app's sheet instead of a checkout; the request
  // names the client and may hold the browser's confirmation of the address, and token is an app's.
  book(input: Body, sheet: string | null, request: Request, token: string | null): Promise<BookResult>;
  find(id: string, token: string): Promise<StoredBooking | null>;
  cancel(token: string): Promise<{ ok: true; refund: string; by: string; cardConsumed: boolean } | Failure>;
  // An item's name in a language, or the name the booking stored.
  itemName(itemSlug: string, language: string, stored: string): string;
  shop: { name: string; address: string; position: Point | null; host: string };
  links: { cancelPage(language: string, token: string): string; calendar(id: string, token: string): string };
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

const SECRET = /^[A-Za-z0-9_-]{1,200}$/;

function statusOf(stored: StoredBooking): BookingStatus {
  return stored.status === 'awaiting_payment' ? 'pending' : stored.status;
}

const REFUNDS: readonly RefundStatus[] = ['none', 'pending', 'refunded', 'not_eligible', 'failed'];
const BY: readonly CancelledBy[] = ['customer', 'owner', 'shop'];
const REASONS: readonly CancelReason[] = ['too_late', 'slot_lost', 'business', 'checkout_failed'];
const refundOf = (value: string | null): RefundStatus => (REFUNDS as readonly string[]).includes(value ?? '') ? (value as RefundStatus) : 'none';

function placeOf(stored: StoredBooking, services: ReservationsServices): Place {
  if (!stored.homeVisit) return { kind: 'shop', name: services.shop.name, address: services.shop.address, position: services.shop.position };
  const { street, city, postalCode, notes, lat, lng } = stored.homeVisit.address;
  return { kind: 'home', street, city, postalCode, notes, position: { lat, lng }, distanceKm: stored.homeVisit.distanceKm };
}

// A booking as GET /bookings/{id} answers it in a language; the wallet keeps the same answer.
export function bookingView(stored: StoredBooking, services: ReservationsServices, language: string): Booking {
  const money = (amount: number) => services.money(amount, language);
  const status = statusOf(stored);
  return {
    id: stored.id, status, language: stored.language, date: stored.date, time: stored.time, timeZone: stored.timeZone,
    startsAt: iso(stored.startsAt), endsAt: iso(stored.endsAt), minutes: stored.minutes,
    services: stored.items.map((item) => ({ itemSlug: item.itemSlug, itemName: services.itemName(item.itemSlug, language, item.itemName), minutes: item.minutes, price: money(item.price) })),
    place: placeOf(stored, services), total: money(stored.total), calloutFee: money(stored.calloutFee), deposit: money(stored.deposit),
    depositPaid: stored.depositPaid, balance: money(stored.balance),
    giftCard: stored.giftCardCode ? { code: stored.giftCardCode, value: money(stored.giftCardValue) } : null, memberCode: stored.memberCode,
    freeCancellationUntil: iso(stored.freeCancellationDeadline), refundOnCancel: status === 'confirmed' && stored.refundOnCancel,
    cancellation: stored.status !== 'cancelled' ? null : {
      at: stored.cancelledAt ? iso(stored.cancelledAt) : null,
      by: (BY as readonly string[]).includes(stored.cancelledBy ?? '') ? (stored.cancelledBy as CancelledBy) : 'customer',
      reason: (REASONS as readonly string[]).includes(stored.cancelReason ?? '') ? (stored.cancelReason as CancelReason) : null,
      refund: refundOf(stored.refundStatus),
    },
    cancelUrl: services.links.cancelPage(stored.language, stored.token), calendarUrl: services.links.calendar(stored.id, stored.token),
  };
}

// GET /availability?date=&minutes=&travel=
export async function getAvailability(request: Request, services: ReservationsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Availability', refuse, async () => {
    const travel = ['true', '1'].includes(query(request, 'travel') ?? '');
    const result = await services.availability({ date: query(request, 'date'), minutes: query(request, 'minutes'), travel });
    if (!result.ok) {
      const status = (OPERATIONS['availability-get'].errors as Record<string, number>)[result.code];
      return status ? refuse(status, result.code as ErrorCode) : refuse(500, 'FAILED');
    }
    const answer: Availability = {
      date: result.date, minutes: result.minutes, travel, timeZone: services.timeZone,
      slots: result.slots.map((slot) => {
        const startsAt = services.instant(result.date, slot.start);
        return { time: slot.start, endTime: slot.end, startsAt: iso(startsAt), endsAt: iso(new Date(startsAt.getTime() + result.minutes * 60_000)) };
      }),
    };
    return json(answer);
  });
}

// POST /bookings/quote
export async function postQuote(request: Request, services: ReservationsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  if (!body || !Array.isArray(body.lines)) return refuse(400, 'MISSING_FIELDS');
  return guarded('Booking quote', refuse, async () => {
    const result = await services.quote({
      language, items: body.lines, date: body.date, time: body.time, isHomeVisit: body.homeVisit !== undefined && body.homeVisit !== null,
      point: body.homeVisit, memberCode: text(body.memberCode), giftCardCode: text(body.giftCardCode),
    });
    if (!result.ok) return result.code === 'MISSING_FIELDS' ? refuse(400, 'MISSING_FIELDS') : refuse(500, 'FAILED');
    const money = (amount: number) => services.money(amount, language);
    const sold = result.lines.filter((line) => line.available);
    const subtotal = sold.reduce((sum, line) => sum + line.listPrice, 0);
    const saving = Math.max(0, subtotal - sold.reduce((sum, line) => sum + line.price, 0));
    const answer: Quote = {
      lines: result.lines.map((line) => ({
        itemSlug: line.itemSlug, itemName: line.itemName, minutes: line.minutes, listPrice: money(line.listPrice), price: money(line.price), available: line.available,
      })),
      minutes: result.minutes, subtotal: money(subtotal), calloutFee: money(result.calloutFee), total: money(result.total),
      member: { status: result.member, saving: money(result.member === 'applied' ? saving : 0) },
      giftCard: { status: result.giftCard.status, value: money(result.giftCard.value) },
      deposit: money(result.deposit), balance: money(result.balance), depositPercent: result.depositPercent,
      homeVisit: result.homeVisit, freeCancellationUntil: result.freeCancellationDeadline,
    };
    return json(answer);
  });
}

// The payment to make: simulated while the site is not live, else the app's sheet when the request asked for it, else the
// provider's page.
export function paymentOf(live: boolean, started: PaymentStarted): Payment {
  if (!live) return { kind: 'simulated', id: started.id };
  if (started.kind === 'sheet') return { kind: 'sheet', clientSecret: started.clientSecret, customer: started.customer, ephemeralKey: started.ephemeralKey };
  return { kind: 'checkout', url: started.url };
}

// POST /bookings: the booking and the payment of its deposit.
export async function postBooking(request: Request, services: ReservationsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  if (!body || !Array.isArray(body.lines)) return refuse(400, 'MISSING_FIELDS');
  const sheet = sheetChoice(body);
  if (sheet === undefined) return refuse(400, 'MISSING_FIELDS');
  const home = body.homeVisit !== undefined && body.homeVisit !== null;
  return guarded('Booking', refuse, async () => {
    const result = await services.book({
      language, items: body.lines, date: body.date, time: body.time, name: body.name, phone: body.phone, email: body.email,
      message: body.message ?? '', honeypot: body.honeypot ?? '', isHomeVisit: home, ...(home ? { homeVisitAddress: body.homeVisit } : {}),
      memberCode: text(body.memberCode), giftCardCode: text(body.giftCardCode),
    }, sheet, request, text(body.verificationToken) || null);
    if (!result.ok) {
      if (result.code === 'TOO_MANY_REQUESTS') {
        const seconds = Math.max(1, result.retryAfter ?? 60);
        return refuse(429, 'TOO_MANY_REQUESTS', { minutes: Math.ceil(seconds / 60) }, { 'Retry-After': String(seconds) });
      }
      const status = (OPERATIONS['booking-create'].errors as Record<string, number>)[result.code];
      return status ? refuse(status, result.code as ErrorCode) : refuse(500, 'FAILED');
    }
    const payment = result.payment ? paymentOf(services.live, result.payment) : null;
    const answer: BookingCreated = { id: result.id, token: result.token, status: result.status === 'confirmed' ? 'confirmed' : 'pending', payment };
    return json(answer, 201);
  });
}

// The booking named by the path's id and the query's or body's token; a refusal when there is none.
async function reached(request: Request, services: ReservationsServices, template: string, token: unknown, refuse: Refuse<ErrorCode>):
  Promise<{ ok: true; stored: StoredBooking } | { ok: false; refusal: Response }> {
  const id = pathParameters(request, template)?.id ?? '';
  if (typeof token !== 'string' || !token) return { ok: false, refusal: await refuse(400, 'MISSING_TOKEN') };
  if (!SECRET.test(id) || !SECRET.test(token)) return { ok: false, refusal: await refuse(404, 'NOT_FOUND') };
  const stored = await services.find(id, token);
  return stored ? { ok: true, stored } : { ok: false, refusal: await refuse(404, 'NOT_FOUND') };
}

// GET /bookings/{id}?token=
export async function getBooking(request: Request, services: ReservationsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Booking lookup', refuse, async () => {
    const found = await reached(request, services, '/bookings/{id}', query(request, 'token'), refuse);
    return found.ok ? json(bookingView(found.stored, services, language)) : found.refusal;
  });
}

// POST /bookings/{id}/cancel {token}
export async function postCancel(request: Request, services: ReservationsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Booking cancellation', refuse, async () => {
    const found = await reached(request, services, '/bookings/{id}/cancel', body?.token, refuse);
    if (!found.ok) return found.refusal;
    const stored = found.stored;
    if (stored.status === 'awaiting_payment' || stored.status === 'expired') return refuse(400, 'NOT_CONFIRMED');
    const result = await services.cancel(stored.token);
    if (!result.ok) {
      const status = (OPERATIONS['booking-cancel'].errors as Record<string, number>)[result.code];
      return status ? refuse(status, result.code as ErrorCode) : refuse(500, 'FAILED');
    }
    const refund = refundOf(result.refund);
    const answer: BookingCancelled = {
      id: stored.id, status: 'cancelled', refund: { status: refund, amount: services.money(refund === 'refunded' ? stored.deposit : 0, language) },
      giftCardConsumed: result.cardConsumed,
    };
    return json(answer);
  });
}

// Text for iCalendar: backslashes, semicolons, commas and line ends escaped (RFC 5545, 3.3.11).
const icsText = (value: string) => value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsInstant = (instant: Date) => iso(instant).replace(/[-:]/g, '').replace(/\.\d{3}/, '');

// Lines of at most 75 bytes, continued on the next line after a space (RFC 5545, 3.1), never inside a character.
function folded(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  for (const character of line) {
    const limit = parts.length === 0 ? 75 : 74;
    if (encoder.encode(current + character).length > limit) {
      parts.push(current);
      current = '';
    }
    current += character;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

function calendarFile(stored: StoredBooking, services: ReservationsServices, language: string): string {
  const names = stored.items.map((item) => services.itemName(item.itemSlug, language, item.itemName));
  const place = stored.homeVisit
    ? [stored.homeVisit.address.street, `${stored.homeVisit.address.postalCode} ${stored.homeVisit.address.city}`.trim()].filter(Boolean).join(', ')
    : [services.shop.name, services.shop.address].filter(Boolean).join(', ');
  // No secret goes into the file: calendars are shared and synced.
  const description = stored.items.map((item, index) => `${names[index]} (${item.minutes} min)`).join('\n');
  const status = statusOf(stored);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//clodhub//webshop//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
    `UID:${stored.id}@${services.shop.host}`, `DTSTAMP:${icsInstant(stored.createdAt)}`, `DTSTART:${icsInstant(stored.startsAt)}`, `DTEND:${icsInstant(stored.endsAt)}`,
    `SUMMARY:${icsText(`${names.join(', ')} - ${services.shop.name}`)}`, `LOCATION:${icsText(place)}`, `DESCRIPTION:${icsText(description)}`,
    `STATUS:${status === 'cancelled' || status === 'expired' ? 'CANCELLED' : status === 'pending' ? 'TENTATIVE' : 'CONFIRMED'}`,
    `SEQUENCE:${status === 'cancelled' || status === 'expired' ? 1 : 0}`, 'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(folded).join('\r\n')}\r\n`;
}

// GET /bookings/{id}/calendar.ics?token=
export async function getCalendarFile(request: Request, services: ReservationsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Booking calendar file', refuse, async () => {
    const found = await reached(request, services, '/bookings/{id}/calendar.ics', query(request, 'token'), refuse);
    if (!found.ok) return found.refusal;
    return new Response(calendarFile(found.stored, services, language), {
      status: 200,
      headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="booking.ics"', 'Cache-Control': 'no-store' },
    });
  });
}
