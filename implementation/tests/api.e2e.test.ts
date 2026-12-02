// The shop API v1 end to end, over HTTP, against a running copy of the shop. Most tests pay with the simulated payments and read
// the simulated email, so on a live shop they are skipped. Run it with the server's own environment plus SHOP_URL:
//   SHOP_URL=http://localhost:3101 ADMIN_PIN=... STAFF_PIN=... [EMAIL_BUSINESS=...] node --test tests/api.e2e.test.ts
// GET /api/v1/shop says which features the shop offers; the parts of the others are skipped. Emails are read from the
// simulated outbox with an admin bearer token. With API_FIXTURES set to a folder, the exchanges named by `record` are
// written there as <owner>/<operation>.<case>.json, with ids, secrets, codes and the times that depend on today replaced
// by fixed values; bookings are made from 1 March 2027 so their dates are the same in every recording on a fresh shop.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { money, services } from './e2e-shop.ts';

const SHOP = (process.env.SHOP_URL ?? '').replace(/\/+$/, '');
const API = `${SHOP}/api/v1`;
const ADMIN_PIN = process.env.ADMIN_PIN ?? '';
const STAFF_PIN = process.env.STAFF_PIN ?? '';
const BUSINESS = process.env.EMAIL_BUSINESS?.trim() || null;
const FIXTURES = process.env.API_FIXTURES ?? '';
const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
const CODE = /\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b/;
const DAY = 86_400_000;

type Json = Record<string, any>;
type Exchange = { request: { method: string; path: string; query?: Record<string, string>; headers?: Record<string, string>; body?: unknown }; status: number; answer: unknown };
type Answer = { status: number; json: Json; text: string; headers: Headers };

const shop: Json | null = SHOP ? await (await fetch(`${API}/shop`)).json() : null;
const on: Json = shop?.features ?? {};
// What the owner's answers decide is read from the shop: its main language and another it offers, and the deposit.
const MAIN: string = shop?.defaultLanguage ?? 'en';
const OTHER: string | null = (shop?.languages ?? []).includes('es') && MAIN !== 'es' ? 'es' : (shop?.languages ?? []).find((language: string) => language !== MAIN) ?? null;
const DEPOSIT_PERCENT: number = shop?.booking?.depositPercent ?? 0;
// The service the tests book and give: the first with a 60-minute option, offered at home when any service is.
const offered = SHOP ? await services(SHOP, MAIN) : [];
const ITEM: string = (offered.find((item) => item.minutes.includes(60) && (item.atHome || !offered.some((other) => other.atHome))) ?? { slug: '' }).slug;
// Its 60-minute price, as the catalogue gives it.
const PRICE: number = SHOP && ITEM
  ? ((await (await fetch(`${API}/catalogue?language=${MAIN}`)).json()) as Json).categories.flatMap((category: Json) => category.items)
    .find((item: Json) => item.slug === ITEM).options.find((option: Json) => option.minutes === 60).price.amount
  : 0;
// The price with the member plan's 20 percent discount, rounded as member-pricing rounds it.
const MEMBER_PRICE = Math.round((PRICE * 80) / 100);
const LIVE = shop?.live === true;
const deposit = (total: number) => Math.round((total * DEPOSIT_PERCENT) / 100);
const ready = !SHOP ? 'SHOP_URL is not set' : !ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false;
const needs = (...features: string[]) => ({ skip: ready || (features.find((feature) => !on[feature]) ? `${features.join(' and ')} not offered` : false) });
const needsAny = (...features: string[]) => ({ skip: ready || (features.some((feature) => on[feature]) ? false : `none of ${features.join(', ')} offered`) });
// A test that pays with the simulated payments or reads the simulated email: skipped on a live shop.
const simulated = (needed: { skip: string | false }) => ({ skip: needed.skip || (LIVE ? 'the shop is live: this test pays or reads email as only a simulated shop lets it' : false) });

const recorded = new Map<string, Exchange>();
let clients = 0;

// A request to the API from a new client; `record` names it "<owner>/<operation>.<case>" to keep it as a fixture. A booking
// (POST /bookings) with nothing to pay carries its customer's verificationToken, as an app sends it, unless `unconfirmed`.
async function api(path: string, init: { method?: string; body?: unknown; bearer?: string; cookie?: string; headers?: Record<string, string>; record?: string; unconfirmed?: boolean } = {}): Promise<Answer> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  if (path === '/bookings' && method === 'POST' && !init.unconfirmed) init = { ...init, body: await withConfirmation(init.body) };
  const headers: Record<string, string> = { 'x-forwarded-for': `198.51.100.${(++clients % 250) + 1}`, ...init.headers };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.cookie) headers.cookie = init.cookie;
  const response = await fetch(`${API}${path}`, { method, headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), redirect: 'manual' });
  const text = await response.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    // The calendar file is text.
  }
  if (init.record) {
    assert.ok(!recorded.has(init.record), `${init.record} is recorded twice`);
    const url = new URL(`${API}${path}`);
    const query = Object.fromEntries(url.searchParams);
    recorded.set(init.record, {
      request: {
        method, path: url.pathname.slice(new URL(API).pathname.length), ...(Object.keys(query).length ? { query } : {}),
        ...(init.bearer ? { headers: { Authorization: `Bearer ${init.bearer}` } } : {}), ...(init.body === undefined ? {} : { body: init.body }),
      },
      status: response.status,
      answer: response.status === 304 ? null : text && /json/.test(response.headers.get('content-type') ?? '') ? json : text,
    });
  }
  return { status: response.status, json, text, headers: response.headers };
}

function refused(answer: Answer, status: number, code: string) {
  assert.equal(answer.status, status, answer.text);
  assert.equal(answer.json.error?.code, code, answer.text);
  assert.ok(typeof answer.json.error.message === 'string' && answer.json.error.message.length > 0 && answer.json.error.message !== code, answer.text);
}

const sessions = new Map<string, string>();
async function signIn(role: 'admin' | 'staff', record?: string): Promise<string> {
  if (!record && sessions.has(role)) return sessions.get(role) as string;
  const answer = await api('/staff/sessions', { body: { role, pin: role === 'admin' ? ADMIN_PIN : STAFF_PIN }, record });
  assert.equal(answer.status, 201, answer.text);
  sessions.set(role, answer.json.token);
  return answer.json.token;
}

// The newest simulated email to an address whose subject passes the test, read with an admin bearer token.
async function emailTo(address: string, subject: (text: string) => boolean = () => true, mention = ''): Promise<{ subject: string; html: string }> {
  const admin = await signIn('admin');
  for (let attempt = 0; attempt < 40; attempt++) {
    const outbox = await fetch(`${SHOP}/api/admin/outbox`, { headers: { authorization: `Bearer ${admin}` } });
    assert.equal(outbox.status, 200, 'the outbox answers to an admin bearer token while the site is not live');
    const messages = ((await outbox.json()) as { messages: Array<{ to: string[]; subject: string; html: string }> }).messages;
    const found = messages.find((message) => message.to.includes(address) && subject(message.subject) && message.html.includes(mention));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no email to ${address}`);
}

async function businessCopies(mention: string): Promise<string[][]> {
  const admin = await signIn('admin');
  const outbox = (await (await fetch(`${SHOP}/api/admin/outbox`, { headers: { authorization: `Bearer ${admin}` } })).json()) as { messages: Array<{ to: string[]; subject: string; html: string }> };
  return outbox.messages.filter((message) => message.subject.startsWith('New booking') && message.html.includes(mention)).map((message) => message.to);
}

// A request to one of the website's own routes (admin pages), with a bearer token.
async function site(path: string, bearer: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<Answer> {
  const response = await fetch(`${SHOP}${path}`, { method, headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status, json, text, headers: response.headers };
}

const ymd = (time: number) => new Date(time).toISOString().slice(0, 10);
// Bookings start from the first open day on or after 1 March 2027 (a Monday) that is at least 60 days away.
const FIRST = (() => {
  const open = new Set((shop?.openingHours?.days ?? []).filter((entry: Json) => entry.windows.length > 0).map((entry: Json) => entry.day));
  let time = Math.max(Date.parse('2027-03-01T12:00:00Z'), Date.now() + 60 * DAY);
  for (let tries = 0; tries < 7 && open.size && !open.has(new Date(time).getUTCDay()); tries++) time += DAY;
  return ymd(time);
})();
const day = (offset: number) => ymd(Date.parse(`${FIRST}T12:00:00Z`) + offset * DAY);

// An item's title in a language, as the catalogue gives it.
async function title(slug: string, language: string): Promise<string> {
  const catalogue = (await api(`/catalogue?language=${language}`)).json;
  return catalogue.categories.flatMap((category: Json) => category.items).find((item: Json) => item.slug === slug).title;
}
const email = (name: string) => `${name}-${RUN}@example.com`;
const line = (itemSlug = ITEM, minutes = 60) => ({ itemSlug, minutes });
const customer = (name: string) => ({ name: 'Sam Example', phone: '+34 600 000 001', email: email(name), language: 'en' });

// The first free start of the first day from `offset` with one.
async function freeTime(offset: number, minutes = 60, travel = false): Promise<{ date: string; time: string }> {
  for (let next = offset; next < offset + 21; next++) {
    const answer = await api(`/availability?date=${day(next)}&minutes=${minutes}${travel ? '&travel=true' : ''}`);
    if (answer.status === 200 && answer.json.slots.length) return { date: day(next), time: answer.json.slots[0].time };
  }
  throw new Error(`no free time from ${day(offset)}`);
}

async function paid(id: string, record?: string) {
  const answer = await api(`/payments/${id}/simulate`, { body: { action: 'pay' }, record });
  assert.deepEqual([answer.status, answer.json], [200, { id, status: 'paid' }]);
}

test('the shop: what it offers, its hours and its rules, with an ETag', { skip: !SHOP && 'SHOP_URL is not set' }, async () => {
  const english = await api(`/shop?language=${MAIN}`, { record: `shop/shop-get.${MAIN}` });
  assert.equal(english.status, 200);
  assert.equal(english.json.contract, 1);
  assert.equal(english.json.language, MAIN);
  assert.equal(english.json.live, LIVE);
  assert.equal(english.json.payment.mode, LIVE ? 'live' : 'simulated');
  if (english.json.payment.provider && !LIVE) assert.deepEqual([english.json.payment.sheet, english.json.payment.publishableKey], [true, null], 'apps pay with their simulated sheet');
  assert.equal(english.json.openingHours.days.length, 7);
  assert.equal(typeof english.json.timeZone, 'string');
  if (english.json.features.booking) assert.equal(typeof english.json.booking.depositPercent, 'number');
  const tag = english.headers.get('etag') ?? '';
  assert.match(tag, /^"[0-9a-f]{32}"$/);
  assert.equal((await api(`/shop?language=${MAIN}`, { headers: { 'if-none-match': tag } })).status, 304);
  if (OTHER) {
    const other = await api(`/shop?language=${OTHER}`);
    assert.equal(other.json.language, OTHER);
    assert.notEqual(other.headers.get('etag'), tag);
  }
  assert.equal((await api('/shop?language=xx')).json.language, english.json.defaultLanguage);
});

test('the catalogue: every item with its options and sections, in the asked language, with an ETag', { skip: !SHOP && 'SHOP_URL is not set' }, async () => {
  const asked = OTHER ?? MAIN;
  const catalogue = await api(`/catalogue?language=${asked}`, { record: `shop-catalogue/catalogue-get.${asked}` });
  assert.equal(catalogue.status, 200);
  assert.equal(catalogue.json.language, asked);
  const items = catalogue.json.categories.flatMap((category: Json) => category.items);
  const item = items.find((entry: Json) => entry.slug === ITEM);
  if (OTHER) assert.notEqual(item.title, (await title(ITEM, MAIN)), 'the title is in the asked language');
  const hour = item.options.find((option: Json) => option.minutes === 60);
  assert.ok(Number.isSafeInteger(hour.price.amount) && hour.price.amount > 0);
  assert.equal(hour.price.currency, shop?.currency);
  assert.equal(hour.price.text, money(hour.price.amount, hour.price.currency, asked), 'the price is written for the asked language');
  if (!on.homeVisits) assert.equal(item.atHome, false);
  assert.equal(item.asGift, Boolean(on.giftCards));
  for (const entry of items) {
    for (const section of entry.sections) {
      assert.ok(typeof section.heading === 'string' && section.heading.length > 0 && Array.isArray(section.paragraphs) && Array.isArray(section.bullets));
      assert.ok(section.paragraphs.length + section.bullets.length > 0, `${entry.slug}: ${section.heading} has text`);
    }
  }
  assert.equal((await api(`/catalogue?language=${asked}`, { headers: { 'if-none-match': catalogue.headers.get('etag') ?? '' } })).status, 304);
});

test('staff sign in with their PIN and use the token as a bearer token', { skip: ready }, async () => {
  const staff = await api('/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN }, record: 'staff-access/staff-session-create.staff' });
  assert.equal(staff.status, 201);
  assert.equal(staff.json.role, 'staff');
  assert.match(staff.json.token, /^\d{1,12}\.[A-Za-z0-9_-]{43}$/);
  assert.ok(Date.parse(staff.json.expiresAt) > Date.now());
  assert.match(staff.headers.get('set-cookie') ?? '', /HttpOnly/i);
  assert.match(staff.json.device, /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/, "the device's mark, for its next sign-in");
  assert.equal(staff.headers.getSetCookie().length, 2, "the session and the device's mark, as cookies for a browser");
  sessions.set('staff', staff.json.token);
  refused(await api('/staff/sessions', { body: { role: 'staff', pin: `${STAFF_PIN}0` }, record: 'staff-access/staff-session-create.invalid-pin' }), 401, 'INVALID_PIN');
  refused(await api('/staff/sessions', { body: { role: 'owner', pin: STAFF_PIN } }), 400, 'MISSING_FIELDS');
  assert.ok(Date.parse(staff.json.expiresAt) <= Date.now() + 366 * DAY, 'the session ends');
  // Five wrong PINs from one device hold that device back for the role, right PIN or not and from any address, with the seconds
  // to wait. Its mark keeps these tries out of the count that sign-ins without a mark share.
  const device = staff.json.device as string;
  const guessing = { 'x-forwarded-for': `guessing-${RUN}` };
  for (let attempt = 0; attempt < 5; attempt++) refused(await api('/staff/sessions', { body: { role: 'staff', pin: `wrong-${attempt}`, device }, headers: guessing }), 401, 'INVALID_PIN');
  const held = await api('/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN, device }, headers: guessing, record: 'staff-access/staff-session-create.too-many-attempts' });
  refused(held, 429, 'TOO_MANY_ATTEMPTS');
  const wait = Number(held.headers.get('retry-after'));
  assert.ok(wait > 0 && wait <= 15 * 60, `Retry-After ${wait}`);
  refused(await api('/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN, device } }), 429, 'TOO_MANY_ATTEMPTS');
  assert.equal((await api('/staff/sessions', { body: { role: 'admin', pin: ADMIN_PIN }, headers: guessing })).status, 201, 'the other role is not held back');
  assert.equal((await api('/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN }, headers: guessing })).status, 201, 'nor the address, without the mark');
  await signIn('admin');
});

test('the bookable days of a month, from the opening hours alone, and the hours in force switched by the admin only', needs('booking'), async () => {
  const month = FIRST.slice(0, 7);
  const days = await api(`/availability/days?month=${month}&minutes=60`, { record: 'opening-hours/availability-days.month' });
  assert.equal(days.status, 200);
  assert.equal(days.json.month, month);
  const byDate = new Map(days.json.days.map((entry: Json) => [entry.date, entry.status]));
  assert.equal(byDate.get(FIRST), 'bookable');
  const closed = shop?.openingHours.days.filter((entry: Json) => entry.windows.length === 0).map((entry: Json) => entry.day) ?? [];
  for (const entry of days.json.days) {
    const weekday = new Date(`${entry.date}T12:00:00Z`).getUTCDay();
    if (closed.includes(weekday)) assert.ok(['closed', 'by_appointment'].includes(entry.status), `${entry.date} ${entry.status}`);
  }
  assert.equal((await api(`/availability/days?month=${month}&minutes=600`)).json.days.find((entry: Json) => entry.date === FIRST).status, 'too_short');
  const past = await api(`/availability/days?month=${ymd(Date.now()).slice(0, 7)}`);
  assert.equal(past.json.days[0].status, past.json.days[0].date < past.json.earliestDate ? 'too_soon' : past.json.days[0].status);
  refused(await api('/availability/days?month=2027-13', { record: 'opening-hours/availability-days.invalid-month' }), 400, 'INVALID_MONTH');
  refused(await api(`/availability/days?month=${month}&minutes=0`), 400, 'INVALID_DURATION');

  const original = shop?.openingHours.schedule as string;
  const other = (shop?.openingHours.schedules as Json[]).map((entry) => entry.id).find((id) => id !== original);
  refused(await api('/staff/schedule', { method: 'PUT', body: { schedule: original } }), 401, 'UNAUTHORIZED');
  refused(await api('/staff/schedule', { method: 'PUT', body: { schedule: original }, bearer: await signIn('staff'), record: 'opening-hours/schedule-set.forbidden' }), 403, 'FORBIDDEN');
  const admin = await signIn('admin');
  refused(await api('/staff/schedule', { method: 'PUT', body: { schedule: 'no-such-hours' }, bearer: admin }), 400, 'UNKNOWN_SCHEDULE');
  if (!other) return;
  const switched = await api('/staff/schedule', { method: 'PUT', body: { schedule: other }, bearer: admin, record: 'opening-hours/schedule-set.switched' });
  assert.equal(switched.json.schedule, other);
  assert.equal((await api('/shop')).json.openingHours.schedule, other);
  assert.equal((await api('/staff/schedule', { method: 'PUT', body: { schedule: original }, bearer: admin })).json.schedule, original);
});

test('a booking from its quote to the simulated payment, its calendar file and its cancellation', simulated({ skip: needs('booking').skip || (DEPOSIT_PERCENT === 0 && 'the shop takes no deposit') }), async () => {
  const slots = await api(`/availability?date=${FIRST}&minutes=60&language=en`, { record: 'reservations/availability-get.day' });
  assert.equal(slots.status, 200);
  const first = slots.json.slots[0];
  assert.match(first.time, /^\d{2}:\d{2}$/);
  assert.equal(Date.parse(first.endsAt) - Date.parse(first.startsAt), 60 * 60_000);
  refused(await api(`/availability?date=${FIRST}&minutes=5`, { record: 'reservations/availability-get.invalid-duration' }), 400, 'INVALID_DURATION');
  refused(await api(`/availability?date=${ymd(Date.now() - DAY)}&minutes=60`), 400, 'TOO_SOON');
  refused(await api('/availability?date=tomorrow&minutes=60'), 400, 'INVALID_DATE');

  const quote = await api('/bookings/quote', { body: { language: 'en', lines: [line()], date: FIRST, time: first.time }, record: 'reservations/booking-quote.deposit' });
  assert.equal(quote.status, 200, quote.text);
  assert.deepEqual([quote.json.total.amount, quote.json.deposit.amount, quote.json.balance.amount], [PRICE, deposit(PRICE), PRICE - deposit(PRICE)]);
  assert.equal(quote.json.depositPercent, DEPOSIT_PERCENT);
  assert.equal(quote.json.freeCancellationUntil, new Date(Date.parse(first.startsAt) - (shop?.booking.freeCancellationHours ?? 24) * 3_600_000).toISOString());
  refused(await api('/bookings/quote', { body: { language: 'en' } }), 400, 'MISSING_FIELDS');

  const made = await api('/bookings', { body: { ...customer('deposit'), lines: [line()], date: FIRST, time: first.time }, record: 'reservations/booking-create.deposit' });
  assert.equal(made.status, 201, made.text);
  assert.equal(made.json.status, 'pending');
  assert.equal(made.json.payment.kind, 'simulated');
  const { id, token } = made.json;
  const pending = await api(`/bookings/${id}?token=${token}`, { record: 'reservations/booking-get.pending' });
  assert.deepEqual([pending.json.status, pending.json.depositPaid, pending.json.refundOnCancel], ['pending', false, false]);
  refused(await api(`/bookings/${id}/cancel`, { body: { token }, record: 'reservations/booking-cancel.not-confirmed' }), 400, 'NOT_CONFIRMED');
  refused(await api(`/bookings/${id}?token=not-the-token`, { record: 'reservations/booking-get.not-found' }), 404, 'NOT_FOUND');
  refused(await api(`/bookings/${id}`), 400, 'MISSING_TOKEN');

  await paid(made.json.payment.id, 'payments/payment-simulate.paid');
  const shown = OTHER ?? MAIN;
  const confirmed = await api(`/bookings/${id}?token=${token}&language=${shown}`, { record: 'reservations/booking-get.confirmed' });
  assert.equal(confirmed.json.status, 'confirmed');
  assert.equal(confirmed.json.depositPaid, true);
  assert.equal(confirmed.json.refundOnCancel, true);
  assert.equal(confirmed.json.services[0].itemName, await title(ITEM, shown));
  assert.equal(confirmed.json.deposit.amount, deposit(PRICE));
  assert.equal(confirmed.json.place.kind, 'shop');
  assert.equal(confirmed.json.startsAt, first.startsAt);
  assert.match(confirmed.json.cancelUrl, /\/reservations\/cancel\?token=/);
  await emailTo(email('deposit'), (subject) => subject.startsWith('Your booking is confirmed'));
  const copies = await businessCopies(email('deposit'));
  if (BUSINESS) assert.deepEqual(copies, [[BUSINESS]]);
  else assert.deepEqual(copies, [], 'no copy for the shop without EMAIL_BUSINESS');

  const file = await api(`/bookings/${id}/calendar.ics?token=${token}`, { record: 'reservations/booking-calendar.confirmed' });
  assert.equal(file.status, 200);
  assert.match(file.headers.get('content-type') ?? '', /^text\/calendar/);
  assert.match(file.text, /^BEGIN:VCALENDAR\r\n/);
  assert.ok(file.text.includes(`DTSTART:${first.startsAt.replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`));
  assert.ok(!file.text.includes(token), 'no secret in the calendar file');

  const taken = await api('/bookings', { body: { ...customer('taken'), lines: [line()], date: FIRST, time: first.time }, record: 'reservations/booking-create.slot-taken' });
  refused(taken, 409, 'SLOT_TAKEN');

  const cancelled = await api(`/bookings/${id}/cancel`, { body: { token, language: 'en' }, record: 'reservations/booking-cancel.refunded' });
  assert.equal(cancelled.status, 200, cancelled.text);
  assert.deepEqual([cancelled.json.status, cancelled.json.refund.status, cancelled.json.refund.amount.amount], ['cancelled', 'refunded', deposit(PRICE)]);
  refused(await api(`/bookings/${id}/cancel`, { body: { token }, record: 'reservations/booking-cancel.already-cancelled' }), 400, 'ALREADY_CANCELLED');
  const after = await api(`/bookings/${id}?token=${token}`, { record: 'reservations/booking-get.cancelled' });
  assert.deepEqual([after.json.status, after.json.cancellation.by, after.json.cancellation.refund], ['cancelled', 'customer', 'refunded']);
  assert.ok((await api(`/availability?date=${FIRST}&minutes=60`)).json.slots.some((slot: Json) => slot.time === first.time), 'the time is free again');
  await emailTo(email('deposit'), (subject) => subject.startsWith('Your booking is cancelled'));
});

// Only against a shop on this machine, which reads the client from X-Forwarded-For.
const ownMachine = needs('booking').skip || (/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(SHOP) ? false : 'the shop is not on this machine');

test('one client makes at most ten bookings an hour, refused requests not counted: the next is refused with the seconds to wait', simulated({ skip: ownMachine }), async () => {
  const { date, time } = await freeTime(2);
  const client = { 'x-forwarded-for': `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}` };
  const unknown = { ...customer('limit'), lines: [line('no-such-service')], date, time };
  for (let attempt = 0; attempt < 3; attempt++) refused(await api('/bookings', { body: unknown, headers: client }), 400, 'UNKNOWN_ITEM');
  for (let made = 0; made < 10; made++) {
    const next = await freeTime(2);
    const booked = await api('/bookings', { body: { ...customer('limit'), lines: [line()], ...next }, headers: client });
    assert.equal(booked.status, 201, `booking ${made + 1}: ${booked.text}`);
  }
  const held = await api('/bookings', { body: { ...customer('limit'), lines: [line()], date, time }, headers: client, record: 'reservations/booking-create.too-many-requests' });
  refused(held, 429, 'TOO_MANY_REQUESTS');
  const wait = Number(held.headers.get('retry-after'));
  assert.ok(wait > 0 && wait <= 3600, `Retry-After ${wait}`);
  refused(await api('/bookings', { body: unknown }), 400, 'UNKNOWN_ITEM');
});

test('bookings the shop refuses, each with its code and a text in the asked language', DEPOSIT_PERCENT === 0 ? simulated(needs('booking')) : needs('booking'), async () => {
  const { date, time } = await freeTime(1);
  let sunday = 1;
  while (new Date(`${day(sunday)}T12:00:00Z`).getUTCDay() !== 0) sunday++;
  const closed = await api('/bookings', { body: { ...customer('closed'), lines: [line()], date: day(sunday), time: '10:00', language: OTHER ?? MAIN }, record: 'reservations/booking-create.closed-day' });
  refused(closed, 400, 'CLOSED_DAY');
  const main = await api('/bookings', { body: { ...customer('closed'), lines: [line()], date: day(sunday), time: '10:00', language: MAIN } });
  if (OTHER) assert.notEqual(closed.json.error.message, main.json.error.message, 'the text is in the asked language');
  refused(await api('/bookings', { body: { ...customer('bot'), lines: [line()], date, time, honeypot: 'filled' }, record: 'reservations/booking-create.refused' }), 400, 'REFUSED');
  refused(await api('/bookings', { body: { ...customer('late'), lines: [line()], date: ymd(Date.now() - DAY), time: '10:00' } }), 400, 'TOO_SOON');
  refused(await api('/bookings', { body: { ...customer('long'), lines: [line(), line(), line(), line(), line(), line(), line()], date, time } }), 400, 'INVALID_DURATION');
  refused(await api('/bookings', { body: { ...customer('item'), lines: [line('no-such-service')], date, time } }), 400, 'UNKNOWN_ITEM');
  refused(await api('/bookings', { body: { ...customer('mail'), email: 'not an address', lines: [line()], date, time } }), 400, 'INVALID_EMAIL');
  for (const odd of ['kim@example.com.', 'kim@example..com']) refused(await api('/bookings', { body: { ...customer('mail'), email: odd, lines: [line()], date, time } }), 400, 'INVALID_EMAIL');
  refused(await api('/bookings', { body: { ...customer('member'), lines: [line()], date, time, memberCode: 'ZZZZ-ZZZZ-ZZZZ' } }), 400, 'MEMBER_CODE_INVALID');
  refused(await api('/bookings', { body: { language: 'de' } }), 400, 'MISSING_FIELDS');
  refused(await api('/bookings', { body: { ...customer('pay'), lines: [line()], date, time, payment: 'cash' } }), 400, 'MISSING_FIELDS');
});

test('an app\'s payment sheet for the deposit, simulated while the site is not live: paid, refunded on cancelling, and abandoned', simulated({ skip: needs('booking').skip || (DEPOSIT_PERCENT === 0 && 'the shop takes no deposit') }), async () => {
  const { date, time } = await freeTime(1);
  refused(await api('/bookings', { body: { ...customer('sheet'), lines: [line()], date, time, payment: 'sheet' } }), 400, 'MISSING_FIELDS');
  refused(await api('/bookings', { body: { ...customer('sheet'), lines: [line()], date, time, payment: 'sheet', sheetApiVersion: 'latest' } }), 400, 'MISSING_FIELDS');
  const sheet = await api('/bookings', { body: { ...customer('sheet'), lines: [line()], date, time, payment: 'sheet', sheetApiVersion: '2020-08-27' }, record: 'reservations/booking-create.sheet' });
  assert.equal(sheet.status, 201, sheet.text);
  assert.equal(sheet.json.status, 'pending');
  assert.equal(sheet.json.payment.kind, 'simulated');
  assert.match(sheet.json.payment.id, /^pi_sim_[0-9a-f]{24}$/, 'a payment for the sheet, not a checkout');
  await paid(sheet.json.payment.id, 'payments/payment-simulate.sheet-paid');
  const booking = await api(`/bookings/${sheet.json.id}?token=${sheet.json.token}`);
  assert.deepEqual([booking.json.status, booking.json.depositPaid, booking.json.deposit.amount], ['confirmed', true, deposit(PRICE)]);
  await emailTo(email('sheet'), (subject) => subject.startsWith('Your booking is confirmed'));
  const cancelled = await api(`/bookings/${sheet.json.id}/cancel`, { body: { token: sheet.json.token } });
  assert.deepEqual([cancelled.status, cancelled.json.refund.status, cancelled.json.refund.amount.amount], [200, 'refunded', deposit(PRICE)]);

  const later = await freeTime(4);
  const other = await api('/bookings', { body: { ...customer('sheet-left'), lines: [line()], ...later, payment: 'sheet', sheetApiVersion: '2026-02-25.clover' } });
  assert.equal(other.status, 201, other.text);
  const abandoned = await api(`/payments/${other.json.payment.id}/simulate`, { body: { action: 'cancel' }, record: 'payments/payment-simulate.cancelled' });
  assert.deepEqual(abandoned.json, { id: other.json.payment.id, status: 'cancelled' });
  assert.equal((await api(`/bookings/${other.json.id}?token=${other.json.token}`)).json.status, 'pending');
  refused(await api('/payments/cs_sim_000000000000000000000000/simulate', { body: { action: 'pay' }, record: 'payments/payment-simulate.not-found' }), 404, 'NOT_FOUND');
  refused(await api(`/payments/${other.json.payment.id}/simulate`, { body: { action: 'refund' } }), 400, 'MISSING_FIELDS');
});

test('a home visit: the call-out fee in the quote, and the address as the booking\'s place', simulated(needs('booking', 'homeVisits')), async () => {
  // Points from the shop's own map position: about two kilometres away (the shop itself when its radius is smaller), and the
  // far side of the earth.
  const at = shop?.position as { lat: number; lng: number };
  const degrees = (value: number) => Math.round(value * 10_000) / 10_000;
  const near = shop?.booking.homeVisits.radiusKm > 3 ? { lat: degrees(at.lat + 0.01), lng: degrees(at.lng + 0.02) } : { lat: at.lat, lng: at.lng };
  const far = { lat: -at.lat, lng: at.lng > 0 ? at.lng - 180 : at.lng + 180 };
  const quote = await api('/bookings/quote', { body: { language: 'en', lines: [line()], homeVisit: near }, record: 'reservations/booking-quote.home-visit' });
  assert.equal(quote.json.homeVisit.status, 'inside');
  assert.equal(quote.json.total.amount, PRICE + quote.json.calloutFee.amount);
  assert.equal((await api('/bookings/quote', { body: { lines: [line()], homeVisit: far } })).json.homeVisit.status, 'outside');
  const { date, time } = await freeTime(2, 60, true);
  const home = { street: 'Calle Mayor 1', city: 'Madrid', postalCode: '28013', notes: 'Second floor', ...near };
  const made = await api('/bookings', { body: { ...customer('home'), lines: [line()], date, time, homeVisit: home } });
  assert.equal(made.status, 201, made.text);
  await paid(made.json.payment.id);
  const booking = await api(`/bookings/${made.json.id}?token=${made.json.token}`, { record: 'reservations/booking-get.home-visit' });
  assert.deepEqual([booking.json.place.kind, booking.json.place.street, booking.json.place.notes], ['home', 'Calle Mayor 1', 'Second floor']);
  assert.equal(booking.json.calloutFee.amount, quote.json.calloutFee.amount);
  refused(await api('/bookings', { body: { ...customer('far'), lines: [line()], date, time, homeVisit: { ...home, ...far } } }), 400, 'OUTSIDE_AREA');
});

let memberCode = '';
test('a home visit with nothing to pay needs its customer\'s verificationToken', simulated({ skip: needs('booking', 'homeVisits').skip || (DEPOSIT_PERCENT > 0 && !on.giftCards && 'every home visit has a deposit to pay: the shop sells no gift cards') }), async () => {
  const at = shop?.position as { lat: number; lng: number };
  const home = { street: 'Calle Mayor 1', city: 'Madrid', postalCode: '28013', notes: '', lat: at.lat, lng: at.lng };
  const total = (await api('/bookings/quote', { body: { language: 'en', lines: [line()], homeVisit: home } })).json.total.amount as number;
  let giftCardCode: string | undefined;
  if (DEPOSIT_PERCENT > 0) {
    // An amount card the admin gives pays the visit and its call-out fee.
    const given = await fetch(`${SHOP}/api/gift-cards/admin-create`, {
      method: 'POST', headers: { authorization: `Bearer ${await signIn('admin')}`, 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'amount', amount: total, recipientName: 'Kim Home', recipientEmail: email('home-card'), senderName: 'Example Shop', senderEmail: 'hello@example.com', language: 'en' }),
    });
    assert.equal(given.status, 200, await given.clone().text());
    giftCardCode = ((await given.json()) as { code: string }).code;
  }
  const quote = await api('/bookings/quote', { body: { language: 'en', lines: [line()], homeVisit: home, giftCardCode } });
  assert.deepEqual([quote.json.homeVisit.status, quote.json.deposit.amount], ['inside', 0], 'the visit has nothing to pay');
  const { date, time } = await freeTime(14, 60, true);
  const body = { ...customer('free-home'), lines: [line()], date, time, homeVisit: home, ...(giftCardCode ? { giftCardCode } : {}) };
  refused(await api('/bookings', { body, unconfirmed: true }), 403, 'EMAIL_NOT_VERIFIED');
  const made = await api('/bookings', { body });
  assert.deepEqual([made.status, made.json.status, made.json.payment], [201, 'confirmed', null], made.text);
});

test('a member code: the member and the plan for its holder and the desk, and member prices in the quote', simulated(needs('memberPricing')), async () => {
  const admin = await signIn('admin');
  const plan = await site('/api/member-pricing/plans', admin, {
    title: { en: 'Friends', es: 'Amigos' }, conditions: { en: 'For friends of the shop' }, mode: 'discount', discountPercent: 20, allItems: true,
    itemSlugs: [], categorySlugs: [], validity: { amount: 1, unit: 'year' },
  });
  assert.equal(plan.status, 201, plan.text);
  assert.equal((await site(`/api/member-pricing/plans/${plan.json.id}`, admin, { active: true }, 'PATCH')).status, 200);
  const session = await site('/api/member-pricing/sessions', admin, { planId: plan.json.id, language: 'en' });
  assert.equal((await site(`/api/member-pricing/sessions/${session.json.sessionId}`, admin, { name: 'Robin Example', email: email('member'), language: 'en' })).status, 200);
  const approved = await site(`/api/member-pricing/sessions/${session.json.sessionId}/approve`, admin, {});
  assert.equal(approved.status, 200, approved.text);
  memberCode = approved.json.code;

  const shown = OTHER === 'es' ? 'es' : 'en';
  const member = await api(`/members/${memberCode}?language=${shown}`, { record: 'member-pricing/member-get.active' });
  assert.equal(member.status, 200, member.text);
  assert.deepEqual([member.json.status, member.json.plan.title, member.json.plan.discountPercent], ['active', shown === 'es' ? 'Amigos' : 'Friends', 20]);
  assert.deepEqual([member.json.name, member.json.email], [undefined, undefined], "the holder's view names no one");
  refused(await api('/members/ZZZZ-ZZZZ-ZZZZ', { record: 'member-pricing/member-get.not-found' }), 404, 'NOT_FOUND');
  refused(await api(`/staff/members/${memberCode}`), 401, 'UNAUTHORIZED');
  const desk = await api(`/staff/members/${memberCode}`, { bearer: await signIn('staff'), record: 'member-pricing/staff-member-get.desk' });
  assert.deepEqual([desk.json.name, desk.json.email, desk.json.planId], ['Robin Example', email('member'), plan.json.id]);

  if (!on.booking) return;
  const quote = await api('/bookings/quote', { body: { language: 'en', lines: [line()], memberCode: memberCode.toLowerCase() }, record: 'reservations/booking-quote.member' });
  assert.deepEqual([quote.json.member.status, quote.json.lines[0].price.amount, quote.json.lines[0].listPrice.amount], ['applied', MEMBER_PRICE, PRICE]);
  assert.deepEqual([quote.json.member.saving.amount, quote.json.total.amount, quote.json.deposit.amount], [PRICE - MEMBER_PRICE, MEMBER_PRICE, deposit(MEMBER_PRICE)]);
});

// Gift cards and promotions' packs are bought by a confirmed address, and an app brings back what a confirmed address has: the
// shop has email verification with bookings, gift cards, promotions or member prices. A browser keeps the confirmation's token
// in a cookie; an app sends it as verificationToken.
const VERIFYING = ['booking', 'giftCards', 'promotions', 'memberPricing'];
let verifiedCookie = '';
let verificationToken = '';

// A booking request with nothing to pay, with the verificationToken of its customer's address; any other as it is (one the
// summary prices with a deposit, or one the shop refuses before it looks at the address).
async function withConfirmation(body: unknown): Promise<unknown> {
  if (typeof body !== 'object' || body === null) return body;
  const fields = body as Json;
  if (fields.verificationToken || fields.honeypot || typeof fields.email !== 'string' || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(fields.email.trim())) return body;
  const quote = await api('/bookings/quote', { body: { language: fields.language, lines: fields.lines, memberCode: fields.memberCode, giftCardCode: fields.giftCardCode, homeVisit: fields.homeVisit } });
  const priced = quote.status === 200 && (quote.json.lines as Json[]).every((line) => line.available);
  return priced && quote.json.deposit?.amount === 0 ? { ...fields, verificationToken: await tokenFor(fields.email) } : body;
}

// The verificationToken of an address, one confirmation for each.
const tokens = new Map<string, Promise<string>>();
function tokenFor(address: string): Promise<string> {
  const key = address.trim().toLowerCase();
  if (!tokens.has(key)) tokens.set(key, confirmAddress(key).then((answer) => answer.json.verificationToken as string));
  return tokens.get(key) as Promise<string>;
}

// Confirms an address with the code emailed to it, and gives the confirmation's answer.
async function confirmAddress(address: string): Promise<Answer> {
  assert.equal((await api('/email-verifications', { body: { email: address, language: 'en' } })).status, 200);
  const code = (await emailTo(address, (subject) => /[A-HJ-NP-Z2-9]{6}$/.test(subject))).subject.slice(-6);
  const confirmed = await api('/email-verifications/confirm', { body: { email: address, code } });
  assert.equal(confirmed.status, 200, confirmed.text);
  return confirmed;
}

test('an email address confirmed with the emailed code', simulated(needsAny(...VERIFYING)), async () => {
  const buyer = email('buyer');
  refused(await api('/email-verifications', { body: { email: 'not an address', language: 'en' }, record: 'email-verification/verification-send.invalid-email' }), 400, 'INVALID_EMAIL');
  const sent = await api('/email-verifications', { body: { email: buyer.toUpperCase(), language: 'en' }, record: 'email-verification/verification-send.sent' });
  assert.deepEqual([sent.status, sent.json], [200, { email: buyer }]);
  const message = await emailTo(buyer, (subject) => /[A-HJ-NP-Z2-9]{6}$/.test(subject));
  const code = message.subject.slice(-6);
  refused(await api('/email-verifications/confirm', { body: { email: buyer, code: 'ZZZZZZ' }, record: 'email-verification/verification-confirm.invalid-code' }), 400, 'INVALID_CODE');
  const confirmed = await api('/email-verifications/confirm', { body: { email: buyer, code }, record: 'email-verification/verification-confirm.confirmed' });
  assert.deepEqual([confirmed.status, confirmed.json.email], [200, buyer]);
  verificationToken = confirmed.json.verificationToken;
  assert.match(verificationToken, /^[A-Za-z0-9_-]+\.\d{10}\.[A-Za-z0-9_-]{43}$/);
  assert.ok(!verificationToken.includes(buyer), 'the token is not the plain address');
  const minutes = (Date.parse(confirmed.json.expiresAt) - Date.now()) / 60_000;
  assert.ok(minutes > 28 && minutes <= 30, `the token lasts 30 minutes, not ${minutes}`);
  const setCookie = confirmed.headers.get('set-cookie') ?? '';
  verifiedCookie = setCookie.split(';')[0];
  assert.equal(verifiedCookie.slice(verifiedCookie.indexOf('=') + 1), verificationToken, 'the cookie holds the same token');
  assert.match(setCookie, /HttpOnly/i);
});

let cardCode = '';
test('a gift card bought, paid, looked up by its holder and used up at the desk with a staff bearer token', simulated(needs('giftCards')), async () => {
  const options = await api('/gift-cards/options?language=en', { record: 'gift-cards/gift-card-options.en' });
  assert.equal(options.status, 200);
  assert.ok(options.json.amounts.length > 0);
  assert.ok(options.json.items.some((item: Json) => item.itemSlug === ITEM));
  const buyer = { name: 'Alex Buyer', email: email('buyer') };
  const recipient = { name: 'Jo Recipient', email: email('recipient') };
  const amount = options.json.amounts[0].amount as number;
  const purchase = { language: 'en', gift: { kind: 'amount', amount }, buyer, recipient, message: 'Enjoy' };
  refused(await api('/gift-cards/purchases', { body: purchase, record: 'gift-cards/gift-card-purchase.not-verified' }), 403, 'EMAIL_NOT_VERIFIED');
  // Neither a plain address nor a forged token confirms anything.
  const cookieName = verifiedCookie.slice(0, verifiedCookie.indexOf('='));
  refused(await api('/gift-cards/purchases', { body: purchase, cookie: `${cookieName}=${encodeURIComponent(buyer.email)}` }), 403, 'EMAIL_NOT_VERIFIED');
  const [address, , mac] = verificationToken.split('.');
  refused(await api('/gift-cards/purchases', { body: { ...purchase, verificationToken: `${address}.${Math.floor(Date.now() / 1000) + 600}.${mac}` } }), 403, 'EMAIL_NOT_VERIFIED');
  refused(await api('/gift-cards/purchases', { body: { ...purchase, buyer: { ...buyer, email: email('someone-else') }, verificationToken } }), 403, 'EMAIL_NOT_VERIFIED');
  const bought = await api('/gift-cards/purchases', { body: purchase, cookie: verifiedCookie, record: 'gift-cards/gift-card-purchase.amount' });
  assert.equal(bought.status, 201, bought.text);
  assert.equal(bought.json.payment.kind, 'simulated');
  const { id: purchaseId, token: purchaseToken } = bought.json.purchase;
  const pending = await api(`/gift-cards/purchases/${purchaseId}?token=${purchaseToken}&language=en`, { record: 'gift-cards/gift-card-purchase-get.pending' });
  assert.deepEqual([pending.status, pending.json.status, pending.json.cards], [200, 'pending', []]);
  const ends = (Date.parse(pending.json.expiresAt) - Date.now()) / 3_600_000;
  assert.ok(ends > 23.9 && ends <= 24, `the checkout ends in 24 hours, not ${ends}`);
  refused(await api(`/gift-cards/purchases/${purchaseId}?token=not-the-token`, { record: 'gift-cards/gift-card-purchase-get.not-found' }), 404, 'NOT_FOUND');
  refused(await api(`/gift-cards/purchases/${purchaseId}`), 400, 'MISSING_TOKEN');
  await paid(bought.json.payment.id);
  cardCode = CODE.exec((await emailTo(recipient.email)).html)?.[0] ?? '';
  assert.match(cardCode, CODE);
  const done = await api(`/gift-cards/purchases/${purchaseId}?token=${purchaseToken}&language=en`, { record: 'gift-cards/gift-card-purchase-get.paid' });
  assert.deepEqual([done.json.status, done.json.cards.map((issued: Json) => issued.code)], ['paid', [cardCode]]);

  const card = await api(`/gift-cards/${cardCode.toLowerCase()}?language=en`, { record: 'gift-cards/gift-card-get.issued' });
  assert.equal(card.status, 200, card.text);
  assert.deepEqual([card.json.code, card.json.kind, card.json.status, card.json.value.amount, card.json.balance.amount, card.json.sessionsLeft],
    [cardCode, 'amount', 'issued', amount, amount, 1]);
  assert.equal(card.json.recipientName, undefined, 'the holder\'s view does not say for whom');
  refused(await api('/gift-cards/ZZZZ-ZZZZ-ZZZZ', { record: 'gift-cards/gift-card-get.not-found' }), 404, 'NOT_FOUND');

  const staff = await signIn('staff');
  refused(await api(`/staff/gift-cards/${cardCode}`), 401, 'UNAUTHORIZED');
  const desk = await api(`/staff/gift-cards/${cardCode}`, { bearer: staff, record: 'gift-cards/staff-gift-card-get.desk' });
  assert.deepEqual([desk.json.recipientName, desk.json.senderName, desk.json.issuedBy], [recipient.name, buyer.name, 'payment']);
  refused(await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: {}, record: 'gift-cards/staff-gift-card-redeem.unauthorized' }), 401, 'UNAUTHORIZED');
  // Part of an amount card's balance, never more than is left; without an amount, all that is left.
  refused(await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: { amount: 0 }, bearer: staff, record: 'gift-cards/staff-gift-card-redeem.invalid-amount' }), 400, 'INVALID_AMOUNT');
  const part = await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: { amount: 1000, language: 'en' }, bearer: staff, record: 'gift-cards/staff-gift-card-redeem.part' });
  assert.equal(part.status, 200, part.text);
  assert.deepEqual([part.json.fullyRedeemed, part.json.sessionsLeft, part.json.taken.amount, part.json.balance.amount], [false, 1, 1000, amount - 1000]);
  refused(await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: { amount }, bearer: staff, record: 'gift-cards/staff-gift-card-redeem.insufficient-balance' }), 409, 'INSUFFICIENT_BALANCE');
  assert.deepEqual([(await api(`/gift-cards/${cardCode}`)).json.balance.amount, (await api(`/gift-cards/${cardCode}`)).json.status], [amount - 1000, 'issued']);
  const used = await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: { language: 'en' }, bearer: staff, record: 'gift-cards/staff-gift-card-redeem.used-up' });
  assert.deepEqual([used.json.code, used.json.sessionsUsed, used.json.sessionsTotal, used.json.sessionsLeft, used.json.fullyRedeemed, used.json.taken.amount, used.json.balance.amount],
    [cardCode, 1, 1, 0, true, amount - 1000, 0]);
  refused(await api(`/staff/gift-cards/${cardCode}/redemptions`, { body: {}, bearer: staff, record: 'gift-cards/staff-gift-card-redeem.redeemed' }), 409, 'REDEEMED');
  assert.equal((await api(`/gift-cards/${cardCode}`)).json.status, 'redeemed');

  // From an app: the verification token instead of the cookie, and the payment sheet (simulated while the site is not live).
  const friend = { name: 'Kim Friend', email: email('friend') };
  const fromApp = { ...purchase, recipient: friend, verificationToken, payment: 'sheet', sheetApiVersion: '2020-08-27' };
  refused(await api('/gift-cards/purchases', { body: { ...fromApp, sheetApiVersion: undefined } }), 400, 'MISSING_FIELDS');
  const app = await api('/gift-cards/purchases', { body: fromApp, record: 'gift-cards/gift-card-purchase.app-sheet' });
  assert.equal(app.status, 201, app.text);
  assert.deepEqual([app.json.payment.kind, /^pi_sim_[0-9a-f]{24}$/.test(app.json.payment.id)], ['simulated', true]);
  await paid(app.json.payment.id);
  assert.match((await emailTo(friend.email)).html, CODE, 'the card paid in the sheet is issued');
});

test('a gift card for a service pays the whole deposit: the booking is confirmed with nothing to pay', simulated(needs('booking', 'giftCards')), async () => {
  const buyer = { name: 'Alex Buyer', email: email('buyer') };
  const recipient = { name: 'Jo Recipient', email: email('treat') };
  const bought = await api('/gift-cards/purchases', { body: { language: 'en', gift: { kind: 'item', itemSlug: ITEM, minutes: 60 }, buyer, recipient }, cookie: verifiedCookie });
  assert.equal(bought.status, 201, bought.text);
  await paid(bought.json.payment.id);
  const code = CODE.exec((await emailTo(recipient.email)).html)?.[0] ?? '';
  const { date, time } = await freeTime(3);
  // With nothing to pay, the customer's address must be confirmed: verificationToken.
  const unconfirmed = await api('/bookings', { body: { ...customer('treat'), lines: [line()], date, time, giftCardCode: code }, unconfirmed: true, record: 'reservations/booking-create.email-not-verified' });
  refused(unconfirmed, 403, 'EMAIL_NOT_VERIFIED');
  refused(await api('/bookings', { body: { ...customer('treat'), lines: [line()], date, time, giftCardCode: code, verificationToken: await tokenFor(email('someone-else')) } }), 403, 'EMAIL_NOT_VERIFIED');
  const made = await api('/bookings', { body: { ...customer('treat'), lines: [line()], date, time, giftCardCode: code }, record: 'reservations/booking-create.gift-card' });
  assert.equal(made.status, 201, made.text);
  assert.deepEqual([made.json.status, made.json.payment], ['confirmed', null]);
  const booking = await api(`/bookings/${made.json.id}?token=${made.json.token}`);
  assert.deepEqual([booking.json.giftCard.code, booking.json.giftCard.value.amount, booking.json.deposit.amount], [code, PRICE, 0]);
});

test('the promotions on now, with each pack priced, and a pack bought', simulated(needs('promotions')), async () => {
  const admin = await signIn('admin');
  const created = await site('/api/promotions', admin, {
    title: { en: 'Five sessions', es: 'Cinco sesiones' }, conditions: { en: 'Five sessions, to be used within a year.' }, itemSlugs: [ITEM],
    packSize: 5, discountPercent: 10,
  });
  assert.equal(created.status, 201, created.text);
  assert.equal((await site(`/api/promotions/${created.json.id}`, admin, { active: true }, 'PATCH')).status, 200);
  const shown = OTHER === 'es' ? 'es' : 'en';
  const promotions = await api(`/promotions?language=${shown}`, { record: 'promotions/promotions-list.active' });
  const promotion = promotions.json.promotions.find((entry: Json) => entry.id === created.json.id);
  assert.equal(promotion.title, shown === 'es' ? 'Cinco sesiones' : 'Five sessions');
  const hour = promotion.items[0].options.find((option: Json) => option.minutes === 60);
  assert.equal(hour.single.amount, 5 * PRICE);
  // The pack's price is the promotion's discount on the single sessions, as the promotions component rounds it.
  assert.ok(hour.pack.amount < hour.single.amount && Math.abs(hour.pack.amount - (5 * PRICE * 90) / 100) <= 100, String(hour.pack.amount));
  // A pack is bought by a confirmed address, confirmed in the gift card test.
  if (!verifiedCookie) return;
  const pack = await api('/gift-cards/purchases', {
    body: { language: 'en', gift: { kind: 'pack', promotionId: created.json.id, itemSlug: ITEM, minutes: 60 }, buyer: { name: 'Alex Buyer', email: email('buyer') } },
    cookie: verifiedCookie, record: 'gift-cards/gift-card-purchase.pack',
  });
  assert.equal(pack.status, 201, pack.text);
  refused(await api('/gift-cards/purchases', { body: { gift: { kind: 'pack', promotionId: '000000000000000000000000', itemSlug: ITEM, minutes: 60 }, buyer: { name: 'Alex Buyer', email: email('buyer') } }, cookie: verifiedCookie }), 404, 'NOT_FOUND');
});

test('the wallet of a confirmed address: its bookings, cards, purchases and member codes, each as its own route answers it', simulated(needsAny(...VERIFYING)), async () => {
  const address = email('wallet');
  refused(await api('/wallet', { body: { language: 'en' } }), 400, 'MISSING_FIELDS');
  const confirmed = await confirmAddress(address);
  const token = confirmed.json.verificationToken as string;
  const [encoded, , mac] = token.split('.');
  refused(await api('/wallet', { body: { verificationToken: `${encoded}.${Math.floor(Date.now() / 1000) + 600}.${mac}` }, record: 'shop/wallet-import.not-verified' }), 403, 'EMAIL_NOT_VERIFIED');
  const empty = await api('/wallet', { body: { verificationToken: token } });
  assert.deepEqual(empty.json, { bookings: [], giftCards: [], giftCardPurchases: [], members: [] }, 'nothing yet');

  let booking: Json | null = null;
  if (on.booking) {
    const { date, time } = await freeTime(5);
    const made = await api('/bookings', { body: { ...customer('wallet'), email: address.toUpperCase(), lines: [line()], date, time } });
    assert.equal(made.status, 201, made.text);
    booking = made.json;
  }
  let bought: Json | null = null;
  let given = '';
  if (on.giftCards) {
    const friend = email('wallet-friend');
    const purchase = await api('/gift-cards/purchases', {
      body: { language: 'en', gift: { kind: 'amount', amount: 5000 }, buyer: { name: 'Wren Wallet', email: address }, recipient: { name: 'Fay Friend', email: friend }, verificationToken: token },
    });
    assert.equal(purchase.status, 201, purchase.text);
    bought = purchase.json;
    await paid(purchase.json.payment.id);
    given = CODE.exec((await emailTo(friend)).html)?.[0] ?? '';
  }
  let member = '';
  if (on.memberPricing) {
    const admin = await signIn('admin');
    const plan = await site('/api/member-pricing/plans', admin, {
      title: { en: 'Neighbours' }, conditions: { en: 'For neighbours' }, mode: 'discount', discountPercent: 10, allItems: true, itemSlugs: [], categorySlugs: [],
      validity: { amount: 1, unit: 'year' },
    });
    assert.equal((await site(`/api/member-pricing/plans/${plan.json.id}`, admin, { active: true }, 'PATCH')).status, 200);
    const session = await site('/api/member-pricing/sessions', admin, { planId: plan.json.id, language: 'en' });
    assert.equal((await site(`/api/member-pricing/sessions/${session.json.sessionId}`, admin, { name: 'Wren Wallet', email: address, language: 'en' })).status, 200);
    member = (await site(`/api/member-pricing/sessions/${session.json.sessionId}/approve`, admin, {})).json.code;
  }

  const wallet = await api('/wallet', { body: { verificationToken: token, language: 'en' }, record: 'shop/wallet-import.items' });
  assert.equal(wallet.status, 200, wallet.text);
  // Each snapshot is the item's own route's answer, as its text, and each item's end is read from it.
  if (booking) {
    assert.deepEqual(wallet.json.bookings.map((item: Json) => [item.id, item.secret]), [[booking.id, booking.token]]);
    const own = await api(`/bookings/${booking.id}?token=${booking.token}&language=en`);
    assert.equal(wallet.json.bookings[0].snapshot, own.text);
    assert.equal(wallet.json.bookings[0].expiresAt, own.json.endsAt);
  }
  if (bought) {
    assert.deepEqual(wallet.json.giftCardPurchases.map((item: Json) => [item.id, item.secret]), [[bought.purchase.id, bought.purchase.token]]);
    const own = await api(`/gift-cards/purchases/${bought.purchase.id}?token=${bought.purchase.token}&language=en`);
    assert.equal(wallet.json.giftCardPurchases[0].snapshot, own.text);
    assert.equal(wallet.json.giftCardPurchases[0].expiresAt, own.json.cards[0].expiresAt, 'a paid purchase ends with its card');
    assert.deepEqual(wallet.json.giftCards.map((item: Json) => [item.id, item.secret]), [[given, given]], 'the card the address bought');
    const card = await api(`/gift-cards/${given}?language=en`);
    assert.equal(wallet.json.giftCards[0].snapshot, card.text);
    assert.equal(wallet.json.giftCards[0].expiresAt, card.json.expiresAt);
  }
  if (member) {
    assert.deepEqual(wallet.json.members.map((item: Json) => [item.id, item.secret]), [[member, member]]);
    const own = await api(`/members/${member}?language=en`);
    assert.equal(wallet.json.members[0].snapshot, own.text);
    assert.equal(wallet.json.members[0].expiresAt, own.json.expiresAt);
  }
});

test('the routes of the features the shop leaves out answer NOT_OFFERED', {
  skip: !SHOP ? 'SHOP_URL is not set' : Object.values(on).every(Boolean) ? 'the shop offers every feature' : false,
}, async () => {
  if (!on.booking) {
    refused(await api(`/availability/days?month=${FIRST.slice(0, 7)}`), 404, 'NOT_OFFERED');
    refused(await api(`/availability?date=${FIRST}&minutes=60`), 404, 'NOT_OFFERED');
    refused(await api('/bookings/quote', { body: { lines: [line()] } }), 404, 'NOT_OFFERED');
    refused(await api('/bookings', { body: { ...customer('off'), lines: [line()], date: FIRST, time: '10:00' } }), 404, 'NOT_OFFERED');
    refused(await api('/bookings/b1?token=t1'), 404, 'NOT_OFFERED');
    refused(await api('/bookings/b1/cancel', { body: { token: 't1' } }), 404, 'NOT_OFFERED');
  }
  if (!on.giftCards) refused(await api('/gift-cards/options'), 404, 'NOT_OFFERED');
  if (!on.giftCards && !on.promotions) refused(await api('/gift-cards/ZZZZ-ZZZZ-ZZZZ'), 404, 'NOT_OFFERED');
  if (!VERIFYING.some((feature) => on[feature])) {
    refused(await api('/email-verifications', { body: { email: email('off') } }), 404, 'NOT_OFFERED');
    refused(await api('/wallet', { body: { verificationToken: 'none' } }), 404, 'NOT_OFFERED');
  }
  if (!on.promotions) refused(await api('/promotions'), 404, 'NOT_OFFERED');
  if (!on.memberPricing) refused(await api('/members/ZZZZ-ZZZZ-ZZZZ'), 404, 'NOT_OFFERED');
  if (!on.booking && !on.giftCards && !on.promotions) refused(await api('/payments/cs_sim_000000000000000000000000/simulate', { body: { action: 'pay' } }), 404, 'NOT_SIMULATED');
});

after(() => {
  if (FIXTURES && recorded.size) writeFixtures(FIXTURES);
});

// Fixed values for what changes from one run to the next or names the server: ids, secrets, codes, PINs, the shop's address
// and the run's mark in email addresses; and the times that depend on when the test ran, moved to 26 November 2026 at
// 10:00 UTC.
function writeFixtures(folder: string) {
  const today = Date.parse(`${ymd(Date.now())}T00:00:00Z`);
  const shift = today - Date.parse('2026-11-26T00:00:00Z');
  const counters = new Map<string, number>();
  const replaced = new Map<string, string>();
  const fixed = (kind: string, value: string, make: (n: number) => string) => {
    if (!replaced.has(value)) {
      const next = (counters.get(kind) ?? 0) + 1;
      counters.set(kind, next);
      replaced.set(value, make(next));
    }
    return replaced.get(value) as string;
  };
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const codeOf = (n: number) => `TEST-CODE-${ALPHABET[Math.floor(n / 32) % 32]}${ALPHABET[n % 32]}AB`;
  const rules: Array<[RegExp, string, (n: number) => string]> = [
    // A device's mark: its id and its signature.
    [/(?<![A-Za-z0-9_.-])[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_.-])/g, 'device', (n) => `${String(n).padStart(22, 'D')}.${String(n).padStart(43, 'M')}`],
    [/cs_sim_[0-9a-f]{24}/g, 'checkout', (n) => `cs_sim_${String(n).padStart(24, '0')}`],
    [/pi_sim_[0-9a-f]{24}/g, 'sheet', (n) => `pi_sim_${String(n).padStart(24, '0')}`],
    // An email verification's token: the address, its end and its signature.
    [/(?<![A-Za-z0-9_-])[A-Za-z0-9_-]{8,}\.\d{10}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g, 'verification',
      (n) => `${Buffer.from('buyer@example.com').toString('base64url')}.1795601800.${String(n).padStart(43, 'V')}`],
    [/(?<![0-9a-z_])[0-9a-f]{24}(?![0-9a-f])/g, 'id', (n) => `6a1f${String(n).padStart(20, '0')}`],
    [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'secret', (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`],
    [/(?<![A-Za-z0-9_.-])\d{10}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g, 'session', (n) => `1795600000.${String(n).padStart(43, 'A')}`],
    [/\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b/g, 'code', codeOf],
  ];
  const now = (value: string) => {
    const at = new Date(Date.parse(value) - shift);
    return `${at.toISOString().slice(0, 10)}T10:00:00.000Z`;
  };
  const NOW_FIELDS = new Set(['issuedAt', 'expiresAt', 'updatedAt', 'redeemedAt', 'at']);
  // A wallet's booking ends when the booking does, on a fixed day; a snapshot is JSON text, cleaned as an answer is.
  const clean = (value: unknown, key = '', booked = false): unknown => {
    if (Array.isArray(value)) return value.map((item) => clean(item, '', booked || key === 'bookings'));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, clean(item, name, booked)]));
    if (typeof value !== 'string') return value;
    if (key === 'snapshot') return JSON.stringify(clean(JSON.parse(value)));
    if (NOW_FIELDS.has(key) && !booked && /^\d{4}-\d{2}-\d{2}T/.test(value)) return now(value);
    if (key === 'earliestDate') return ymd(Date.parse(`${value}T12:00:00Z`) - shift);
    let text = value.split(`-${RUN}@`).join('@').split(`-${RUN.toUpperCase()}@`).join('@').split(SHOP).join('https://www.example.com')
      .replace(`@${new URL(SHOP).hostname}\r\n`, '@www.example.com\r\n');
    for (const [pattern, kind, make] of rules) text = text.replace(pattern, (match) => fixed(kind, match, make));
    // A code in lower case, as a request's path or member code gives it, takes the replacement of the same code in upper case.
    if (key === 'path' || key === 'memberCode') text = text.replace(/\b[a-hj-np-z2-9]{4}-[a-hj-np-z2-9]{4}-[a-hj-np-z2-9]{4}\b/g, (match) => fixed('code', match.toUpperCase(), codeOf).toLowerCase());
    return text.replace(/DTSTAMP:\d{8}T\d{6}Z/, 'DTSTAMP:20261126T100000Z');
  };
  for (const name of [...recorded.keys()].sort()) {
    const exchange = clean(recorded.get(name)) as Exchange;
    if (name === 'email-verification/verification-confirm.confirmed') (exchange.request.body as Json).code = 'K7QM4X';
    if (name.startsWith('staff-access/') && (exchange.request.body as Json)?.pin) (exchange.request.body as Json).pin = name.endsWith('invalid-pin') ? '975310' : '246813';
    const [owner, file] = name.split('/');
    mkdirSync(join(folder, owner), { recursive: true });
    writeFileSync(join(folder, owner, `${file}.json`), `${JSON.stringify(exchange, null, 2)}\n`);
  }
  console.log(`${recorded.size} fixtures written to ${folder}`);
}
