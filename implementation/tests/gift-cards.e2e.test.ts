// The gift card feature end to end, over HTTP, against a running copy of the shop; the tests that pay with the simulated
// payments or read the simulated email are skipped on a live shop:
//   SHOP_URL=http://localhost:3102 ADMIN_PIN=... STAFF_PIN=... [EMAIL_BUSINESS=...] node --test tests/gift-cards.e2e.test.ts
// The services come from the shop's catalogue: the first two with a 60-minute option. The shop's languages, prices and
// currency and the features it offers (gift cards, promotion packs, booking) are read from what it serves (tests/e2e-shop.ts);
// a part whose feature is off is skipped. Buyers write in English, which must be one of the shop's languages, and in another of its
// languages when it has one; the shop's own copies are in its main language, and their subjects are checked when that is
// English. Give the test the server's ADMIN_PIN, STAFF_PIN and EMAIL_BUSINESS: with EMAIL_BUSINESS the shop's own copies
// must go there, without it none may be sent. Emails are read from the simulated outbox (GET /api/admin/outbox, admin
// only). Without SHOP_URL the file is skipped; without the PINs, the tests that need them are. The tests compare the emails'
// links and the payment page's return address with SHOP_URL, so the file stops at once when SHOP_URL is not the shop's site
// address (atSiteAddress).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atSiteAddress, business, clientsOf, emptyContact, heading, languages, money, pageLanguage, prefix, priceRows, service, serviceWith, unitsShown } from './e2e-shop.ts';

const SHOP = process.env.SHOP_URL?.replace(/\/+$/, '') ?? '';
if (SHOP) await atSiteAddress(SHOP);
const ADMIN_PIN = process.env.ADMIN_PIN;
const STAFF_PIN = process.env.STAFF_PIN;
const BUSINESS = process.env.EMAIL_BUSINESS?.trim() || null;
const RUN = Date.now().toString(36);
const CODE = /\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b/;
const site = SHOP ? await languages(SHOP, '') : null;
const english = !SHOP ? 'SHOP_URL is not set'
  : !site?.offered.includes('en') ? `English is not one of the shop's languages (${site?.offered.join(', ')}): these tests read its English texts` : false;
const served = { skip: english };
const signedIn = { skip: english || (!ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false) };
const isLive = SHOP ? ((await (await fetch(`${SHOP}/api/v1/shop`)).json()) as { live?: boolean }).live === true : false;
const onLive = 'the shop is live: this test pays or reads email as only a simulated shop lets it';
// A test that pays with the simulated payments or reads the simulated email.
const simulated = { skip: signedIn.skip || (isLive ? onLive : false) };
const main = site?.main ?? 'en';
const en = prefix('en', main);
// The buyer's language where it matters: another of the shop's languages when it has one, else English.
const other = site?.offered.find((language) => language !== 'en') ?? 'en';
// Two services with a 60-minute option, from the shop's catalogue.
const FIRST = SHOP ? (await serviceWith(SHOP, 60)).slug : '';
const SECOND = SHOP ? (await serviceWith(SHOP, 60, (item) => item.slug !== FIRST, 'besides the first')).slug : '';

type Message = { to: string[]; subject: string; html: string; text: string | null };

// Each request speaks from its own client address unless told otherwise, so the per-client limit on confirmation
// emails counts only the requests a test means it to.
const clients = clientsOf('gift-cards');

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string; from?: string } = {}) {
  const headers: Record<string, string> = clients.headers(init.from ?? clients.next());
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.cookie) headers.cookie = init.cookie;
  const response = await fetch(`${SHOP}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers, redirect: 'manual',
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status, json, text, headers: response.headers };
}

const cookieOf = (headers: Headers) => headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unescape = (html: string) => html.replace(/&amp;/g, '&');
const inHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const page = async (path: string) => (await fetch(`${SHOP}${path}`)).text();

async function signIn(role: 'admin' | 'staff'): Promise<string> {
  const answer = await call('/api/admin/login', { body: { role, pin: role === 'admin' ? ADMIN_PIN : STAFF_PIN } });
  assert.equal(answer.status, 200, `${role} sign-in: ${answer.text}`);
  return cookieOf(answer.headers);
}

// Which features these tests touch are on, from what the shop serves: the gift card page (cards for an amount or a
// service; with promotions alone, only packs are sold), the promotions list and the booking summary.
let found: Promise<{ giftCards: boolean; promotions: boolean; booking: boolean }> | null = null;
function features(): Promise<{ giftCards: boolean; promotions: boolean; booking: boolean }> {
  found ??= (async () => ({
    giftCards: (await call(`${en}/gift-cards`)).status === 200,
    promotions: (await call('/api/promotions')).status === 200,
    booking: (await call('/api/reserve/quote', { body: {} })).status !== 404,
  }))();
  return found;
}
const giftCardsOff = 'gift cards are off in this copy: only promotion packs are sold';

let owner: string | null = null;
async function outbox(): Promise<Message[]> {
  owner ??= await signIn('admin');
  const answer = await call('/api/admin/outbox', { cookie: owner });
  assert.equal(answer.status, 200, answer.text);
  return answer.json.messages as Message[];
}

// Every email to the address that passes the check, newest first.
async function emailsTo(address: string, check: (message: Message) => boolean = () => true): Promise<Message[]> {
  return (await outbox()).filter((message) => message.to.includes(address) && check(message));
}

// The newest email to the address that passes the check.
async function emailTo(address: string, check: (message: Message) => boolean = () => true): Promise<Message> {
  const [first] = await emailsTo(address, check);
  assert.ok(first, `no email to ${address} as expected`);
  return first;
}

// The shop's own copies about a card (they name its code; the people of the purchase get theirs): one to EMAIL_BUSINESS,
// whose subject matches when the shop's main language is English, or none without EMAIL_BUSINESS.
async function ownerCopies(subject: RegExp, code: string, people: string[]): Promise<void> {
  const copies = (await outbox()).filter((message) => message.html.includes(code) && !message.to.some((address) => people.includes(address)));
  if (!BUSINESS) return assert.deepEqual(copies.map((message) => message.subject), [], 'no copy for the shop without EMAIL_BUSINESS');
  assert.equal(copies.length, 1, 'one copy for the shop');
  assert.deepEqual(copies[0].to, [BUSINESS]);
  if (main === 'en') assert.match(copies[0].subject, subject);
}

// The link in the latest confirmation email to the address, and the code in it.
async function verificationLink(email: string): Promise<{ link: string; code: string; subject: string }> {
  const message = await emailTo(email);
  const link = unescape(message.html.match(/href="([^"]*\?verify=[^"]+)"/)?.[1] ?? '');
  const code = new URL(link).searchParams.get('verify') ?? '';
  assert.equal(new URL(link).searchParams.get('email'), email);
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(message.subject.endsWith(code), message.subject);
  return { link, code, subject: message.subject };
}

// Confirms the address by its emailed code and returns the cookie the confirmation sets.
async function verified(email: string, language = 'en'): Promise<string> {
  const sent = await call('/api/email-verify/send', { body: { email, language } });
  assert.equal(sent.status, 200, sent.text);
  const { code } = await verificationLink(email);
  const confirmed = await call('/api/email-verify/confirm', { body: { email, code } });
  assert.equal(confirmed.status, 200, confirmed.text);
  return cookieOf(confirmed.headers);
}

// Pays a simulated checkout as the simulated payment page's button does, and returns where the buyer is sent.
async function pay(url: string): Promise<{ id: string; redirect: string }> {
  const id = new URL(url).searchParams.get('id');
  assert.ok(id, `no checkout id in ${url}`);
  assert.equal((await fetch(url)).status, 200);
  const paid = await call('/api/payments/simulate', { body: { id, action: 'pay' } });
  assert.equal(paid.status, 200, paid.text);
  return { id, redirect: String(paid.json.redirect) };
}

// The 60-minute price of a service as its page in English shows it.
async function sixtyMinutes(slug: string): Promise<string> {
  const row = priceRows(await page((await service(SHOP, slug, 'en')).path)).find((item) => item.minutes === 60);
  assert.ok(row, `${slug} has a 60-minute price`);
  return row.price;
}

test("the gift card pages answer in each of the shop's languages and open the right flow", served, async (context) => {
  const { giftCards, promotions } = await features();
  if (!giftCards) return context.skip(giftCardsOff);
  const answer = async (path: string, status = 200) => {
    const response = await fetch(`${SHOP}${path}`);
    assert.equal(response.status, status, path);
    return response.text();
  };
  for (const language of site!.offered) {
    const html = await answer(`${prefix(language, main)}/gift-cards`);
    assert.equal(pageLanguage(html), language, `${prefix(language, main)}/gift-cards is in ${language}`);
    assert.ok(heading(html), `${prefix(language, main)}/gift-cards has a heading`);
  }
  for (const language of site!.missing) await answer(`/${language}/gift-cards`, 404);
  const english = await answer(`${en}/gift-cards`);
  assert.match(english, /What would you like to give\?/);
  assert.doesNotMatch(english, new RegExp(`<option value="${FIRST}"`));
  // The item page's "Give it as a gift" link chooses the service.
  assert.match(await answer(`${en}/gift-cards?item=${FIRST}`), new RegExp(`<option value="${FIRST}" selected="">`));
  assert.match(await answer(`${en}/gift-cards/success?checkout=cs_none`), /Thanks for your order/);
  assert.match(await answer(`${en}/gift-cards/success?checkout=cs_none&pack=1`), /Your pack is on its way/);
  assert.ok((await answer(`${en}/gift-cards/cancel?promotion=p1&item=${SECOND}&minutes=60`)).includes(`href="${en}/gift-cards?promotion=p1&amp;item=${SECOND}&amp;minutes=60"`));
  if (promotions) assert.match(await answer(`${en}/gift-cards?promotion=000000000000000000000000`), /This promotion was not found/);
  else await answer(`${en}/gift-cards?promotion=000000000000000000000000`, 404);
  for (const path of ['/admin/gift-cards?code=ABCD-EFGH-JKMN', '/admin/gift-cards/create']) assert.match(await answer(`${en}${path}`), /Checking access/);
});

test('the public card check answers without personal data, and gives the source\'s reasons', served, async () => {
  assert.deepEqual((await call('/api/gift-cards/validate')).json, { valid: false, reason: 'not_found' });
  assert.equal((await call('/api/gift-cards/validate')).status, 400);
  const unknown = await call('/api/gift-cards/validate?code=ZZZZ-ZZZZ-ZZZZ');
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.json, { valid: false, reason: 'not_found' });
  assert.deepEqual((await call('/api/gift-cards/validate?code=not%20a%20code')).json, { valid: false, reason: 'not_found' });
});

test('staff and admin routes refuse without the right sign-in', signedIn, async () => {
  const staff = await signIn('staff');
  assert.equal((await call('/api/gift-cards/lookup?code=ABCD-EFGH-JKMN')).status, 401);
  assert.equal((await call('/api/gift-cards/redeem', { body: { code: 'ABCD-EFGH-JKMN' } })).status, 401);
  assert.equal((await call('/api/gift-cards/admin-create', { body: {} })).status, 401);
  assert.equal((await call('/api/gift-cards/admin-create', { body: {}, cookie: staff })).status, 401);
  assert.deepEqual((await call('/api/gift-cards/lookup?code=ZZZZ-ZZZZ-ZZZZ', { cookie: staff })).json, { error: 'NOT_FOUND' });
  assert.equal((await call('/api/gift-cards/lookup?code=', { cookie: staff })).status, 400);
  assert.equal((await call('/api/gift-cards/redeem', { body: { code: 'ZZZZ-ZZZZ-ZZZZ' }, cookie: staff })).status, 404);
  assert.equal((await call('/api/gift-cards/redeem', { body: {}, cookie: staff })).status, 400);
});

test('a confirmation code is emailed in the buyer\'s language, refused when wrong, accepted once and remembered for half an hour', simulated, async () => {
  const email = `pablo.${RUN}@example.com`;
  assert.deepEqual((await call('/api/email-verify/send', { body: { email: 'not an address' } })).json, { error: 'INVALID_EMAIL' });
  assert.equal((await call('/api/email-verify/send', { body: { email: email.toUpperCase(), language: other } })).status, 200);
  const { link, code, subject } = await verificationLink(email);
  assert.ok(link.startsWith(`${SHOP}${prefix(other, main)}/gift-cards?verify=`), link);
  if (other === 'en') {
    assert.equal(subject, `Your ${(await business(SHOP)).name} code: ${code}`);
  } else {
    // The same email asked for in English has another subject.
    const reference = `pablo.en.${RUN}@example.com`;
    assert.equal((await call('/api/email-verify/send', { body: { email: reference, language: 'en' } })).status, 200);
    const english = await verificationLink(reference);
    assert.notEqual(subject.replace(code, ''), english.subject.replace(english.code, ''), `the subject is in ${other}, not English: ${subject}`);
  }
  assert.deepEqual((await call('/api/email-verify/confirm', { body: { email, code: 'ZZZZZZ' } })).json, { error: 'INVALID_CODE' });
  assert.deepEqual((await call(`/api/email-verify/status?email=${encodeURIComponent(email)}`)).json, { verified: false });
  // The link's page is served in the buyer's language; in the browser that asked for the code it posts the code, as here.
  const landing = await fetch(link);
  assert.equal(landing.status, 200);
  assert.equal(pageLanguage(await landing.text()), other);
  const confirmed = await call('/api/email-verify/confirm', { body: { email: ` ${email} `, code: code.toLowerCase() } });
  assert.equal(confirmed.status, 200);
  const [setCookie] = confirmed.headers.getSetCookie();
  // A signed token, not the address: nobody can set the cookie for an address they did not confirm.
  assert.match(setCookie, /^[A-Za-z0-9_]+=[A-Za-z0-9_-]+\.\d{10}\.[A-Za-z0-9_-]{43};/);
  assert.ok(!setCookie.includes('example.com'), setCookie);
  assert.match(setCookie, /Max-Age=1800/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /HttpOnly/);
  assert.deepEqual((await call(`/api/email-verify/status?email=${encodeURIComponent(email)}`, { cookie: cookieOf(confirmed.headers) })).json, { verified: true });
  const name = setCookie.slice(0, setCookie.indexOf('='));
  assert.deepEqual((await call(`/api/email-verify/status?email=${encodeURIComponent(email)}`, { cookie: `${name}=${encodeURIComponent(email)}` })).json, { verified: false });
  assert.deepEqual((await call(`/api/email-verify/status?email=other.${RUN}%40example.com`, { cookie: cookieOf(confirmed.headers) })).json, { verified: false });
  assert.equal((await call('/api/email-verify/confirm', { body: { email, code } })).status, 400);
});

test('confirmation emails are limited per address and per client', { skip: english || (isLive ? onLive : false) }, async () => {
  const email = `limit.${RUN}@example.com`;
  for (let index = 0; index < 3; index++) assert.equal((await call('/api/email-verify/send', { body: { email } })).status, 200, `send ${index}`);
  const refused = await call('/api/email-verify/send', { body: { email } });
  assert.equal(refused.status, 429);
  assert.equal(refused.json.error, 'TOO_MANY_REQUESTS');
  assert.ok(Number(refused.headers.get('retry-after')) > 0);
  // A client of its own, which no other test or run uses, so the limit it reaches refuses no other test.
  const from = clients.fresh();
  for (let index = 0; index < 10; index++) {
    assert.equal((await call('/api/email-verify/send', { body: { email: `client${index}.${RUN}@example.com` }, from })).status, 200, `client send ${index}`);
  }
  assert.equal((await call('/api/email-verify/send', { body: { email: `client10.${RUN}@example.com` }, from })).status, 429);
  assert.equal((await call('/api/email-verify/send', { body: { email: `client10.${RUN}@example.com` } })).status, 200);
});

test('checkout needs a confirmed sender address and a valid purchase; prices come from the catalogue', simulated, async (context) => {
  if (!(await features()).giftCards) return context.skip(giftCardsOff);
  const sender = `ana.${RUN}@example.com`;
  const recipient = `marta.${RUN}@example.com`;
  const purchase = { kind: 'amount', amount: 5000, recipientName: 'Marta', recipientEmail: recipient, senderName: 'Ana', senderEmail: sender, language: 'en' };
  assert.deepEqual((await call('/api/gift-cards/checkout', { body: purchase })).json, { error: 'EMAIL_NOT_VERIFIED' });
  const cookie = await verified(sender);
  const ask = (body: Record<string, unknown>) => call('/api/gift-cards/checkout', { body: { ...purchase, ...body }, cookie });
  assert.deepEqual((await ask({ amount: 100 })).json, { error: 'INVALID_AMOUNT' });
  assert.deepEqual((await ask({ amount: 10_000_000 })).json, { error: 'INVALID_AMOUNT' });
  assert.deepEqual((await ask({ recipientEmail: '' })).json, { error: 'MISSING_FIELDS' });
  assert.deepEqual((await ask({ recipientEmail: 'marta@' })).json, { error: 'INVALID_EMAIL' });
  assert.deepEqual((await ask({ message: 'x'.repeat(501) })).json, { error: 'TOO_LONG' });
  assert.deepEqual((await ask({ kind: 'item', itemSlug: 'no-such-service' })).json, { error: 'MISSING_ITEM' });
  assert.deepEqual((await ask({ kind: 'item', itemSlug: FIRST, minutes: 999 })).json, { error: 'UNKNOWN_OPTION' });
  assert.equal((await ask({ promotionId: '000000000000000000000000', itemSlug: SECOND, minutes: 60 })).status, 404);
  // A service card costs what the catalogue says, whatever amount the page sends.
  const item = await ask({ kind: 'item', itemSlug: FIRST, minutes: 60, amount: 1 });
  assert.equal(item.status, 200, item.text);
  const checkout = await page(new URL(String(item.json.url)).pathname + new URL(String(item.json.url)).search);
  assert.ok(checkout.includes(`Gift card: ${(await service(SHOP, FIRST, 'en')).name}, 60 min`), 'the payment names the service and its length');
  await pay(String(item.json.url));
  const code = (await emailTo(recipient)).html.match(CODE)?.[0];
  assert.ok(code, 'the card is emailed with its code');
  const card = (await call(`/api/gift-cards/validate?code=${code}`)).json;
  const [amount, currency] = [Number(card.amount), String(card.currency)];
  assert.match(currency, /^[A-Z]{3}$/);
  assert.equal(money(amount, currency, 'en'), await sixtyMinutes(FIRST), "the card is worth the 60-minute price on the service's page");
  assert.ok(checkout.includes(money(amount, currency, main)), `the payment was for ${money(amount, currency, main)}`);
});

test('a bought card is issued once, emailed in the buyer\'s language, checked for booking and redeemed at the desk', simulated, async (context) => {
  const { giftCards, booking } = await features();
  if (!giftCards) return context.skip(giftCardsOff);
  const sender = `luis.${RUN}@example.com`;
  const recipient = `sara.${RUN}@example.com`;
  const cookie = await verified(sender, other);
  const started = await call('/api/gift-cards/checkout', {
    cookie,
    body: { kind: 'amount', amount: 6000, recipientName: 'Sara', recipientEmail: recipient, senderName: 'Luis', senderEmail: sender, message: '<b>Feliz</b> día', language: other },
  });
  assert.equal(started.status, 200, started.text);
  const checkout = await page(new URL(String(started.json.url)).pathname + new URL(String(started.json.url)).search);
  const { id, redirect } = await pay(String(started.json.url));
  assert.equal(redirect, `${SHOP}${prefix(other, main)}/gift-cards/success?checkout=${id}`);

  const card = await emailTo(recipient);
  const code = card.html.match(CODE)?.[0] as string;
  assert.ok(code, 'the card email shows its code');
  const receipt = await emailTo(sender, (message) => message.html.includes(recipient));
  for (const message of [card, receipt]) {
    assert.deepEqual(emptyContact(message.html), [], `${message.subject}: the contact details the shop does not have are left out`);
  }
  assert.match(card.html, /cid:qrcode/);
  assert.match(card.html, /&lt;b&gt;Feliz&lt;\/b&gt; día/);
  assert.doesNotMatch(card.html, /<b>Feliz<\/b>/);
  if (booking) assert.ok(card.html.includes(`href="${SHOP}${prefix(other, main)}/reserve?gift=${code}"`), 'the booking link carries the code');
  else assert.ok(!card.html.includes('/reserve'), 'without booking the card email has no booking link');
  await emailTo(sender, (message) => message.html.includes(recipient));

  const checked = await call(`/api/gift-cards/validate?code=${encodeURIComponent(code.toLowerCase().replaceAll('-', ' '))}`);
  assert.equal(checked.status, 200);
  const { expiresAt, currency, ...view } = checked.json;
  assert.match(String(currency), /^[A-Z]{3}$/);
  assert.deepEqual(view, { valid: true, code, kind: 'amount', amount: 6000, itemName: '', itemSlug: null, minutes: null, pack: false, sessionsTotal: 1, sessionsLeft: 1 });
  assert.ok(Date.parse(String(expiresAt)) > Date.now());
  assert.ok(checkout.includes(money(6000, String(currency), main)), `the payment was for ${money(6000, String(currency), main)}`);
  await ownerCopies(new RegExp(`^New gift card: Gift card for ${escape(money(6000, String(currency), 'en'))}$`), code, [recipient, sender]);

  // The payment provider repeats the event: no second card, no second email.
  assert.equal((await call('/api/payments/simulate', { body: { id, action: 'pay' } })).status, 200);
  assert.equal((await emailsTo(recipient)).length, 1);

  const staff = await signIn('staff');
  const looked = await call(`/api/gift-cards/lookup?code=${code}`, { cookie: staff });
  assert.equal(looked.status, 200);
  const desk = looked.json.card as Record<string, unknown>;
  assert.equal(desk.recipientName, 'Sara');
  assert.equal(desk.senderName, 'Luis');
  assert.equal(desk.status, 'issued');
  assert.equal(desk.issuedBy, 'payment');
  assert.equal('recipientEmail' in desk, false);
  assert.deepEqual((await call('/api/gift-cards/redeem', { body: { code }, cookie: staff })).json, { sessionsUsed: 1, sessionsTotal: 1, fullyRedeemed: true });
  const twice = await call('/api/gift-cards/redeem', { body: { code }, cookie: staff });
  assert.equal(twice.status, 409);
  assert.equal(twice.json.error, 'REDEEMED');
  assert.deepEqual((await call(`/api/gift-cards/validate?code=${code}`)).json, { valid: false, reason: 'redeemed' });
});

test('the admin gives a free card for a service, emailed in the chosen language', simulated, async (context) => {
  const { giftCards, booking } = await features();
  if (!giftCards) return context.skip(giftCardsOff);
  const admin = await signIn('admin');
  const gift = {
    kind: 'item', itemSlug: SECOND, minutes: 60, recipientName: 'Lucia', recipientEmail: `lucia.${RUN}@example.com`,
    senderName: 'Example Shop', senderEmail: `owner.${RUN}@example.com`, message: '', language: other,
  };
  assert.deepEqual((await call('/api/gift-cards/admin-create', { body: { ...gift, recipientName: '' }, cookie: admin })).json, { error: 'MISSING_FIELDS' });
  assert.deepEqual((await call('/api/gift-cards/admin-create', { body: { ...gift, kind: 'amount', amount: 1 }, cookie: admin })).json, { error: 'INVALID_AMOUNT' });
  assert.deepEqual((await call('/api/gift-cards/admin-create', { body: { ...gift, itemSlug: 'no-such-service' }, cookie: admin })).json, { error: 'MISSING_ITEM' });
  const created = await call('/api/gift-cards/admin-create', { body: gift, cookie: admin });
  assert.equal(created.status, 200, created.text);
  const code = String(created.json.code);
  assert.match(code, CODE);
  const card = await emailTo(gift.recipientEmail);
  assert.ok(card.html.includes(code));
  const locked = `href="${SHOP}${prefix(other, main)}/reserve?item=${SECOND}&minutes=60&locked=true&gift=${code}"`;
  if (booking) assert.ok(unescape(card.html).includes(locked), 'the booking link locks the service');
  else assert.ok(!card.html.includes('/reserve'), 'without booking the card email has no booking link');
  await emailTo(gift.senderEmail, (message) => message.html.includes(gift.recipientEmail));
  const second = { en: (await service(SHOP, SECOND, 'en')).name, given: (await service(SHOP, SECOND, other)).name };
  await ownerCopies(new RegExp(`^Gift card given: ${escape(second.en)}, 60 min$`), code, [gift.recipientEmail, gift.senderEmail]);
  // The card is worth the service's price and keeps its name in the language it was given in; ?language= asks for another.
  const { expiresAt: _expiresAt, itemName, amount, currency, ...view } = (await call(`/api/gift-cards/validate?code=${code}`)).json;
  assert.deepEqual(view, { valid: true, code, kind: 'item', itemSlug: SECOND, minutes: 60, pack: false, sessionsTotal: 1, sessionsLeft: 1 });
  assert.equal(money(Number(amount), String(currency), 'en'), await sixtyMinutes(SECOND), "the card is worth the 60-minute price on the service's page");
  assert.equal(itemName, second.given);
  assert.ok(card.html.includes(inHtml(second.given)), 'the card names the service as its email did');
  assert.equal((await call(`/api/gift-cards/validate?code=${code}&language=en`)).json.itemName, second.en);
  const looked = await call(`/api/gift-cards/lookup?code=${encodeURIComponent(code.replaceAll('-', ' ').toLowerCase())}&language=en`, { cookie: admin });
  assert.equal(looked.status, 200);
  assert.equal((looked.json.card as Record<string, unknown>).issuedBy, 'admin');
  assert.equal((looked.json.card as Record<string, unknown>).itemName, second.en);
});

test('a promotion pack is bought for oneself, emailed to the buyer and redeemed one session at a time', simulated, async (context) => {
  if (!(await features()).promotions) return context.skip('promotions are off in this copy');
  const admin = await signIn('admin');
  const made = await call('/api/promotions', {
    cookie: admin,
    body: { title: { en: `Pack ${RUN}` }, conditions: { en: 'Three sessions, one per visit.' }, itemSlugs: [SECOND], categorySlugs: [], allItems: false, packSize: 3, discountPercent: 20 },
  });
  assert.equal(made.status, 201, made.text);
  const promotionId = String(made.json.id);
  assert.equal((await call(`/api/promotions/${promotionId}`, { method: 'PATCH', body: { active: true }, cookie: admin })).status, 200);
  const packPrice = async (language: string) =>
    ((await call(`/api/promotions/${promotionId}?item=${SECOND}&language=${language}`)).json.rows as Array<{ minutes: number; pack: string }>)
      .find((row) => row.minutes === 60)?.pack ?? '';
  // Three sessions at 20% off the 60-minute price on the service's page, in whole units of the currency.
  const single = await sixtyMinutes(SECOND);
  const pack = await packPrice('en');
  assert.equal(unitsShown(pack, 'en'), Math.round((unitsShown(single, 'en') * 3 * 80) / 100), `the pack of three at ${single} less 20% costs ${pack}`);
  const second = (await service(SHOP, SECOND, 'en')).name;
  const offer = await page(`${en}/gift-cards?promotion=${promotionId}&item=${SECOND}&minutes=60`);
  assert.match(offer, new RegExp(`Pack ${RUN}`));
  assert.ok(offer.includes(pack), `the pack page shows ${pack}`);
  const buyer = `pack.${RUN}@example.com`;
  const cookie = await verified(buyer);
  // The pack's price is the promotion's, whatever the page sends.
  const started = await call('/api/gift-cards/checkout', { cookie, body: { promotionId, itemSlug: SECOND, minutes: 60, amount: 1, senderName: 'Ana', senderEmail: buyer, language: 'en' } });
  assert.equal(started.status, 200, started.text);
  const checkout = await page(new URL(String(started.json.url)).pathname + new URL(String(started.json.url)).search);
  assert.ok(checkout.includes(`Pack of 3: ${second}`));
  assert.ok(checkout.includes(await packPrice(main)), `the payment is for ${await packPrice(main)}`);
  const { redirect } = await pay(String(started.json.url));
  assert.match(redirect, /\/gift-cards\/success\?checkout=[^&]+&pack=1$/);
  const email = await emailTo(buyer, (message) => CODE.test(message.html));
  assert.equal(email.subject, `Your ${(await business(SHOP)).name} pack: 3 × ${second}`);
  const code = email.html.match(CODE)?.[0] as string;
  assert.match(email.html, /3 sessions/);
  await ownerCopies(new RegExp(`^New pack: 3 × ${escape(second)}, 60 min \\(20% off\\)$`), code, [buyer]);
  const checked = await call(`/api/gift-cards/validate?code=${code}`);
  assert.equal(checked.json.pack, true);
  assert.equal(money(Number(checked.json.amount), String(checked.json.currency), 'en'), pack, "the card is worth the pack's price");
  assert.equal(checked.json.sessionsLeft, 3);
  const staff = await signIn('staff');
  for (const used of [1, 2, 3]) {
    assert.deepEqual((await call('/api/gift-cards/redeem', { body: { code }, cookie: staff })).json, { sessionsUsed: used, sessionsTotal: 3, fullyRedeemed: used === 3 });
  }
  assert.equal((await call('/api/gift-cards/redeem', { body: { code }, cookie: staff })).status, 409);
  assert.deepEqual((await call(`/api/gift-cards/validate?code=${code}`)).json, { valid: false, reason: 'redeemed' });
});
