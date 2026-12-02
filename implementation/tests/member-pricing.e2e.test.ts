// Member prices end to end, over HTTP, against a running copy of the shop with member prices on and simulated email:
//   SHOP_URL=http://localhost:3103 ADMIN_PIN=... STAFF_PIN=... [EMAIL_BUSINESS=...] node --test tests/member-pricing.e2e.test.ts
// The service and its category come from the shop's catalogue (the first service with a 60-minute option); its price is read
// from the shop's booking summary when the shop takes bookings. Emails are read from the simulated outbox (/api/admin/outbox);
// EMAIL_BUSINESS, when given, is the server's business address, and the owner's copies are checked too. Without SHOP_URL
// the file is skipped; without the PINs the tests that need them are; while email is live the tests that send it are.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { clientsOf, emptyContact, serviceWith } from './e2e-shop.ts';

const SHOP = process.env.SHOP_URL?.replace(/\/+$/, '');
// The first service with a 60-minute option and its category, and a second service, from the shop's catalogue.
const first = SHOP ? await serviceWith(SHOP, 60) : null;
const ITEM = first?.slug ?? '';
const CATEGORY = first?.categorySlug ?? '';
const SECOND = SHOP ? (await serviceWith(SHOP, 60, (item) => item.slug !== ITEM, 'besides the first')).slug : '';
const ADMIN_PIN = process.env.ADMIN_PIN;
const STAFF_PIN = process.env.STAFF_PIN;
const BUSINESS = process.env.EMAIL_BUSINESS?.trim().toLowerCase() || null;
const RUN = Date.now().toString(36);
const live = { skip: SHOP ? false : 'SHOP_URL is not set' };
const signedIn = { skip: !SHOP ? 'SHOP_URL is not set' : !ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false };
const CODE = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

type Reply = { status: number; json: any; text: string; headers: Headers };
type Mail = { to: string[]; subject: string; html: string; text: string | null };

const clients = clientsOf('member-pricing');

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}): Promise<Reply> {
  const headers: Record<string, string> = clients.headers(clients.next());
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.cookie) headers.cookie = init.cookie;
  const response = await fetch(`${SHOP}${path}`, { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers, body: init.body === undefined ? undefined : JSON.stringify(init.body), redirect: 'manual' });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, text, headers: response.headers };
}

const cookieOf = (headers: Headers) => headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');

async function signIn(role: 'admin' | 'staff'): Promise<string> {
  const answer = await call('/api/admin/login', { body: { role, pin: role === 'admin' ? ADMIN_PIN : STAFF_PIN } });
  assert.equal(answer.status, 200, `${role} sign-in: ${answer.text}`);
  return cookieOf(answer.headers);
}

async function outbox(admin: string): Promise<Mail[]> {
  const answer = await call('/api/admin/outbox', { cookie: admin });
  assert.equal(answer.status, 200, answer.text);
  return answer.json.messages as Mail[];
}

// The newest simulated email to the address that passes the check, waiting a little for it to be sent.
async function mailTo(admin: string, address: string, check: (message: Mail) => boolean = () => true): Promise<Mail> {
  for (let tries = 0; tries < 40; tries++) {
    const found = (await outbox(admin)).find((message) => message.to.includes(address) && check(message));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no email to ${address} as expected`);
}

const mailCount = async (admin: string, address: string) => (await outbox(admin)).filter((message) => message.to.includes(address)).length;

// The owner and the staff signed in, or the test skipped while email is live (approving a member sends real email).
async function owner(context: TestContext): Promise<{ admin: string; staff: string } | null> {
  const admin = await signIn('admin');
  if ((await call('/api/admin/outbox', { cookie: admin })).status === 404) {
    context.skip('email is live: approving a member would send real email');
    return null;
  }
  return { admin, staff: await signIn('staff') };
}

async function plan(admin: string, body: Record<string, unknown>): Promise<string> {
  const created = await call('/api/member-pricing/plans', { cookie: admin, body });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.json.active, false, 'a new plan starts switched off');
  assert.equal((await call(`/api/member-pricing/plans/${created.json.id}`, { method: 'PATCH', cookie: admin, body: { active: true } })).json.active, true);
  return created.json.id as string;
}

// Opens a sign-up for the plan, fills it in as the person would, and approves it; the member's code.
async function member(admin: string, planId: string, name: string, email: string): Promise<string> {
  const opened = await call('/api/member-pricing/sessions', { cookie: admin, body: { planId, language: 'en' } });
  assert.equal(opened.status, 201, opened.text);
  assert.equal((await call(`/api/member-pricing/sessions/${opened.json.sessionId}`, { body: { name, email, language: 'en' } })).status, 200);
  const approved = await call(`/api/member-pricing/sessions/${opened.json.sessionId}/approve`, { method: 'POST', cookie: admin });
  assert.equal(approved.status, 200, approved.text);
  return approved.json.code as string;
}

const friends = (title: string) => ({
  title: { en: `${title} ${RUN}`, es: `${title} es ${RUN}`, fr: `${title} fr ${RUN}`, de: `${title} de ${RUN}` },
  conditions: { en: 'For regular clients.' },
  mode: 'discount',
  discountPercent: 15,
  categorySlugs: [CATEGORY],
  validity: { amount: 6, unit: 'months' },
});

test('the sign-up page, the owner page and the reserve page\'s check answer', live, async () => {
  assert.equal((await call(`/inscribe/${randomUUID()}`)).status, 200);
  assert.equal((await call('/admin/member-pricing')).status, 200);
  assert.equal((await call('/admin/member-pricing?code=ABCD-EFGH-JKMN')).status, 200);
  assert.equal((await call(`/api/member-pricing/sessions/${randomUUID()}`)).status, 404);
  const missing = await call('/api/member-pricing/validate');
  assert.deepEqual([missing.status, missing.json], [400, { valid: false, reason: 'missing_code' }]);
  const unknown = await call('/api/member-pricing/validate?code=ZZZZ-ZZZZ-ZZZZ');
  assert.deepEqual([unknown.status, unknown.json], [200, { valid: false, reason: 'not_found' }]);
});

test('the owner routes refuse anyone who has not signed in as the owner; staff may only look codes up', signedIn, async () => {
  const staff = await signIn('staff');
  for (const [path, method] of [
    ['/api/member-pricing/plans', 'GET'], ['/api/member-pricing/plans', 'POST'], ['/api/member-pricing/plans/x', 'PUT'], ['/api/member-pricing/plans/x', 'PATCH'],
    ['/api/member-pricing/plans/x', 'DELETE'], ['/api/member-pricing/plans/x/resend', 'POST'], ['/api/member-pricing/sessions', 'POST'],
    ['/api/member-pricing/sessions/x/approve', 'POST'], ['/api/member-pricing/members/x', 'DELETE'], ['/api/member-pricing/members/x/revoke', 'POST'],
    ['/api/member-pricing/members/x/resend', 'POST'],
  ] as const) {
    const body = method === 'GET' || method === 'DELETE' ? undefined : {};
    assert.equal((await call(path, { method, body })).status, 401, `${method} ${path}`);
    assert.equal((await call(path, { method, body, cookie: staff })).status, 401, `${method} ${path} as staff`);
  }
  assert.equal((await call('/api/member-pricing/members/ABCD-EFGH-JKMN')).status, 401);
  assert.equal((await call('/api/member-pricing/members/ABCD-EFGH-JKMN', { cookie: staff })).status, 404, 'staff may look a code up');
});

test('a sign-up: the owner opens it, the person fills it in, the owner approves, and the member is emailed the code', signedIn, async (context) => {
  const signed = await owner(context);
  if (!signed) return;
  const { admin } = signed;
  const refused = await call('/api/member-pricing/plans', { cookie: admin, body: { ...friends('Refused'), discountPercent: 0 } });
  assert.deepEqual([refused.status, refused.json.error], [400, 'INVALID_DISCOUNT']);
  const created = await call('/api/member-pricing/plans', { cookie: admin, body: friends('Friends') });
  assert.equal(created.status, 201, created.text);
  const planId = created.json.id as string;
  assert.equal((await call('/api/member-pricing/sessions', { cookie: admin, body: { planId } })).json.error, 'INACTIVE', 'a plan that is off opens no sign-up');
  assert.equal((await call(`/api/member-pricing/plans/${planId}`, { method: 'PATCH', cookie: admin, body: { active: true } })).json.active, true);

  const opened = await call('/api/member-pricing/sessions', { cookie: admin, body: { planId, language: 'en' } });
  assert.equal(opened.status, 201, opened.text);
  const sessionId = opened.json.sessionId as string;
  assert.ok(String(opened.json.address).endsWith(`/inscribe/${sessionId}`), opened.json.address);
  assert.match(opened.json.qr, /^data:image\/png;base64,/);
  assert.equal((await call(`/inscribe/${sessionId}`)).status, 200);
  const waiting = await call(`/api/member-pricing/sessions/${sessionId}?language=en`);
  assert.deepEqual([waiting.json.state, waiting.json.plan.title, waiting.json.plan.summary.mode, waiting.json.plan.summary.discountPercent], ['pending_email', `Friends ${RUN}`, 'discount', 15]);
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}/approve`, { method: 'POST', cookie: admin })).json.error, 'WRONG_STATE', 'nothing to approve before the details');

  const email = `ana.${RUN}@example.com`;
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}`, { body: { name: 'Ana', email: 'ana' } })).json.error, 'INVALID_EMAIL');
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}`, { body: { name: ' ', email } })).json.error, 'INVALID_NAME');
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}`, { body: { name: ' Ana Example ', email: `  ${email.toUpperCase()} `, language: 'en' } })).status, 200);
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}`, { body: { name: 'Ana', email } })).json.error, 'WRONG_STATE', 'the details are given once');
  // The admin's dialog sees the details; the page that holds the link does not get them back.
  const submitted = await call(`/api/member-pricing/sessions/${sessionId}`, { cookie: admin });
  assert.deepEqual([submitted.json.state, submitted.json.name, submitted.json.email], ['pending_approval', 'Ana Example', email]);
  const held = await call(`/api/member-pricing/sessions/${sessionId}`);
  assert.deepEqual([held.json.state, held.json.name, held.json.email], ['pending_approval', null, null]);

  const approved = await call(`/api/member-pricing/sessions/${sessionId}/approve`, { method: 'POST', cookie: admin });
  assert.equal(approved.status, 200, approved.text);
  const code = approved.json.code as string;
  assert.match(code, CODE);
  assert.deepEqual([approved.json.name, approved.json.email, approved.json.emailSent], ['Ana Example', email, true]);
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}`)).json.state, 'approved', 'the sign-up page sees the approval');
  assert.equal((await call(`/api/member-pricing/sessions/${sessionId}/approve`, { method: 'POST', cookie: admin })).json.error, 'WRONG_STATE', 'approved once');

  const sent = await mailTo(admin, email, (message) => message.html.includes(code));
  assert.ok(sent.html.includes('cid:member-code'), 'with the QR code of the code');
  const booking = (await call('/api/reserve/quote', { body: {} })).status !== 404;
  if (booking) assert.ok(sent.html.includes(`reserve?member=${code}`), 'and a link that books with the code');
  if (BUSINESS) await mailTo(admin, BUSINESS, (message) => message.subject.includes('Ana Example') && message.html.includes(code));

  const plans = (await call('/api/member-pricing/plans', { cookie: admin })).json.plans as Array<{ id: string; memberCount: number; members: Array<{ code: string; status: string }> }>;
  const listed = plans.find((item) => item.id === planId);
  assert.deepEqual([listed?.memberCount, listed?.members.map((item) => [item.code, item.status])], [1, [[code, 'active']]]);
  assert.equal((await call(`/api/member-pricing/plans/${planId}`, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await call(`/api/member-pricing/validate?code=${code}`)).json.valid, true, 'a member keeps the prices when the plan is deleted');
});

test('the reserve page\'s check and the booking summary price with the member\'s rule', signedIn, async (context) => {
  const signed = await owner(context);
  if (!signed) return;
  const { admin } = signed;
  const planId = await plan(admin, friends('Pricing'));
  const code = await member(admin, planId, 'Cleo Example', `cleo.${RUN}@example.com`);

  // The answer is itself the member's rule, for the page's price functions, and never says who the member is.
  const valid = await call(`/api/member-pricing/validate?code=${encodeURIComponent(code.replace(/-/g, '').toLowerCase())}`);
  assert.equal(valid.status, 200);
  assert.deepEqual([valid.json.valid, valid.json.code, valid.json.mode, valid.json.discountPercent, valid.json.categorySlugs], [true, code, 'discount', 15, [CATEGORY]]);
  assert.deepEqual([valid.json.name, valid.json.email], [undefined, undefined], 'the public check names no one');
  assert.ok(!valid.text.includes('Cleo') && !valid.text.includes(`cleo.${RUN}`), valid.text);
  assert.deepEqual(valid.json.rule.categorySlugs, [CATEGORY]);

  const quote = (memberCode?: string) => call('/api/reserve/quote', { body: { language: 'en', items: [{ itemSlug: ITEM, minutes: 60 }], ...(memberCode ? { memberCode } : {}) } });
  if ((await quote()).status !== 404) {
    const regular = await quote();
    const priced = await quote(code);
    const price = regular.json.lines[0].price as number;
    assert.ok(price > 0, `${ITEM} has a price`);
    assert.deepEqual([regular.json.member, priced.json.member], ['none', 'applied']);
    assert.equal(priced.json.lines[0].price, Math.round((price * 85) / 100), `${price} less 15%`);
    assert.equal((await quote('ZZZZ-ZZZZ-ZZZZ')).json.member, 'invalid');
  }
  assert.equal((await call(`/api/member-pricing/members/${code}/revoke`, { method: 'POST', cookie: admin })).json.status, 'revoked');
  assert.deepEqual((await call(`/api/member-pricing/validate?code=${code}`)).json, { valid: false, reason: 'revoked' });
  if ((await quote()).status !== 404) assert.equal((await quote(code)).json.member, 'invalid', 'a revoked code gives no member prices');
  assert.equal((await call(`/api/member-pricing/plans/${planId}`, { method: 'DELETE', cookie: admin })).status, 200);
});

test('staff look a code up; the owner revokes, sends again, removes, and prices plans in the three modes', signedIn, async (context) => {
  const signed = await owner(context);
  if (!signed) return;
  const { admin, staff } = signed;
  const planId = await plan(admin, friends('Desk'));
  const first = await member(admin, planId, 'Dana Example', `dana.${RUN}@example.com`);
  const second = await member(admin, planId, 'Eli Example', `eli.${RUN}@example.com`);

  const looked = await call(`/api/member-pricing/members/${first}`, { cookie: staff });
  assert.equal(looked.status, 200, 'staff may look a member up (the QR code in the email opens this)');
  assert.deepEqual([looked.json.name, looked.json.planTitle.en, looked.json.status, looked.json.rule.discountPercent], ['Dana Example', `Desk ${RUN}`, 'active', 15]);
  assert.equal((await call(`/api/member-pricing/members/${first}/revoke`, { method: 'POST', cookie: staff })).status, 401, 'only the owner revokes');
  assert.equal((await call(`/api/member-pricing/members/${first}/revoke`, { method: 'POST', cookie: admin })).json.status, 'revoked');

  const moved = `eli.${RUN}@example.org`;
  const resent = await call(`/api/member-pricing/members/${second}/resend`, { cookie: admin, body: { email: moved.toUpperCase() } });
  assert.deepEqual([resent.status, resent.json.email], [200, moved]);
  await mailTo(admin, moved, (message) => message.html.includes(second));
  assert.equal((await call(`/api/member-pricing/members/${second}/resend`, { cookie: admin, body: { email: 'eli' } })).json.error, 'INVALID_EMAIL');
  const all = await call(`/api/member-pricing/plans/${planId}/resend`, { method: 'POST', cookie: admin });
  assert.deepEqual([all.status, all.json.sent, all.json.failed], [200, 1, 0], 'every active member, and only they');

  // Removing a member emails them unless their code had been revoked.
  const before = await mailCount(admin, `dana.${RUN}@example.com`);
  assert.deepEqual((await call(`/api/member-pricing/members/${first}`, { method: 'DELETE', cookie: admin })).json, { ok: true, email: `dana.${RUN}@example.com`, emailSent: false });
  assert.equal(await mailCount(admin, `dana.${RUN}@example.com`), before);
  const removed = await call(`/api/member-pricing/members/${second}`, { method: 'DELETE', cookie: admin });
  assert.deepEqual(removed.json, { ok: true, email: moved, emailSent: true });
  const notice = await mailTo(admin, moved);
  assert.ok(!notice.html.includes(second), 'the notice of removal, which carries no code');
  assert.deepEqual(emptyContact(notice.html), [], 'the notice leaves out the contact details the shop does not have');
  assert.equal((await call(`/api/member-pricing/members/${second}`, { cookie: admin })).status, 404);

  const custom = await call('/api/member-pricing/plans', {
    cookie: admin,
    body: { title: { en: `Staff ${RUN}` }, mode: 'custom', itemPricing: { [ITEM]: { minutes: 60, price: 5000 } }, validity: { amount: 1, unit: 'year' } },
  });
  assert.equal(custom.status, 201, custom.text);
  assert.deepEqual(custom.json.rule.itemPricing, { [ITEM]: { type: 'fixed', minutes: 60, price: 5000 } });
  assert.equal((await call(`/api/member-pricing/plans/${custom.json.id}`, { method: 'PUT', cookie: admin, body: { itemPricing: { [ITEM]: { minutes: 60, price: 5050 } } } })).json.error, 'INVALID_PRICE');
  assert.equal((await call(`/api/member-pricing/plans/${custom.json.id}`, { method: 'PUT', cookie: admin, body: { itemPricing: { [ITEM]: { minutes: 62, price: 5000 } } } })).json.error, 'INVALID_MINUTES');
  const mixed = await call(`/api/member-pricing/plans/${custom.json.id}`, {
    method: 'PUT',
    cookie: admin,
    body: { mode: 'mixed', itemPricing: { [ITEM]: { type: 'fixed', minutes: 45, price: 4000 }, [SECOND]: { type: 'discount', discountPercent: 20 } } },
  });
  assert.equal(mixed.status, 200, mixed.text);
  assert.deepEqual([mixed.json.rule.mode, mixed.json.rule.itemSlugs], ['mixed', [ITEM, SECOND]]);

  for (const id of [planId, custom.json.id]) assert.equal((await call(`/api/member-pricing/plans/${id}`, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await call(`/api/member-pricing/plans/${planId}`, { method: 'DELETE', cookie: admin })).status, 404);
});
