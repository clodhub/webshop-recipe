// Who may call each staff, admin and simulated-only route, end to end, over HTTP, against a running copy of the shop:
//   SHOP_URL=http://localhost:3130 ADMIN_PIN=... STAFF_PIN=... node --test tests/access.e2e.test.ts
// Every staff and admin route of the website and of the shop API v1 is called without credentials, with forged and altered
// sessions, and with the staff session where the admin's is needed, and must refuse; with the role it needs it must not
// refuse for want of a session (the requests name nothing that exists, so nothing changes). On a live shop the routes that
// exist only while the site is simulated must refuse, and the payment webhook must refuse events signed with the simulated
// secret. The last tests check what 0.2.0 adds: no change from another site's page with a staff cookie, a signed device mark,
// and PIN tries counted by the address the host wrote (an IPv6 address by its /64). GET /api/v1/shop says which features the
// shop offers, and GET /api/files whether it keeps files; the routes of the others are skipped. Without SHOP_URL the file is
// skipped; without the PINs the tests that sign in are.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

const SHOP = (process.env.SHOP_URL ?? '').replace(/\/+$/, '');
const ADMIN_PIN = process.env.ADMIN_PIN ?? '';
const STAFF_PIN = process.env.STAFF_PIN ?? '';
const SIMULATED_SECRET = 'whsec_simulated';
// A code, ids and a file name of the right shape that name nothing in the shop.
const NO_CODE = 'ZZZZ-ZZZZ-ZZZZ';
const NO_ID = 'nothing-here';
const NO_FILE = 'nothing-here-000000.png';
const NO_CHECKOUT = 'cs_sim_000000000000000000000000';

type Role = 'admin' | 'staff';
type Json = Record<string, any>;
type Answer = { status: number; json: Json; text: string; headers: Headers };
type Credentials = { cookie?: string; bearer?: string; headers?: Record<string, string> };
type Route = { label: string; method: string; path: string; body?: unknown; role: Role; api: boolean; needs: (on: Json) => boolean };

const shop: Json | null = SHOP ? await (await fetch(`${SHOP}/api/v1/shop`)).json() : null;
// The shop keeps files when its files routes exist: GET /api/files answers 404 only without the files slot.
const on: Json = { ...shop?.features, files: SHOP ? (await fetch(`${SHOP}/api/files`)).status !== 404 : false };
const live = shop?.live === true;
const reachable = SHOP ? false : 'SHOP_URL is not set';
const ready = reachable || (!ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false);

async function call(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } & Credentials = {}): Promise<Answer> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = { ...init.headers };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.cookie) headers.cookie = init.cookie;
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  const response = await fetch(`${SHOP}${path}`, {
    method, headers, body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body), redirect: 'manual',
  });
  const text = await response.text();
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status, json, text, headers: response.headers };
}

const giftDesk = (features: Json) => Boolean(features.giftCards || features.promotions);
const members = (features: Json) => Boolean(features.memberPricing);
const promotions = (features: Json) => Boolean(features.promotions);
const files = (features: Json) => Boolean(features.files);
const always = () => true;

const website = (role: Role, method: string, path: string, needs: (features: Json) => boolean, body?: unknown): Route =>
  ({ label: `${method} ${path}`, method, path, body, role, api: false, needs });
const v1 = (role: Role, method: string, path: string, needs: (features: Json) => boolean, body?: unknown): Route =>
  ({ label: `${method} /api/v1${path}`, method, path: `/api/v1${path}`, body, role, api: true, needs });

// Every route that needs a staff or admin session. The bodies are valid enough to pass the session check and name nothing
// that exists, so with the role the request fails later (400 or 404) and changes nothing.
const ROUTES: Route[] = [
  website('staff', 'GET', `/api/gift-cards/lookup?code=${NO_CODE}`, giftDesk),
  website('staff', 'POST', '/api/gift-cards/redeem', giftDesk, { code: NO_CODE }),
  website('admin', 'POST', '/api/gift-cards/admin-create', giftDesk, {}),
  website('staff', 'GET', `/api/member-pricing/members/${NO_CODE}`, members),
  website('admin', 'DELETE', `/api/member-pricing/members/${NO_CODE}`, members),
  website('admin', 'POST', `/api/member-pricing/members/${NO_CODE}/resend`, members, {}),
  website('admin', 'POST', `/api/member-pricing/members/${NO_CODE}/revoke`, members, {}),
  website('admin', 'GET', '/api/member-pricing/plans', members),
  website('admin', 'POST', '/api/member-pricing/plans', members, {}),
  website('admin', 'PUT', `/api/member-pricing/plans/${NO_ID}`, members, {}),
  website('admin', 'PATCH', `/api/member-pricing/plans/${NO_ID}`, members, { active: true }),
  website('admin', 'DELETE', `/api/member-pricing/plans/${NO_ID}`, members),
  website('admin', 'POST', `/api/member-pricing/plans/${NO_ID}/resend`, members, {}),
  website('admin', 'POST', '/api/member-pricing/sessions', members, { planId: NO_ID }),
  website('admin', 'POST', `/api/member-pricing/sessions/${NO_ID}/approve`, members, {}),
  website('admin', 'GET', '/api/promotions?all=true', promotions),
  website('admin', 'POST', '/api/promotions', promotions, {}),
  website('admin', 'PUT', `/api/promotions/${NO_ID}`, promotions, {}),
  website('admin', 'PATCH', `/api/promotions/${NO_ID}`, promotions, { active: true }),
  website('admin', 'DELETE', `/api/promotions/${NO_ID}`, promotions),
  website('admin', 'POST', '/api/promotions/preview', promotions, {}),
  website('admin', 'PUT', '/api/schedule', always, { schedule: NO_ID }),
  website('admin', 'GET', '/api/admin/outbox', always),
  website('staff', 'GET', '/api/files', files),
  website('staff', 'POST', '/api/files', files, {}),
  website('staff', 'DELETE', `/api/files/${NO_FILE}`, files),
  website('admin', 'GET', '/api/files/export', files),
  website('admin', 'GET', '/api/files/import', files),
  website('admin', 'POST', '/api/files/import', files, ''),
  v1('staff', 'GET', `/staff/gift-cards/${NO_CODE}`, giftDesk),
  v1('staff', 'POST', `/staff/gift-cards/${NO_CODE}/redemptions`, giftDesk, {}),
  v1('staff', 'GET', `/staff/members/${NO_CODE}`, members),
  v1('admin', 'PUT', '/staff/schedule', always, { schedule: NO_ID }),
];

const skipOf = (route: Route, needsSession: boolean) =>
  (needsSession ? ready : reachable) || (route.needs(on) ? false : 'the feature is not offered');

// A refusal for want of a session: 401 from a website route; from the shop API 401 with a Bearer challenge without a
// session and 403 FORBIDDEN with a staff session where the admin's is needed.
function refusedFor(answer: Answer, route: Route, expected: 401 | 403, what: string) {
  assert.equal(answer.status, expected, `${route.label} ${what}: ${answer.status} ${answer.text}`);
  if (route.api) {
    assert.equal(answer.json.error?.code, expected === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', `${route.label} ${what}: ${answer.text}`);
    if (expected === 401) assert.equal(answer.headers.get('www-authenticate'), 'Bearer', `${route.label} ${what}: the Bearer challenge`);
  } else {
    assert.equal(answer.json.error, 'UNAUTHORIZED', `${route.label} ${what}: ${answer.text}`);
  }
}

const sent = (route: Route, credentials: Credentials = {}) => call(route.path, { method: route.method, body: route.body, ...credentials });

const cookieOf = (headers: Headers) => headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');

type Session = { cookie: string; cookieName: string; token: string };
const sessions = new Map<Role, Session>();

// A browser's session (the cookie of POST /api/admin/login) and an app's (the token of POST /api/v1/staff/sessions).
async function session(role: Role): Promise<Session> {
  const kept = sessions.get(role);
  if (kept) return kept;
  const pin = role === 'admin' ? ADMIN_PIN : STAFF_PIN;
  const browser = await call('/api/admin/login', { body: { role, pin } });
  assert.equal(browser.status, 200, `${role} sign-in on the website: ${browser.text}`);
  const cookie = cookieOf(browser.headers);
  const app = await call('/api/v1/staff/sessions', { body: { role, pin } });
  assert.equal(app.status, 201, `${role} sign-in on the shop API: ${app.text}`);
  const made = { cookie, cookieName: cookie.split('=')[0], token: app.json.token as string };
  sessions.set(role, made);
  return made;
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

// A token of the right shape whose signature is anyone's guess, and a real one whose end was moved a day later.
const FORGED = `${Math.floor(Date.now() / 1000) + 3600}.${'A'.repeat(43)}`;
const prolonged = (token: string) => {
  const [expires, signature] = token.split('.');
  return `${Number(expires) + 86_400}.${signature}`;
};

for (const route of ROUTES) {
  test(`${route.label} refuses a request without a session`, { skip: skipOf(route, false) }, async () => {
    refusedFor(await sent(route), route, 401, 'without a session');
  });

  test(`${route.label} refuses forged and altered sessions`, { skip: skipOf(route, true) }, async () => {
    const own = await session(route.role);
    refusedFor(await sent(route, { bearer: FORGED }), route, 401, 'with a forged bearer token');
    refusedFor(await sent(route, { cookie: `${own.cookieName}=${encodeURIComponent(FORGED)}` }), route, 401, 'with a forged cookie');
    refusedFor(await sent(route, { bearer: prolonged(own.token) }), route, 401, 'with a token whose end was moved');
    refusedFor(await sent(route, { bearer: `${own.token}x` }), route, 401, 'with a token one character longer');
  });

  if (route.role === 'admin') {
    test(`${route.label} refuses the staff session`, { skip: skipOf(route, true) }, async () => {
      const staff = await session('staff');
      const admin = await session('admin');
      const expected = route.api ? 403 : 401;
      refusedFor(await sent(route, { cookie: staff.cookie }), route, expected, "with the staff's cookie");
      refusedFor(await sent(route, { bearer: staff.token }), route, expected, "with the staff's bearer token");
      // The staff's signed session under the admin's cookie name: a session is signed for its role, so it opens nothing else.
      refusedFor(await sent(route, { cookie: `${admin.cookieName}=${encodeURIComponent(staff.token)}` }), route, 401, "with the staff's session in the admin's cookie");
    });
  }

  test(`${route.label} lets the ${route.role} session through`, { skip: skipOf(route, true) }, async () => {
    const own = await session(route.role);
    const holders: Array<[string, Credentials]> = [[`the ${route.role}'s bearer token`, { bearer: own.token }], [`the ${route.role}'s cookie`, { cookie: own.cookie }]];
    if (route.role === 'staff') holders.push(["the admin's bearer token", { bearer: (await session('admin')).token }]);
    for (const [what, credentials] of holders) {
      const answer = await sent(route, credentials);
      assert.ok(![401, 403].includes(answer.status), `${route.label} with ${what}: ${answer.status} ${answer.text}`);
      assert.ok(answer.status < 500, `${route.label} with ${what}: ${answer.status} ${answer.text}`);
    }
  });
}

test('the session route answers who is signed in, and only that', { skip: ready }, async () => {
  assert.deepEqual((await call('/api/admin/session')).json, { role: null });
  assert.deepEqual((await call('/api/admin/session', { bearer: FORGED })).json, { role: null });
  assert.deepEqual((await call('/api/admin/session', { cookie: (await session('staff')).cookie })).json, { role: 'staff' });
  assert.deepEqual((await call('/api/admin/session', { bearer: (await session('admin')).token })).json, { role: 'admin' });
});

test('sessions are HttpOnly, SameSite=Lax cookies for the whole site', { skip: ready }, async () => {
  const answer = await call('/api/admin/login', { body: { role: 'staff', pin: STAFF_PIN } });
  assert.equal(answer.status, 200, answer.text);
  const [line] = answer.headers.getSetCookie();
  assert.match(line, /; HttpOnly/i);
  assert.match(line, /; SameSite=Lax/i);
  assert.match(line, /; Path=\/(;|$)/);
  if (SHOP.startsWith('https://')) assert.match(line, /; Secure/i);
});

// What the 0.2.0 protections add: a staff cookie opens no change asked from another site's page, a device that signed in keeps a
// signed mark of it, and wrong PINs are counted by the address the host wrote, an IPv6 address by its /64.
for (const route of ROUTES.filter((entry) => entry.method !== 'GET')) {
  test(`${route.label} refuses a staff cookie sent from another site's page`, { skip: skipOf(route, true) }, async () => {
    const own = await session(route.role);
    refusedFor(await sent(route, { cookie: own.cookie, headers: { 'sec-fetch-site': 'cross-site' } }), route, 401, 'with the cookie from another site');
    refusedFor(await sent(route, { cookie: own.cookie, headers: { 'sec-fetch-site': 'same-site' } }), route, 401, 'with the cookie from another subdomain');
    refusedFor(await sent(route, { cookie: own.cookie, headers: { origin: 'https://elsewhere.example' } }), route, 401, 'with the cookie and a foreign Origin');
    const page = await sent(route, { cookie: own.cookie, headers: { 'sec-fetch-site': 'same-origin', origin: SHOP } });
    assert.ok(![401, 403].includes(page.status), `${route.label} from the shop's own page: ${page.status} ${page.text}`);
    const app = await sent(route, { bearer: own.token, headers: { 'sec-fetch-site': 'cross-site' } });
    assert.ok(![401, 403].includes(app.status), `${route.label} with the bearer token: ${app.status} ${app.text}`);
  });
}

test("a sign-in gives the device a signed mark, as an HttpOnly cookie for the shop's /api routes and in the API's answer", { skip: ready }, async () => {
  const browser = await call('/api/admin/login', { body: { role: 'staff', pin: STAFF_PIN } });
  const mark = browser.headers.getSetCookie().find((line) => /^[A-Za-z0-9_]+_device=/.test(line));
  assert.ok(mark, browser.headers.getSetCookie().join(' | '));
  assert.match(mark, /^[A-Za-z0-9_]+_device=[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43};/);
  for (const attribute of [/; HttpOnly/i, /; SameSite=Strict/i, /; Path=\/api(;|$)/, /; Max-Age=34560000/]) assert.match(mark, attribute);
  if (SHOP.startsWith('https://')) assert.match(mark, /; Secure/i);
  const app = await call('/api/v1/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN } });
  assert.match(app.json.device, /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/);
  const again = await call('/api/v1/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN, device: app.json.device } });
  assert.equal(again.json.device, app.json.device, 'a device keeps its mark');
  const forged = await call('/api/v1/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN, device: `${'A'.repeat(22)}.${'B'.repeat(43)}` } });
  assert.notEqual(forged.json.device, `${'A'.repeat(22)}.${'B'.repeat(43)}`, 'a forged mark is replaced, not kept');
});

test('a session has one mark in all, from its sign-in: asking who is signed in gives it no other, nor a copy of it', { skip: ready }, async () => {
  const browser = await call('/api/admin/login', { body: { role: 'staff', pin: STAFF_PIN } });
  const [session, mark] = ['', '_device'].map((end) => browser.headers.getSetCookie().find((line) => new RegExp(`^[A-Za-z0-9_]+${end}=`).test(line) && (end || !/_device=/.test(line)))?.split(';')[0] ?? '');
  assert.ok(session && mark, browser.headers.getSetCookie().join(' | '));
  const copy = await call('/api/admin/session', { cookie: session });
  assert.deepEqual(copy.json, { role: 'staff' });
  assert.deepEqual(copy.headers.getSetCookie(), [], 'a copy of the session without the mark, asking first: no mark');
  assert.deepEqual((await call('/api/admin/session', { cookie: `${session}; ${mark}` })).headers.getSetCookie(), [], 'the device with its mark: no other');
  assert.deepEqual((await call('/api/admin/session')).headers.getSetCookie(), [], 'a request with no session: none');
});

test("a session asking many times at once, also written in the other forms staff-access takes, gets no mark beyond its sign-in's", { skip: ready }, async () => {
  const app = await call('/api/v1/staff/sessions', { body: { role: 'admin', pin: ADMIN_PIN } });
  assert.equal(app.status, 201, app.text);
  // The same session written another way: its end with leading zeros, or other values in the two unused low bits of the
  // signature's last character.
  const token: string = app.json.token;
  const [ends, signature] = token.split('.');
  const last = BASE64URL.indexOf(signature.slice(-1));
  const forms = [token, `0${token}`, `00${token}`, ...[1, 2, 3].map((bits) => `${ends}.${signature.slice(0, -1)}${BASE64URL[(last & ~3) | ((last + bits) & 3)]}`)];
  const answers = await Promise.all(Array.from({ length: 24 }, (_, index) => call('/api/admin/session', { bearer: forms[index % forms.length] })));
  assert.ok(answers.every((answer) => answer.json?.role === 'admin'), answers.map((answer) => `${answer.status} ${answer.json?.role}`).join(' '));
  const marks = answers.flatMap((answer) => answer.headers.getSetCookie()).filter((line) => /^[A-Za-z0-9_]+_device=/.test(line));
  assert.equal(marks.length, 0, `marks given to one session asking 24 times at once, in ${new Set(forms).size} forms: ${marks.length}`);
});

// Only against a shop on this machine, which counts by the last X-Forwarded-For entry (the one its own TLS proxy adds): one served
// here at its own address. A shop made for Netlify or Vercel counts by the header its host writes, which a request here lacks.
const here = (address: string) => /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(address);
const ownMachine = ready || (!here(SHOP) ? 'the shop is not on this machine' : !here(String(shop?.siteAddress ?? '')) ? 'the shop is made for another address than this machine' : false);

test('a burst of wrong PINs from one address keeps only the PINs compared in the shared count: a new device still signs in', { skip: ownMachine }, async () => {
  // A hundred and twenty at once without a mark: five are compared, and the rest, refused by the address's own limit or by the
  // shared count, are not kept. Were they kept, the shared count (thirty an hour) would hold every new device back; the tries
  // overlap enough to show it on MongoDB records.
  const address = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
  const answers = await Promise.all(Array.from({ length: 120 }, (_, attempt) =>
    call('/api/v1/staff/sessions', { body: { role: 'admin', pin: `wrong-burst-${attempt}` }, headers: { 'x-forwarded-for': address } })));
  assert.equal(answers.filter((answer) => answer.status === 401).length, 5, answers.map((answer) => answer.status).join(' '));
  const fresh = await call('/api/v1/staff/sessions', { body: { role: 'admin', pin: ADMIN_PIN }, headers: { 'x-forwarded-for': `203.0.113.${Math.floor(Math.random() * 200) + 20}` } });
  assert.equal(fresh.status, 201, `a device that never signed in, from another address: ${fresh.text}`);
});

test('wrong PINs are counted by the address the host wrote, whatever a client puts before it', { skip: ownMachine }, async () => {
  const address = `198.51.100.${Math.floor(Math.random() * 200) + 20}`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const answer = await call('/api/v1/staff/sessions', { body: { role: 'admin', pin: `wrong-${attempt}` }, headers: { 'x-forwarded-for': address } });
    assert.equal(answer.status, 401, answer.text);
  }
  const forged = await call('/api/v1/staff/sessions', { body: { role: 'admin', pin: ADMIN_PIN }, headers: { 'x-forwarded-for': `203.0.113.77, ${address}` } });
  assert.equal(forged.status, 429, `an entry the client wrote before the proxy's: ${forged.text}`);
});

test('wrong PINs from one IPv6 /64 are counted together', { skip: ownMachine }, async () => {
  const network = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16)}:7`;
  for (let host = 1; host <= 5; host++) {
    const answer = await call('/api/v1/staff/sessions', { body: { role: 'staff', pin: `wrong-${host}` }, headers: { 'x-forwarded-for': `${network}::${host}` } });
    assert.equal(answer.status, 401, answer.text);
  }
  const next = await call('/api/v1/staff/sessions', { body: { role: 'staff', pin: STAFF_PIN }, headers: { 'x-forwarded-for': `${network}:ffff:ffff:ffff:ffff` } });
  assert.equal(next.status, 429, `another address of the /64: ${next.text}`);
});

// The routes that exist while the site is simulated.
const simulatedOnly = { skip: reachable || (!live ? 'the shop is simulated' : false) };

test('a live shop refuses the simulated payment routes', { ...simulatedOnly, skip: simulatedOnly.skip || (on.booking || on.giftCards || on.promotions ? false : 'the shop takes no payments') }, async () => {
  const page = await call('/api/payments/simulate', { body: { id: NO_CHECKOUT, action: 'pay' } });
  assert.deepEqual([page.status, page.json.error], [404, 'NOT_SIMULATED'], page.text);
  const app = await call(`/api/v1/payments/${NO_CHECKOUT}/simulate`, { body: { action: 'pay' } });
  assert.deepEqual([app.status, app.json.error?.code], [404, 'NOT_SIMULATED'], app.text);
  assert.equal((await call(`/simulated-checkout?id=${NO_CHECKOUT}`)).status, 404, 'the simulated payment page');
});

test('a live shop refuses the outbox, even to the admin', { skip: simulatedOnly.skip || ready }, async () => {
  const admin = await session('admin');
  const answer = await call('/api/admin/outbox', { bearer: admin.token });
  assert.deepEqual([answer.status, answer.json.error], [404, 'NOT_FOUND'], answer.text);
  assert.equal((await call('/api/admin/outbox', { cookie: admin.cookie })).status, 404);
  assert.equal((await call('/admin/outbox')).status, 404, 'the outbox page');
});

// An event as the simulated payments sign it: checkout.session.completed for a checkout that names a booking.
function simulatedEvent(): { body: string; signature: string } {
  const created = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: 'evt_sim_security', object: 'event', created, livemode: false, type: 'checkout.session.completed',
    data: { object: { id: NO_CHECKOUT, object: 'checkout.session', amount_total: 1000, currency: 'eur', metadata: { kind: 'reservation', reservationId: NO_ID }, payment_status: 'paid', status: 'complete' } },
  });
  return { body, signature: `t=${created},v1=${createHmac('sha256', SIMULATED_SECRET).update(`${created}.${body}`).digest('hex')}` };
}

test('a live shop refuses payment events signed with the simulated secret', { ...simulatedOnly, skip: simulatedOnly.skip || (on.booking || on.giftCards || on.promotions ? false : 'the shop takes no payments') }, async () => {
  const event = simulatedEvent();
  const answer = await call('/api/payments/webhook', { body: event.body, headers: { 'stripe-signature': event.signature } });
  assert.ok([400, 500].includes(answer.status), `${answer.status} ${answer.text}`);
  assert.ok(['INVALID_SIGNATURE', 'NOT_CONFIGURED'].includes(answer.json.error), answer.text);
});

test('the payment webhook refuses an unsigned event', { skip: reachable || (on.booking || on.giftCards || on.promotions ? false : 'the shop takes no payments') }, async () => {
  const answer = await call('/api/payments/webhook', { body: simulatedEvent().body });
  assert.deepEqual([answer.status, answer.json.error], [400, 'MISSING_SIGNATURE'], answer.text);
  const forged = await call('/api/payments/webhook', { body: simulatedEvent().body, headers: { 'stripe-signature': `t=${Math.floor(Date.now() / 1000)},v1=${'0'.repeat(64)}` } });
  assert.ok([400, 500].includes(forged.status), `${forged.status} ${forged.text}`);
});

test("the owner's calendar feed refuses a wrong token", { skip: reachable || (on.booking ? false : 'the shop takes no bookings') }, async () => {
  assert.equal((await call('/api/calendar/not-the-token-of-this-shop.ics')).status, 404);
  assert.equal((await call('/api/calendar/.ics')).status, 404);
});
