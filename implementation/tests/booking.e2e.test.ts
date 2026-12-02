// The booking feature end to end, over HTTP, against a running copy of the shop. The tests that pay with the simulated payments
// or read the simulated email are skipped on a live shop. Run it with the server's own environment plus SHOP_URL:
//   SHOP_URL=http://localhost:3101 ADMIN_PIN=... STAFF_PIN=... CALENDAR_FEED_TOKEN=... [EMAIL_BUSINESS=...] node --test tests/booking.e2e.test.ts
// The services come from the shop's catalogue: the first with a 60-minute option (offered at home when any is), and another
// with one that is not offered at home. The shop's languages, price, deposit and currency and the features it offers are read
// from what it serves (tests/e2e-shop.ts); a part whose feature is off is skipped. The
// customers book in English, which must be one of the shop's languages, and in another of its languages when it has one;
// the shop's own copies are in its main language, and their subjects are checked when that is English. The cancellation
// links are followed from the emails, read from the owner's outbox (/api/admin/outbox). With EMAIL_BUSINESS the shop's
// own copies must go there, without it none may be sent. A booking with nothing to pay is sent, as the booking page sends it,
// with its customer's address confirmed by the code emailed to it. Each request names another client in X-Forwarded-For, which
// a shop on this machine reads, so the bookings stay under its limit per client. Without SHOP_URL and ADMIN_PIN every test is
// skipped; without STAFF_PIN, CALENDAR_FEED_TOKEN or EMAIL_BUSINESS, the checks that need them are.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { business, emptyContact, heading, languages, money, pageLanguage, prefix, priceRows, service, serviceWith, services } from './e2e-shop.ts';

const base = (process.env.SHOP_URL ?? '').replace(/\/$/, '');
const adminPin = process.env.ADMIN_PIN ?? '';
const staffPin = process.env.STAFF_PIN ?? '';
const feedToken = process.env.CALENDAR_FEED_TOKEN ?? '';
const office = process.env.EMAIL_BUSINESS?.trim() || null;
const site = base && adminPin ? await languages(base, '/reserve') : null;
const skip = !base ? 'SHOP_URL is not set' : !adminPin ? 'ADMIN_PIN is not set'
  : !site?.offered.includes('en') ? `English is not one of the shop's languages (${site?.offered.join(', ')}): these tests read its English texts` : false;
const shopInfo = base ? ((await (await fetch(`${base}/api/v1/shop`)).json()) as Record<string, any>) : null;
const live = shopInfo?.live === true;
const noDeposit = (shopInfo?.booking?.depositPercent ?? 0) === 0;
// A test that pays with the simulated payments or reads the simulated email.
const simulated = skip || (live ? 'the shop is live: this test pays or reads email as only a simulated shop lets it' : false);
const main = site?.main ?? 'en';
const en = prefix('en', main);
const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const atHome = base ? (await services(base)).some((item) => item.atHome) : false;
const first = base ? await serviceWith(base, 60, (item) => item.atHome || !atHome) : null;
const ITEM = first?.slug ?? '';
// A service with a 60-minute option that is not offered at home, and the first's shortest option below 60 minutes.
const OTHER = base ? (await serviceWith(base, 60, (item) => item.slug !== ITEM && !item.atHome, 'besides the first, not offered at home')).slug : '';
const SHORT = first?.minutes.filter((minutes) => minutes < 60).sort((a, b) => a - b)[0] ?? null;

type Json = Record<string, unknown>;
type Slot = { start: string; end: string };
type Email = { to: string[]; subject: string; html: string; text: string | null };

let adminCookie = '';
let clients = 0;

type Answer = { status: number; body: Json; text: string; headers: Headers };

// A request from a new client unless `from` names one. A booking request (POST /api/reserve) with nothing to pay carries its
// customer's confirmed address, as the booking page sends it, unless `unconfirmed`.
async function call(path: string, init: { method?: string; body?: unknown; cookie?: string; from?: string; unconfirmed?: boolean } = {}): Promise<Answer> {
  const cookie = init.cookie ?? (path === '/api/reserve' && !init.unconfirmed ? await confirmationFor(init.body) : undefined);
  const response = await fetch(`${base}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: {
      'x-forwarded-for': init.from ?? `192.0.2.${(++clients % 250) + 1}`,
      ...(init.body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    redirect: 'manual',
  });
  const text = await response.text();
  let body: Json = {};
  try {
    body = JSON.parse(text) as Json;
  } catch {
    // Pages and the calendar feed answer with text.
  }
  return { status: response.status, body, text, headers: response.headers };
}

async function signInAs(role: 'admin' | 'staff', pin: string): Promise<string> {
  const response = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, pin }) });
  assert.equal(response.status, 200, `${role} sign-in with ${role === 'admin' ? 'ADMIN_PIN' : 'STAFF_PIN'}`);
  return response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
}

async function signIn(): Promise<void> {
  adminCookie ||= await signInAs('admin', adminPin);
}

async function outbox(): Promise<Email[]> {
  await signIn();
  const answer = await call('/api/admin/outbox', { cookie: adminCookie });
  assert.equal(answer.status, 200, 'the outbox answers while the site is not live');
  return answer.body.messages as Email[];
}

// The newest email to `address` whose subject passes `subject`; waits a little for emails sent after a response.
async function emailTo(address: string, subject: (text: string) => boolean = () => true, html = ''): Promise<Email> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const found = (await outbox()).find((message) => message.to.includes(address) && subject(message.subject) && message.html.includes(html));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no email to ${address}${html ? ` mentioning ${html}` : ''}`);
}

const hasCancelLink = (email: Email) => email.html.includes('/reservations/cancel?token=');

// An address the shop's email check accepts: no blank or empty part on either side of the @.
const ADDRESS = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

// A card the admin gives (gift cards on), for the bookings it pays; null when the shop gives none.
async function givenCard(gift: Json): Promise<string | null> {
  if ((await call('/api/gift-cards/validate?code=AAAA-AAAA-AAAA')).status === 404) return null;
  await signIn();
  const issued = await call('/api/gift-cards/admin-create', {
    cookie: adminCookie, body: { recipientName: 'Fran Example', recipientEmail: `given-${run}@example.com`, senderName: 'Example Shop', senderEmail: 'hello@example.com', language: 'en', ...gift },
  });
  if (issued.status === 404) return null;
  assert.equal(issued.status, 200, JSON.stringify(issued.body));
  return String(issued.body.code);
}

// The cookie that confirms an address, from the code a booking's confirmation email carries at the end of its subject; one
// confirmation for each address.
const confirmations = new Map<string, Promise<string>>();
function confirmedCookie(email: string): Promise<string> {
  const kept = confirmations.get(email);
  if (kept) return kept;
  const made = (async () => {
    const sent = await call('/api/email-verify/send', { body: { email, language: 'en', purpose: 'booking' } });
    assert.equal(sent.status, 200, sent.text);
    const message = await emailTo(email, (subject) => /[A-HJ-NP-Z2-9]{6}$/.test(subject));
    assert.ok(!message.html.includes('?verify='), 'a booking\'s code comes without the gift card page\'s link');
    const confirmed = await call('/api/email-verify/confirm', { body: { email, code: message.subject.slice(-6) } });
    assert.equal(confirmed.status, 200, confirmed.text);
    return confirmed.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
  })();
  confirmations.set(email, made);
  return made;
}

// For a booking request with nothing to pay, the confirmation of its address (the booking page confirms it first); none for a
// request the summary prices with a deposit, or one the shop refuses before it looks at the address.
async function confirmationFor(body: unknown): Promise<string | undefined> {
  if (typeof body !== 'object' || body === null) return undefined;
  const fields = body as Json;
  if (typeof fields.email !== 'string' || !ADDRESS.test(fields.email.trim()) || fields.honeypot) return undefined;
  const home = fields.homeVisitAddress as Json | undefined;
  const quote = await call('/api/reserve/quote', { body: home ? { ...fields, point: { lat: home.lat, lng: home.lng } } : fields });
  const priced = quote.status === 200 && (quote.body.lines as Json[]).every((line) => line.available);
  return priced && Number(quote.body.deposit) === 0 ? confirmedCookie(fields.email) : undefined;
}

// The shop's own copy that mentions `mention` and passes `check`, newest first: sent to EMAIL_BUSINESS, its subject starting
// with `subject` when the shop's main language is English; without EMAIL_BUSINESS none is sent (null).
async function businessCopy(subject: string, mention: string, check: (email: Email) => boolean = () => true): Promise<Email | null> {
  const copies = async () => (await outbox()).filter((message) => !message.to.includes(mention) && message.html.includes(mention));
  if (!office) {
    assert.deepEqual((await copies()).map((message) => message.subject), [], 'no copy for the shop without EMAIL_BUSINESS');
    return null;
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const found = (await copies()).find((message) => check(message) && (main !== 'en' || message.subject.startsWith(subject)));
    if (found) {
      assert.deepEqual(found.to, [office]);
      return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no "${subject}" copy to ${office} mentioning ${mention}`);
}

// The path and query of the cancellation link in an email (the links name the site's own address).
function cancelLink(email: Email): string {
  const found = /href="([^"]*\/reservations\/cancel\?token=[^"]+)"/.exec(email.html);
  assert.ok(found, `a cancellation link in "${email.subject}"`);
  const url = new URL(found[1].replace(/&amp;/g, '&'));
  return `${url.pathname}${url.search}`;
}

const tokenOf = (link: string) => new URL(link, 'http://shop').searchParams.get('token') ?? '';
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

// The first day from `offset` days ahead with a free start for this length, its starts, and the first of them.
async function freeSlot(offset: number, minutes = 60, travel = false): Promise<{ date: string; slot: Slot; slots: Slot[] }> {
  for (let next = offset; next < offset + 21; next++) {
    const date = day(next);
    const { status, body } = await call(`/api/availability?date=${date}&minutes=${minutes}${travel ? '&travel=1' : ''}`);
    const slots = (body.slots as Slot[] | undefined) ?? [];
    if (status === 200 && slots.length > 0) return { date, slot: slots[0], slots };
  }
  throw new Error(`no free time from ${day(offset)}`);
}

function request(fields: Json): Json {
  return { items: [{ itemSlug: ITEM, minutes: 60 }], name: 'Sam Example', phone: '+34 600 000 001', message: 'First visit', language: 'en', ...fields };
}

// What the first service costs for 60 minutes and the deposit asked for it, from the shop's booking summary: the deposit is a
// whole percent of the price (the shop's deposit answer), 0 when it asks none.
let terms: Promise<{ price: number; deposit: number; percent: number }> | null = null;
function bookingTerms(): Promise<{ price: number; deposit: number; percent: number }> {
  terms ??= (async () => {
    const quote = await call('/api/reserve/quote', { body: request({}) });
    assert.equal(quote.status, 200, JSON.stringify(quote.body));
    const price = Number(quote.body.total);
    const deposit = Number(quote.body.deposit);
    assert.ok(price > 0, `${ITEM} has a price`);
    const percent = Array.from({ length: 101 }, (_, value) => value).find((value) => Math.round((price * value) / 100) === deposit);
    assert.ok(percent !== undefined, `the deposit ${deposit} is a whole percent of the price ${price}`);
    return { price, deposit, percent };
  })();
  return terms;
}

async function pay(url: string): Promise<{ id: string; redirect: string }> {
  const id = new URL(url).searchParams.get('id') ?? '';
  assert.match(id, /^[A-Za-z0-9_-]+$/, url);
  const paid = await call('/api/payments/simulate', { body: { id, action: 'pay' } });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  return { id, redirect: String(paid.body.redirect) };
}

// A booking with its deposit paid, or confirmed at once when the shop asks none, and its confirmation emails: the
// customer's and the business's copy.
async function bookAndPay(offset: number, email: string, fields: Json = {}): Promise<{ date: string; slot: Slot; customer: Email; owner: Email | null }> {
  const { date, slot } = await freeSlot(offset);
  const reserved = await call('/api/reserve', { body: request({ date, time: slot.start, email, ...fields }) });
  assert.equal(reserved.status, 200, JSON.stringify(reserved.body));
  if (reserved.body.url) await pay(String(reserved.body.url));
  else assert.deepEqual(reserved.body, { confirmed: true }, 'with nothing to pay the booking is confirmed at once');
  const customer = await emailTo(email, (subject) => subject.startsWith('Your booking is confirmed'));
  const owner = await businessCopy('New booking', email, hasCancelLink);
  return { date, slot, customer, owner };
}

test("the booking pages answer in each of the shop's languages, and not in another", { skip }, async () => {
  const { offered, missing } = site!;
  for (const language of offered) {
    const page = await call(`${prefix(language, main)}/reserve`);
    assert.equal(page.status, 200, `${prefix(language, main)}/reserve`);
    assert.equal(pageLanguage(page.text), language, `${prefix(language, main)}/reserve is in ${language}`);
    assert.ok(heading(page.text), `${prefix(language, main)}/reserve has a heading`);
    for (const path of ['/reserve/cancelled', '/reservations/cancel']) assert.equal((await call(`${prefix(language, main)}${path}`)).status, 200, `${prefix(language, main)}${path}`);
  }
  for (const language of missing) assert.equal((await call(`/${language}/reserve`)).status, 404, `/${language}/reserve: the shop does not offer ${language}`);
  const chosen = await service(base, ITEM, 'en');
  assert.ok((await call(`${en}/reserve?item=${ITEM}&minutes=60`)).text.includes(chosen.name), `the booking page offers ${chosen.name}`);
  for (const path of ['/reserve/success?booked=1', '/reserve/cancelled', '/reservations/cancel?token=none', '/admin/schedule']) {
    assert.equal((await call(`${en}${path}`)).status, 200, `${en}${path}`);
  }
});

test('the schedule in force and the free times of a day', { skip }, async () => {
  const info = await call('/api/availability?info=schedule');
  assert.equal(info.status, 200);
  assert.equal(typeof info.body.id, 'string');
  assert.ok(Array.isArray(info.body.closedDays));
  const { date, slots } = await freeSlot(10);
  assert.match(slots[0].start, /^\d{2}:\d{2}$/);
  let sunday = 10;
  while (weekday(day(sunday)) !== 0) sunday++;
  if ((info.body.closedDays as number[]).includes(0)) assert.deepEqual((await call(`/api/availability?date=${day(sunday)}&minutes=60`)).body.slots, []);
  assert.equal((await call(`/api/availability?date=${date}&minutes=5`)).body.code, 'INVALID_DURATION');
  assert.equal((await call('/api/availability?date=tomorrow&minutes=60')).body.code, 'INVALID_DATE');
  const past = await call(`/api/availability?date=${day(-1)}&minutes=60`);
  assert.deepEqual([past.status, past.body.code], [400, 'TOO_SOON']);
});

test('a booking: summary, the deposit paid (or, with none asked, confirmed at once), confirmation emails, and its time is taken', { skip: simulated }, async () => {
  const email = `deposit-${run}@example.com`;
  const { date, slot } = await freeSlot(12);
  const { price, deposit } = await bookingTerms();
  const quote = await call('/api/reserve/quote', { body: request({ date, time: slot.start }) });
  assert.equal(quote.status, 200);
  assert.deepEqual([quote.body.total, quote.body.deposit, quote.body.balance], [price, deposit, price - deposit]);
  assert.equal((quote.body.lines as Array<{ price: number }>)[0].price, price);
  assert.equal(typeof quote.body.freeCancellationDeadline, 'string');
  const reserved = await call('/api/reserve', { body: request({ date, time: slot.start, email }) });
  assert.equal(reserved.status, 200, JSON.stringify(reserved.body));
  let paymentPage = '';
  if (deposit === 0) {
    assert.deepEqual(reserved.body, { confirmed: true }, 'with no deposit the booking is confirmed at once, without a payment');
  } else {
    const checkoutPage = new URL(String(reserved.body.url));
    assert.equal(checkoutPage.pathname, '/simulated-checkout');
    const id = checkoutPage.searchParams.get('id') ?? '';
    assert.deepEqual((await call(`/api/reservations/status?checkout=${id}`)).body, { status: 'awaiting_payment' });
    paymentPage = (await call(`${checkoutPage.pathname}${checkoutPage.search}`)).text;
    assert.ok(paymentPage.includes('Booking deposit:'), 'the payment page names the deposit');
    const { redirect } = await pay(String(reserved.body.url));
    assert.ok(new URL(redirect).pathname === `${en}/reserve/success` && new URL(redirect).searchParams.get('checkout') === id, redirect);
    assert.deepEqual((await call(`/api/reservations/status?checkout=${id}`)).body, { status: 'confirmed' });
  }
  const customer = await emailTo(email, (subject) => subject.startsWith('Your booking is confirmed'));
  assert.deepEqual(emptyContact(customer.html), [], 'the confirmation leaves out the contact details the shop does not have');
  const booked = await service(base, ITEM, 'en');
  assert.ok(customer.html.includes(booked.name));
  if (deposit > 0) assert.ok(customer.html.includes('free of charge'), 'the customer is told until when the deposit is refunded');
  const link = cancelLink(customer);
  assert.ok(link.startsWith(`${en}/reservations/cancel?token=`), link);
  // The booking's record gives its currency: its amounts are shown in it, and the service's page shows the price charged.
  const record = await call(`/api/reservations/cancel?token=${tokenOf(link)}`);
  assert.equal(record.body.deposit, deposit > 0 ? deposit : null);
  const currency = String(record.body.currency);
  assert.ok(customer.html.includes(money(price, currency, 'en')), `the email gives the price, ${money(price, currency, 'en')}`);
  if (deposit > 0) {
    assert.ok(customer.html.includes(money(deposit, currency, 'en')), `the email gives the deposit paid, ${money(deposit, currency, 'en')}`);
    assert.ok(paymentPage.includes(money(deposit, currency, main)), `the payment page asks for the deposit, ${money(deposit, currency, main)}`);
  }
  const shown = priceRows((await call(booked.path)).text).find((row) => row.minutes === 60);
  assert.equal(shown?.price, money(price, currency, 'en'), "the service's page shows the price the booking charges");
  const owner = await businessCopy('New booking', email, hasCancelLink);
  if (owner) assert.notEqual(tokenOf(cancelLink(owner)), tokenOf(link), "the owner's link is its own");
  const after = await call(`/api/availability?date=${date}&minutes=60`);
  assert.ok(!(after.body.slots as Slot[]).some((free) => free.start === slot.start), 'the booked time is no longer free');
  const again = await call('/api/reserve', { body: request({ date, time: slot.start, email: `again-${run}@example.com` }) });
  assert.deepEqual([again.status, again.body.code], [409, 'SLOT_TAKEN']);
  assert.equal((await call('/api/reservations/status?checkout=cs_unknown')).status, 404);
  assert.equal((await call('/api/reservations/status?checkout=../etc')).status, 404);
});

test("the customer's link from the email previews and cancels in time, with the deposit refunded when one was paid, once", { skip: simulated }, async () => {
  const email = `customer-${run}@example.com`;
  const { deposit } = await bookingTerms();
  const { date, slot, customer } = await bookAndPay(14, email);
  const link = cancelLink(customer);
  const page = await call(link);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('Cancel a booking'));
  const preview = await call(`/api/reservations/cancel?token=${tokenOf(link)}`);
  assert.equal(preview.status, 200);
  assert.deepEqual([preview.body.by, preview.body.status, preview.body.refundEligible, preview.body.deposit], ['customer', 'confirmed', deposit > 0, deposit > 0 ? deposit : null]);
  const cancelled = await call('/api/reservations/cancel', { body: { token: tokenOf(link) } });
  assert.deepEqual(cancelled.body, { success: true, refund: deposit > 0 ? 'refunded' : 'none', by: 'customer', cardConsumed: false });
  const notice = await emailTo(email, (subject) => subject.startsWith('Your booking is cancelled'));
  if (deposit > 0) {
    const refunded = `Your ${money(deposit, String(preview.body.currency), 'en')} deposit is on its way back`;
    assert.ok(notice.html.includes(refunded), `the customer is told: ${refunded}`);
  }
  await businessCopy('Booking cancelled', email, (copy) => !hasCancelLink(copy));
  const twice = await call('/api/reservations/cancel', { body: { token: tokenOf(link) } });
  assert.deepEqual([twice.status, twice.body.error], [400, 'ALREADY_CANCELLED']);
  assert.equal((await call(`/api/reservations/cancel?token=${tokenOf(link)}`)).body.status, 'cancelled');
  assert.ok(((await call(`/api/availability?date=${date}&minutes=60`)).body.slots as Slot[]).some((free) => free.start === slot.start), 'the time is free again');
  assert.equal((await call('/api/reservations/cancel?token=not-a-token')).status, 404);
  assert.equal((await call('/api/reservations/cancel?token=')).status, 400);
  assert.equal((await call('/api/reservations/cancel', { body: {} })).body.error, 'MISSING_TOKEN');
});

test("the owner's link from the business's copy cancels, with the whole deposit refunded when one was paid", { skip: simulated }, async (context) => {
  if (!office) return context.skip("EMAIL_BUSINESS is not set, so the owner's link is not sent");
  const { deposit } = await bookingTerms();
  const email = `owner-${run}@example.com`;
  const { owner } = await bookAndPay(16, email);
  assert.ok(owner);
  const link = cancelLink(owner);
  assert.equal((await call(link)).status, 200);
  const preview = await call(`/api/reservations/cancel?token=${tokenOf(link)}`);
  assert.deepEqual([preview.body.by, preview.body.refundEligible], ['owner', deposit > 0]);
  const cancelled = await call('/api/reservations/cancel', { body: { token: tokenOf(link) } });
  assert.deepEqual(cancelled.body, { success: true, refund: deposit > 0 ? 'refunded' : 'none', by: 'owner', cardConsumed: false });
  const notice = await emailTo(email, (subject) => subject.startsWith('We cancelled your booking'));
  if (deposit > 0) assert.ok(notice.html.includes('in full'));
});

test('a cancellation inside the free cancellation time keeps the deposit', { skip: simulated }, async (context) => {
  if ((await bookingTerms()).deposit === 0) return context.skip('deposits are off in this copy (0 per cent): there is none to keep');
  const email = `late-${run}@example.com`;
  const { customer } = await bookAndPay(1, email);
  const token = tokenOf(cancelLink(customer));
  const preview = await call(`/api/reservations/cancel?token=${token}`);
  const late = Date.parse(String(preview.body.freeCancellationDeadline)) <= Date.now();
  assert.equal(preview.body.refundEligible, !late);
  const cancelled = await call('/api/reservations/cancel', { body: { token } });
  assert.equal(cancelled.body.refund, late ? 'not_eligible' : 'refunded');
  if (late) assert.ok((await emailTo(email, (subject) => subject.startsWith('Your booking is cancelled'))).html.includes('so we keep the'));
});

test('two bookings for one time: the second payment is refunded as slot lost, or with no deposit the second is refused at once', { skip: simulated }, async () => {
  const { deposit } = await bookingTerms();
  const { date, slot } = await freeSlot(18);
  const first = await call('/api/reserve', { body: request({ date, time: slot.start, email: `first-${run}@example.com` }) });
  const second = await call('/api/reserve', { body: request({ date, time: slot.start, email: `second-${run}@example.com` }) });
  assert.equal(first.status, 200);
  if (deposit === 0) {
    assert.deepEqual(first.body, { confirmed: true }, 'with no deposit the first booking is confirmed at once');
    assert.deepEqual([second.status, second.body.code], [409, 'SLOT_TAKEN'], 'so its time is taken at once');
    return;
  }
  assert.equal(second.status, 200, 'both wait for payment: the time is taken only when a payment confirms it');
  await pay(String(first.body.url));
  const { id } = await pay(String(second.body.url));
  assert.deepEqual((await call(`/api/reservations/status?checkout=${id}`)).body, { status: 'cancelled', cancelReason: 'slot_lost' });
  const notice = await emailTo(`second-${run}@example.com`, (subject) => subject.startsWith('Your booking did not go through'));
  assert.ok(notice.html.includes('while you were paying'));
  await businessCopy('Deposit refunded', `second-${run}@example.com`);
});

test('requests the shop refuses, each with its code', { skip: noDeposit ? simulated : skip }, async () => {
  const { date, slot } = await freeSlot(20);
  const email = `refused-${run}@example.com`;
  const missing = await call('/api/reserve', { body: { items: [{ itemSlug: ITEM, minutes: 60 }], date, time: slot.start } });
  assert.deepEqual([missing.status, missing.body.code], [400, 'MISSING_FIELDS']);
  assert.equal((await call('/api/reserve', { body: 'not an object' })).body.code, 'MISSING_FIELDS');
  assert.equal((await call('/api/reserve', { body: request({ date: day(-1), time: '10:00', email }) })).body.code, 'TOO_SOON');
  let sunday = 20;
  while (weekday(day(sunday)) !== 0) sunday++;
  const info = await call('/api/availability?info=schedule');
  if ((info.body.closedDays as number[]).includes(0)) assert.equal((await call('/api/reserve', { body: request({ date: day(sunday), time: '10:00', email }) })).body.code, 'CLOSED_DAY');
  assert.equal((await call('/api/reserve', { body: request({ date, time: '23:30', email }) })).body.code, 'OUTSIDE_HOURS');
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, items: [{ itemSlug: 'no-such-service', minutes: 60 }] }) })).body.code, 'UNKNOWN_ITEM');
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, items: [{ itemSlug: ITEM, minutes: 61 }] }) })).body.code, 'UNKNOWN_ITEM');
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email: 'not an address' }) })).body.code, 'INVALID_EMAIL');
  for (const odd of ['kim@example.com.', 'kim@example..com']) assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email: odd }) })).body.code, 'INVALID_EMAIL', odd);
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, name: 'x'.repeat(101) }) })).body.code, 'TOO_LONG');
  const allDay = Array.from({ length: 7 }, () => ({ itemSlug: ITEM, minutes: 60 }));
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, items: allDay }) })).body.code, 'INVALID_DURATION');
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, memberCode: 'ZZZZ-ZZZZ-ZZZZ' }) })).body.code, 'MEMBER_CODE_INVALID');
  assert.equal((await call('/api/reserve', { body: request({ date, time: slot.start, email, giftCardCode: 'ZZZZ-ZZZZ-ZZZZ' }) })).body.code, 'GIFT_CARD_INVALID');
  const bot = await call('/api/reserve', { body: request({ date, time: slot.start, email: `bot-${run}@example.com`, honeypot: 'filled' }) });
  assert.deepEqual([bot.status, bot.body], [200, { url: '/' }]);
  const quote = await call('/api/reserve/quote', { body: request({ memberCode: 'ZZZZ-ZZZZ-ZZZZ', giftCardCode: 'ZZZZ-ZZZZ-ZZZZ' }) });
  assert.deepEqual([quote.body.member, quote.body.giftCard], ['invalid', { status: 'invalid', value: 0 }]);
  assert.equal((await call('/api/reserve/quote', { body: { items: [] } })).status, 400);
});

test('a booking with nothing to pay waits for its customer to confirm the address with a code sent to it', { skip: simulated }, async (context) => {
  // The shop asks a deposit: a gift card for the service covers it.
  const deposit = (await bookingTerms()).deposit > 0;
  const card = deposit ? await givenCard({ kind: 'item', itemSlug: ITEM, minutes: 60 }) : null;
  if (deposit && !card) return context.skip('every booking has a deposit to pay: the shop gives no gift cards');
  const { date, slot } = await freeSlot(27);
  const email = `free-${run}@example.com`;
  const body = request({ date, time: slot.start, email, ...(card ? { giftCardCode: card } : {}) });
  const refused = await call('/api/reserve', { body, unconfirmed: true });
  assert.deepEqual([refused.status, refused.body.code], [403, 'EMAIL_NOT_VERIFIED']);
  const another = await call('/api/reserve', { body, cookie: await confirmedCookie(`free-other-${run}@example.com`) });
  assert.deepEqual([another.status, another.body.code], [403, 'EMAIL_NOT_VERIFIED'], "another address's confirmation");
  const made = await call('/api/reserve', { body, cookie: await confirmedCookie(email) });
  assert.deepEqual([made.status, made.body], [200, { confirmed: true }]);
  await emailTo(email, (subject) => subject.startsWith('Your booking is confirmed'));

  // A home visit with nothing to pay, sent as the booking page sends it (the address with its point), waits the same way.
  if ((await call('/api/home-visits/geocode', { body: {} })).status === 404) return;
  const { point } = await business(base);
  assert.ok(point, "the shop's map point is in its structured data");
  const visitTotal = Number((await call('/api/reserve/quote', { body: request({ isHomeVisit: true, point }) })).body.total);
  const visitCard = deposit ? await givenCard({ kind: 'amount', amount: visitTotal }) : null;
  const visit = await freeSlot(29, 60, true);
  const homeBody = request({
    date: visit.date, time: visit.slot.start, email: `free-home-${run}@example.com`, isHomeVisit: true,
    homeVisitAddress: { street: 'Calle Mayor 1', city: 'Madrid', postalCode: '28013', notes: '', ...point }, ...(visitCard ? { giftCardCode: visitCard } : {}),
  });
  const priced = await call('/api/reserve/quote', { body: { ...homeBody, point } });
  assert.deepEqual([(priced.body.homeVisit as Json).status, priced.body.deposit], ['inside', 0], 'the visit has nothing to pay');
  const unconfirmedVisit = await call('/api/reserve', { body: homeBody, unconfirmed: true });
  assert.deepEqual([unconfirmedVisit.status, unconfirmedVisit.body.code], [403, 'EMAIL_NOT_VERIFIED'], 'a home visit with nothing to pay');
  assert.deepEqual((await call('/api/reserve', { body: homeBody })).body, { confirmed: true });
});

// Only against a simulated shop on this machine, which reads the client from X-Forwarded-For: the test makes ten bookings.
const ownMachine = simulated || (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(base) ? false : 'the shop is not on this machine');

test('one client makes at most ten bookings an hour, refused requests not counted; the next waits, and another client does not', { skip: ownMachine }, async () => {
  const { date, slot } = await freeSlot(28);
  const from = `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
  const email = `limit-${run}@example.com`;
  const unknown = request({ date, time: slot.start, email, items: [{ itemSlug: 'no-such-service', minutes: 60 }] });
  for (let attempt = 0; attempt < 3; attempt++) assert.equal((await call('/api/reserve', { body: unknown, from })).body.code, 'UNKNOWN_ITEM', `refusal ${attempt + 1}`);
  for (let made = 0; made < 10; made++) {
    const next = await freeSlot(28);
    const booked = await call('/api/reserve', { body: request({ date: next.date, time: next.slot.start, email }), from });
    assert.equal(booked.status, 200, `booking ${made + 1}: ${booked.text}`);
  }
  const held = await call('/api/reserve', { body: request({ date, time: slot.start, email }), from });
  assert.deepEqual([held.status, held.body.code], [429, 'TOO_MANY_REQUESTS']);
  const wait = Number(held.headers.get('retry-after'));
  assert.ok(wait > 0 && wait <= 3600, `Retry-After ${wait}`);
  assert.equal(held.body.retryAfter, wait);
  assert.equal((await call('/api/reserve', { body: unknown })).body.code, 'UNKNOWN_ITEM', 'another client');
});

test('a home visit inside the area adds the call-out fee; outside it, or for a service not done at home, is refused', { skip: simulated }, async (context) => {
  // The geocoding route is not found exactly when the shop offers no home visits (left out, switched off, or no shop point).
  if ((await call('/api/home-visits/geocode', { body: {} })).status === 404) return context.skip('home visits are off in this copy');
  const { point } = await business(base);
  assert.ok(point, "the shop's map point is in its structured data");
  const near = point;
  const far = { lat: -point.lat, lng: point.lng > 0 ? point.lng - 180 : point.lng + 180 };
  const home = { street: 'Calle Mayor 1', city: 'Madrid', postalCode: '28013', notes: 'Second floor' };
  const { price } = await bookingTerms();
  const quote = await call('/api/reserve/quote', { body: request({ isHomeVisit: true, point: near }) });
  assert.equal(quote.status, 200, JSON.stringify(quote.body));
  assert.equal((quote.body.homeVisit as Json).status, 'inside', `home visits are on, so a visit at the shop's own point is inside the area: ${JSON.stringify(quote.body.homeVisit)}`);
  const fee = Number(quote.body.calloutFee);
  assert.ok(fee >= 0);
  assert.equal(quote.body.total, price + fee);
  assert.equal(((await call('/api/reserve/quote', { body: request({ isHomeVisit: true, point: far }) })).body.homeVisit as Json).status, 'outside');
  const { date, slot } = await freeSlot(22, 60, true);
  const email = `home-${run}@example.com`;
  const reserved = await call('/api/reserve', { body: request({ date, time: slot.start, email, isHomeVisit: true, homeVisitAddress: { ...home, ...near } }) });
  assert.equal(reserved.status, 200, JSON.stringify(reserved.body));
  if (reserved.body.url) {
    const { id } = await pay(String(reserved.body.url));
    assert.deepEqual((await call(`/api/reservations/status?checkout=${id}`)).body, { status: 'confirmed' });
  } else {
    assert.deepEqual(reserved.body, { confirmed: true });
  }
  const owner = await businessCopy('New booking', email, hasCancelLink);
  if (owner) assert.ok(owner.html.includes('Calle Mayor 1') && owner.html.includes('Second floor'), "the address is in the business's copy");
  const outside = await call('/api/reserve', { body: request({ date, time: slot.start, email: `far-${run}@example.com`, isHomeVisit: true, homeVisitAddress: { ...home, ...far } }) });
  assert.deepEqual([outside.status, outside.body.code], [400, 'OUTSIDE_AREA']);
  const notAtHome = await call('/api/reserve', { body: request({ date, time: slot.start, email: `other-${run}@example.com`, isHomeVisit: true, items: [{ itemSlug: OTHER, minutes: 60 }], homeVisitAddress: { ...home, ...near } }) });
  assert.equal(notAtHome.body.code, 'HOME_VISIT_INELIGIBLE');
  if (SHORT !== null) {
    const short = await call('/api/reserve', { body: request({ date, time: slot.start, email: `short-${run}@example.com`, isHomeVisit: true, items: [{ itemSlug: ITEM, minutes: SHORT }], homeVisitAddress: { ...home, ...near } }) });
    assert.equal(short.body.code, 'HOME_VISIT_TOO_SHORT');
  }
  const lookup = await call('/api/home-visits/geocode', { body: home });
  assert.ok([200, 503].includes(lookup.status), 'found, or no geocoding service set up');
});

test('a gift card that covers the deposit confirms the booking at once, and holds its session', { skip: simulated }, async (context) => {
  if ((await call('/api/gift-cards/validate?code=AAAA-AAAA-AAAA')).status === 404) return context.skip('gift cards are off in this copy');
  await signIn();
  const issued = await call('/api/gift-cards/admin-create', {
    cookie: adminCookie,
    body: { kind: 'item', itemSlug: ITEM, minutes: 60, recipientName: 'Alex Example', recipientEmail: `gift-${run}@example.com`, senderName: 'Example Shop', senderEmail: 'hello@example.com', language: 'en' },
  });
  if (issued.status === 404) return context.skip('gift cards are off in this copy: only promotion packs are sold');
  assert.equal(issued.status, 200, JSON.stringify(issued.body));
  const code = String(issued.body.code);
  const { price } = await bookingTerms();
  const quote = await call('/api/reserve/quote', { body: request({ giftCardCode: code }) });
  assert.deepEqual([quote.body.giftCard, quote.body.deposit], [{ status: 'applied', value: price }, 0]);
  const other = await call('/api/reserve/quote', { body: request({ giftCardCode: code, items: [{ itemSlug: OTHER, minutes: 60 }] }) });
  assert.equal((other.body.giftCard as Json).status, 'not_applicable');
  const { date, slot } = await freeSlot(24);
  const email = `card-${run}@example.com`;
  const booked = await call('/api/reserve', { body: request({ date, time: slot.start, email, giftCardCode: code }) });
  assert.deepEqual([booked.status, booked.body], [200, { confirmed: true }]);
  const confirmation = await emailTo(email, (subject) => subject.startsWith('Your booking is confirmed'));
  assert.ok(confirmation.html.includes('Gift card'));
  const next = await freeSlot(24);
  const second = await call('/api/reserve', { body: request({ date: next.date, time: next.slot.start, email: `card-again-${run}@example.com`, giftCardCode: code }) });
  assert.equal(second.body.code, 'GIFT_CARD_IN_USE');
  const cancelled = await call('/api/reservations/cancel', { body: { token: tokenOf(cancelLink(confirmation)) } });
  assert.deepEqual(cancelled.body, { success: true, refund: 'none', by: 'customer', cardConsumed: false });
});

test('a member code gives the member price in the summary and in the booking', { skip: simulated }, async (context) => {
  await signIn();
  const plan = await call('/api/member-pricing/plans', {
    cookie: adminCookie,
    body: { title: { en: 'Friends' }, conditions: { en: 'For friends of the shop' }, mode: 'discount', discountPercent: 20, allItems: true, itemSlugs: [], categorySlugs: [], validity: { amount: 1, unit: 'year' } },
  });
  if (plan.status === 404) return context.skip('member prices are off in this copy');
  assert.equal(plan.status, 201, JSON.stringify(plan.body));
  const planId = String(plan.body.id);
  assert.equal((await call(`/api/member-pricing/plans/${planId}`, { method: 'PATCH', cookie: adminCookie, body: { active: true } })).status, 200);
  const session = await call('/api/member-pricing/sessions', { cookie: adminCookie, body: { planId, language: 'en' } });
  assert.equal(session.status, 201, JSON.stringify(session.body));
  const member = `member-${run}@example.com`;
  assert.equal((await call(`/api/member-pricing/sessions/${session.body.sessionId}`, { body: { name: 'Robin Example', email: member, language: 'en' } })).status, 200);
  const approved = await call(`/api/member-pricing/sessions/${session.body.sessionId}/approve`, { cookie: adminCookie, body: {} });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const code = String(approved.body.code);
  const checked = await call(`/api/member-pricing/validate?code=${encodeURIComponent(code.toLowerCase())}`);
  assert.equal(checked.body.valid, true);
  const { price, percent } = await bookingTerms();
  const memberPrice = Math.round((price * 80) / 100);
  const memberDeposit = Math.round((memberPrice * percent) / 100);
  const quote = await call('/api/reserve/quote', { body: request({ memberCode: code }) });
  assert.equal(quote.body.member, 'applied');
  assert.equal((quote.body.lines as Array<{ price: number }>)[0].price, memberPrice, `20% off ${price}`);
  assert.deepEqual([quote.body.total, quote.body.deposit], [memberPrice, memberDeposit]);
  const { date, slot } = await freeSlot(28);
  const reserved = await call('/api/reserve', { body: request({ date, time: slot.start, email: member, name: 'Robin Example', memberCode: code }) });
  assert.equal(reserved.status, 200, JSON.stringify(reserved.body));
  let paymentPage = '';
  if (memberDeposit > 0) {
    const url = new URL(String(reserved.body.url));
    paymentPage = (await call(`${url.pathname}${url.search}`)).text;
    await pay(String(reserved.body.url));
  } else {
    assert.deepEqual(reserved.body, { confirmed: true });
  }
  const confirmation = await emailTo(member, (subject) => subject.startsWith('Your booking is confirmed'));
  if (memberDeposit > 0) {
    const currency = String((await call(`/api/reservations/cancel?token=${tokenOf(cancelLink(confirmation))}`)).body.currency);
    assert.ok(paymentPage.includes(money(memberDeposit, currency, main)), `the deposit asked for is the member price's, ${money(memberDeposit, currency, main)}`);
  }
  const owner = await businessCopy('New booking', member, hasCancelLink);
  if (owner) assert.ok(owner.html.includes(code), "the member code is in the business's copy");
});

test('the owner switches the opening hours in force, and nobody else may', { skip }, async (context) => {
  assert.equal((await call('/api/schedule', { method: 'PUT', body: { schedule: 'regular' } })).status, 401);
  if (staffPin) {
    const staff = await signInAs('staff', staffPin);
    assert.equal((await call('/api/schedule', { method: 'PUT', cookie: staff, body: { schedule: 'regular' } })).status, 401, 'staff may not switch them');
  }
  await signIn();
  const original = String((await call('/api/availability?info=schedule')).body.id);
  assert.equal((await call('/api/schedule', { method: 'PUT', cookie: adminCookie, body: { schedule: 'no-such-week' } })).status, 400);
  const other = original === 'quiet' ? 'regular' : 'quiet';
  const switched = await call('/api/schedule', { method: 'PUT', cookie: adminCookie, body: { schedule: other } });
  if (switched.status === 400) return context.skip(`the shop has no "${other}" week`);
  assert.equal(switched.body.active, other);
  assert.equal((await call('/api/availability?info=schedule')).body.id, other);
  assert.equal((await call('/api/schedule', { method: 'PUT', cookie: adminCookie, body: { schedule: original } })).body.active, original);
});

test('the calendar feed answers only to its token', { skip }, async (context) => {
  assert.equal((await call('/api/calendar/not-the-token.ics')).status, 404);
  assert.equal((await call('/api/calendar/feed')).status, 404);
  if (!feedToken) return context.skip('CALENDAR_FEED_TOKEN is not set');
  assert.equal((await call(`/api/calendar/${feedToken}`)).status, 404);
  const feed = await call(`/api/calendar/${feedToken}.ics`);
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type') ?? '', /^text\/calendar/);
  assert.ok(feed.text.startsWith('BEGIN:VCALENDAR'));
  const names = [(await service(base, ITEM, 'en')).name, (await service(base, ITEM, main)).name];
  if (!live) assert.ok(names.some((name) => feed.text.includes(name)), 'the confirmed bookings are in the feed');
});

test('a booking made in another language comes back in that language', { skip: simulated }, async (context) => {
  const other = site!.offered.find((language) => language !== 'en');
  if (!other) return context.skip(`the shop offers ${site!.offered.join(', ')} only: no other language to book in`);
  const email = `${other}-${run}@example.com`;
  const { date, slot } = await freeSlot(26);
  const reserved = await call('/api/reserve', { body: request({ date, time: slot.start, email, language: other }) });
  assert.equal(reserved.status, 200, JSON.stringify(reserved.body));
  if (reserved.body.url) {
    const { redirect } = await pay(String(reserved.body.url));
    assert.equal(new URL(redirect).pathname, `${prefix(other, main)}/reserve/success`);
  } else {
    assert.deepEqual(reserved.body, { confirmed: true });
  }
  const confirmation = await emailTo(email);
  assert.ok(!confirmation.subject.startsWith('Your booking is confirmed'), `the confirmation is in ${other}, not English: ${confirmation.subject}`);
  const link = cancelLink(confirmation);
  assert.ok(link.startsWith(`${prefix(other, main)}/reservations/cancel?token=`), link);
  assert.equal(pageLanguage((await call(link)).text), other, `the page its link opens is in ${other}`);
});
