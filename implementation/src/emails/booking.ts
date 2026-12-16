// The booking emails: the confirmation to the customer and the business's copy with the owner's cancellation link, the
// cancellation, the payment that came too late or lost its time, and the alert for a refund that failed. Text is in
// messages/<language>/booking.json (BookingEmail); every value that came from a person is escaped.
import { createTranslator } from 'next-intl';
import { messagesFor } from '../i18n/request.ts';
import { shop } from '../content/index.ts';
import { businessAddress, escapeHtml, sendMail } from '../features/mail.ts';
import { price } from '../features/money.ts';
import { defaultLocale, languageFor, locales, pathPrefix } from '../features/language.ts';
import { settings } from '../config.ts';
import { button, frame, paragraph, plainTable, table } from './frame.ts';

type Item = { itemName: string; minutes: number; price: number };
type Address = { street: string; city: string; postalCode: string; notes: string };
type Booking = {
  _id: string; items: Item[]; date: string; time: string; timeZone: string; startsAt: Date; minutes: number;
  clientName: string; clientPhone: string; clientEmail: string; message: string; total: number; calloutFee: number;
  homeVisit: { address: Address; distanceKm: number; travelMinutes: number } | null;
  memberCode: string | null; memberName: string | null; giftCardCode: string | null; giftCardValue: number; paymentReference?: string;
};
export type BookingEvent =
  | { type: 'confirmed'; reservation: Booking; language: string; deposit: number; balance: number; cancelUrl: string; ownerCancelUrl: string; freeCancellationDeadline: Date }
  | { type: 'cancelled'; reservation: Booking; language: string; by: 'customer' | 'owner'; refund: 'none' | 'pending' | 'refunded' | 'not_eligible' | 'failed'; cardConsumed: boolean; deposit: number }
  | { type: 'payment-cancelled'; reservation: Booking; language: string; reason: 'too_late' | 'slot_lost'; refund: 'refunded' | 'pending' | 'failed'; deposit: number }
  | { type: 'refund-failed'; reservation: Booking; language: string; reason: 'too_late' | 'slot_lost' | 'business_cancel' | 'customer_cancel'; deposit: number; error?: string };

type Translate = (key: string, values?: Record<string, string | number>) => string;

async function translator(language: string): Promise<Translate> {
  const messages = await messagesFor(language);
  const t = createTranslator({ locale: language, messages, namespace: 'BookingEmail' }) as unknown as Translate;
  return (key, values) => t(key, values);
}

// The words reservations puts into calendar events (in the owner's language) and the payment page's deposit line.
export async function reservationTexts(): Promise<{ labels: Record<string, string>; depositLabel: Record<string, string> }> {
  const owner = (await messagesFor(defaultLocale)) as Record<string, Record<string, unknown>>;
  const labels = Object.fromEntries(Object.entries(owner.CalendarEvent ?? {}).filter(([, value]) => typeof value === 'string')) as Record<string, string>;
  const depositLabel: Record<string, string> = {};
  for (const language of locales) {
    const text = ((await messagesFor(language)) as Record<string, Record<string, unknown>>).Reserve?.depositItem;
    if (typeof text === 'string') depositLabel[language] = text;
  }
  return { labels: { ...labels, language: defaultLocale }, depositLabel };
}

const when = (booking: Booking, language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'full', timeStyle: 'short', timeZone: booking.timeZone }).format(new Date(booking.startsAt));
const moment = (instant: Date, language: string, timeZone: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'long', timeStyle: 'short', timeZone }).format(new Date(instant));
const address = (value: Address) => escapeHtml([value.street, `${value.postalCode} ${value.city}`.trim()].filter(Boolean).join(', '));
const bookPage = (language: string) => `${new URL(settings.siteAddress).origin}${pathPrefix(language)}/reserve`;

function itemsList(booking: Booking, t: Translate, language: string): string {
  return booking.items
    .map((item) => `${escapeHtml(item.itemName)} (${escapeHtml(t('minutes', { count: item.minutes }))}, ${escapeHtml(price(item.price, language))})`)
    .join('<br>');
}

function details(booking: Booking, t: Translate, language: string): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    [t('when'), escapeHtml(when(booking, language))],
    [t('services'), itemsList(booking, t, language)],
    [t('length'), escapeHtml(t('minutes', { count: booking.minutes }))],
  ];
  if (booking.homeVisit) {
    rows.push([t('homeVisit'), address(booking.homeVisit.address)]);
    if (booking.homeVisit.address.notes) rows.push([t('directions'), escapeHtml(booking.homeVisit.address.notes)]);
    rows.push([t('calloutFee'), escapeHtml(price(booking.calloutFee, language))]);
  }
  return rows;
}

function money(booking: Booking, deposit: number, balance: number, t: Translate, language: string): Array<[string, string]> {
  const rows: Array<[string, string]> = [[t('total'), escapeHtml(price(booking.total, language))]];
  if (booking.giftCardValue > 0) rows.push([t('giftCard'), escapeHtml(price(booking.giftCardValue, language))]);
  if (deposit > 0) rows.push([t('depositPaid'), escapeHtml(price(deposit, language))]);
  if (balance > 0) rows.push([t('balanceDue'), escapeHtml(price(balance, language))]);
  return rows;
}

function client(booking: Booking, t: Translate): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    [t('clientName'), escapeHtml(booking.clientName)],
    [t('phone'), escapeHtml(booking.clientPhone)],
    [t('email'), escapeHtml(booking.clientEmail)],
  ];
  if (booking.message) rows.push([t('message'), escapeHtml(booking.message)]);
  if (booking.memberCode) rows.push([t('memberCode'), escapeHtml(booking.memberName ? `${booking.memberCode} (${booking.memberName})` : booking.memberCode)]);
  if (booking.giftCardCode) rows.push([t('giftCardCode'), escapeHtml(booking.giftCardCode)]);
  return rows;
}

const subjectItem = (booking: Booking, t: Translate) =>
  booking.items.length > 1 ? t('itemAndMore', { item: booking.items[0].itemName, count: booking.items.length - 1 }) : booking.items[0]?.itemName ?? '';

async function confirmed(event: Extract<BookingEvent, { type: 'confirmed' }>) {
  const booking = event.reservation;
  const language = languageFor(event.language);
  const t = await translator(language);
  const customer = frame({
    heading: t('confirmedHeading'),
    body: [
      paragraph(escapeHtml(t('hello', { name: booking.clientName }))),
      paragraph(escapeHtml(t(booking.homeVisit ? 'confirmedHomeIntro' : 'confirmedIntro'))),
      table([...details(booking, t, language), ...money(booking, event.deposit, event.balance, t, language)]),
      paragraph(escapeHtml(t(event.deposit > 0 ? 'freeCancellation' : 'freeCancellationNoDeposit', { deadline: moment(event.freeCancellationDeadline, language, booking.timeZone) }))),
      button(t('cancelButton'), event.cancelUrl),
      shop.email ? paragraph(escapeHtml(t('changes', { email: shop.email }))) : '',
    ].join(''),
  });
  const owner = defaultLocale;
  const o = await translator(owner);
  const business = frame({
    heading: o(booking.homeVisit ? 'newHomeVisit' : 'newBooking'),
    body: [
      plainTable([...details(booking, o, owner), ...client(booking, o), ...money(booking, event.deposit, event.balance, o, owner)]),
      button(o('ownerCancelButton'), event.ownerCancelUrl),
    ].join(''),
  });
  const office = businessAddress();
  await Promise.all([
    sendMail({ to: booking.clientEmail, replyTo: office ?? undefined, subject: t('confirmedSubject', { shop: shop.name }), html: customer }),
    office ? sendMail({ to: office, replyTo: booking.clientEmail, subject: o('newBookingSubject', { item: subjectItem(booking, o), when: when(booking, owner) }), html: business }) : null,
  ]);
}

async function cancelled(event: Extract<BookingEvent, { type: 'cancelled' }>) {
  const booking = event.reservation;
  const language = languageFor(event.language);
  const t = await translator(language);
  const amount = price(event.deposit, language);
  const refundLine = {
    none: '',
    refunded: t(event.by === 'owner' ? 'refundedOwner' : 'refunded', { amount }),
    not_eligible: t('notRefunded', { amount }),
    failed: t('refundPending'),
    pending: t('refundPending'),
  }[event.refund];
  const customer = frame({
    heading: t(event.by === 'owner' ? 'cancelledByOwnerHeading' : 'cancelledHeading'),
    body: [
      paragraph(escapeHtml(t('hello', { name: booking.clientName }))),
      paragraph(escapeHtml([t(event.by === 'owner' ? 'cancelledByOwnerIntro' : 'cancelledIntro'), refundLine].filter(Boolean).join(' '))),
      event.cardConsumed && booking.giftCardCode ? paragraph(escapeHtml(t('cardUsed', { code: booking.giftCardCode }))) : '',
      table(details(booking, t, language)),
      button(t('bookAgain'), bookPage(language)),
    ].join(''),
  });
  const owner = defaultLocale;
  const o = await translator(owner);
  const outcome = event.refund === 'none' ? o('depositNone') : o(`deposit_${event.refund === 'pending' ? 'failed' : event.refund}`, { amount: price(event.deposit, owner) });
  const rows: Array<[string, string]> = [
    [o('cancelledBy'), escapeHtml(o(event.by === 'owner' ? 'byShop' : 'byCustomer'))],
    [o('deposit'), escapeHtml(outcome)],
  ];
  if (booking.giftCardCode) rows.push([o('giftCardCode'), escapeHtml(o(event.cardConsumed ? 'cardConsumed' : 'cardReleased', { code: booking.giftCardCode }))]);
  const business = frame({
    heading: o('cancelledBusinessHeading'),
    body: plainTable([...rows, ...details(booking, o, owner), ...client(booking, o)]),
  });
  const office = businessAddress();
  await Promise.all([
    sendMail({ to: booking.clientEmail, replyTo: office ?? undefined, subject: t(event.by === 'owner' ? 'cancelledByOwnerSubject' : 'cancelledSubject', { shop: shop.name }), html: customer }),
    office ? sendMail({ to: office, replyTo: booking.clientEmail, subject: o('cancelledBusinessSubject', { item: subjectItem(booking, o), name: booking.clientName }), html: business }) : null,
  ]);
}

async function paymentCancelled(event: Extract<BookingEvent, { type: 'payment-cancelled' }>) {
  const booking = event.reservation;
  const language = languageFor(event.language);
  const t = await translator(language);
  const customer = frame({
    heading: t('paymentCancelledHeading'),
    body: [
      paragraph(escapeHtml(t('hello', { name: booking.clientName }))),
      paragraph(escapeHtml([t(event.reason === 'slot_lost' ? 'slotLost' : 'tooLate'), t(event.refund === 'refunded' ? 'refundedOwner' : 'refundPending', { amount: price(event.deposit, language) })].join(' '))),
      table(details(booking, t, language)),
      button(t('bookAnother'), bookPage(language)),
    ].join(''),
  });
  const office = businessAddress();
  const sends = [sendMail({ to: booking.clientEmail, replyTo: office ?? undefined, subject: t('paymentCancelledSubject', { shop: shop.name }), html: customer })];
  // A failed refund reaches the owner as its own alert (refund-failed).
  if (office && event.refund === 'refunded') {
    const owner = defaultLocale;
    const o = await translator(owner);
    const business = frame({
      heading: o('paymentRefundedHeading'),
      body: [paragraph(escapeHtml(o(event.reason === 'slot_lost' ? 'ownerSlotLost' : 'ownerTooLate', { amount: price(event.deposit, owner) }))), plainTable([...details(booking, o, owner), ...client(booking, o)])].join(''),
    });
    sends.push(sendMail({ to: office, subject: o('paymentRefundedSubject', { item: subjectItem(booking, o), name: booking.clientName }), html: business }));
  }
  await Promise.all(sends);
}

async function refundFailed(event: Extract<BookingEvent, { type: 'refund-failed' }>) {
  const office = businessAddress();
  if (!office) {
    console.error(`A deposit refund failed and EMAIL_BUSINESS is not set, so nobody was told: booking ${event.reservation._id}`);
    return;
  }
  const booking = event.reservation;
  const owner = defaultLocale;
  const o = await translator(owner);
  const rows: Array<[string, string]> = [
    [o('reference'), escapeHtml(booking._id)],
    [o('paymentReference'), escapeHtml(booking.paymentReference ?? '-')],
    [o('deposit'), escapeHtml(price(event.deposit, owner))],
    [o('reason'), escapeHtml(o(`reason_${event.reason}`))],
  ];
  if (event.error) rows.push([o('error'), escapeHtml(event.error)]);
  const business = frame({
    heading: o('refundFailedHeading'),
    body: [paragraph(escapeHtml(o('refundFailedIntro'))), plainTable([...rows, ...details(booking, o, owner), ...client(booking, o)])].join(''),
  });
  await sendMail({ to: office, subject: o('refundFailedSubject', { name: booking.clientName }), html: business });
}

// The reservations component's notify: renders and sends the emails for one event, and never throws.
export async function notifyBooking(event: BookingEvent): Promise<void> {
  try {
    if (event.type === 'confirmed') await confirmed(event);
    else if (event.type === 'cancelled') await cancelled(event);
    else if (event.type === 'payment-cancelled') await paymentCancelled(event);
    else if (event.type === 'refund-failed') await refundFailed(event);
  } catch (error) {
    console.error(`Booking email for ${event.type} failed:`, error);
  }
}
