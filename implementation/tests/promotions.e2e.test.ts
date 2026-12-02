// Promotions end to end, over HTTP, against a running copy of the shop with simulated payments and email:
//   SHOP_URL=http://localhost:3103 ADMIN_PIN=... STAFF_PIN=... node --test tests/promotions.e2e.test.ts
// Needs the promotions feature only (gift cards, payments and email come with it). The services come from the shop's
// catalogue: the first with a 60-minute option, and another in a different category; the shop's languages and the lengths and
// prices of the service are read from what it serves (tests/e2e-shop.ts), and any of the site's languages may be on. Emails are read from the simulated outbox
// (/api/admin/outbox). Without SHOP_URL the file is skipped; without the PINs the tests that need them are; while email is
// live the test that reads it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heading, languages, pageLanguage, priceRows, service, serviceWith, services, unitsShown } from './e2e-shop.ts';

const SHOP = process.env.SHOP_URL?.replace(/\/+$/, '');
const ADMIN_PIN = process.env.ADMIN_PIN;
const STAFF_PIN = process.env.STAFF_PIN;
const RUN = Date.now().toString(36);
const live = { skip: SHOP ? false : 'SHOP_URL is not set' };
const signedIn = { skip: !SHOP ? 'SHOP_URL is not set' : !ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false };
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const titles = (base: string) => ({ en: `${base} ${RUN}`, es: `${base} es ${RUN}`, fr: `${base} fr ${RUN}`, de: `${base} de ${RUN}` });
// The service a pack is for, and another the pack does not cover, in a category of its own.
const first = SHOP ? await serviceWith(SHOP, 60) : null;
const ITEM = first?.slug ?? '';
const elsewhere = SHOP ? (await services(SHOP)).find((item) => item.categorySlug !== first?.categorySlug) ?? null : null;
const OTHER = elsewhere?.slug ?? '';
const OTHER_CATEGORY = elsewhere?.categorySlug ?? '';

type Reply = { status: number; json: any; text: string; headers: Headers };
type Mail = { to: string[]; subject: string; html: string; text: string | null };

let clients = 0;
// Each request speaks from its own client address (the X-Forwarded-For entry a shop on this machine reads), so the per-client
// limit on confirmation emails counts this file alone.
const client = () => `203.0.113.${(++clients % 250) + 1}`;

async function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}): Promise<Reply> {
  const headers: Record<string, string> = { 'x-forwarded-for': client() };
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

// The lengths of the pack's service and its price for each, in whole units of the shop's currency, as its page in the shop's
// main language shows them.
async function itemPrices(main: string): Promise<Map<number, number>> {
  const rows = priceRows((await call((await service(SHOP as string, ITEM, main)).path)).text);
  const prices = new Map(rows.filter((row) => row.minutes !== null).map((row) => [row.minutes as number, unitsShown(row.price, main)]));
  assert.ok(prices.has(60), `${ITEM} has a 60-minute price`);
  return prices;
}

// A pack's price in whole units, as the promotion prices it: the sessions at the price less the discount, rounded.
const packUnits = (price: number, sessions: number, discountPercent: number) => Math.round((price * sessions * (100 - discountPercent)) / 100);

// The newest simulated email to the address that passes the check, waiting a little for it to be sent.
async function mailTo(admin: string, address: string, check: (message: Mail) => boolean): Promise<Mail> {
  for (let tries = 0; tries < 40; tries++) {
    const outbox = await call('/api/admin/outbox', { cookie: admin });
    assert.equal(outbox.status, 200, outbox.text);
    const found = (outbox.json.messages as Mail[]).find((message) => message.to.includes(address) && check(message));
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no email to ${address} as expected`);
}

// Confirms the sender's address with the code from the confirmation email, and returns the cookie that remembers it.
async function verified(admin: string, email: string): Promise<string> {
  const sent = await call('/api/email-verify/send', { body: { email, language: 'en' } });
  assert.equal(sent.status, 200, sent.text);
  const message = await mailTo(admin, email, (item) => /[A-Z0-9]{4,12}$/.test(item.subject));
  const code = message.subject.match(/([A-Z0-9]{4,12})$/)?.[1];
  const confirmed = await call('/api/email-verify/confirm', { body: { email, code } });
  assert.equal(confirmed.status, 200, confirmed.text);
  return cookieOf(confirmed.headers);
}

async function promotion(admin: string, body: Record<string, unknown>, active = true): Promise<string> {
  const created = await call('/api/promotions', { cookie: admin, body });
  assert.equal(created.status, 201, created.text);
  if (active) assert.equal((await call(`/api/promotions/${created.json.id}`, { method: 'PATCH', cookie: admin, body: { active: true } })).json.active, true);
  return created.json.id as string;
}

test('the promotion pages answer in each of the site\'s languages', live, async () => {
  const { main, others, missing } = await languages(SHOP as string, '/promotions');
  for (const [path, language] of [['/promotions', main], ...others.map((other) => [`/${other}/promotions`, other])]) {
    const page = await call(path);
    assert.equal(page.status, 200, path);
    assert.equal(pageLanguage(page.text), language, `${path} is in ${language}`);
    assert.ok(heading(page.text), `${path} has a heading`);
  }
  for (const language of missing) assert.equal((await call(`/${language}/promotions`)).status, 404, `/${language}/promotions: the site does not offer ${language}`);
  assert.equal((await call(`/api/promotions/000000000000000000000000?item=${ITEM}`)).status, 404);
  assert.equal((await call('/api/promotions/featured')).status, 200);
  assert.equal((await call('/api/promotions')).status, 200);
});

test('the owner routes refuse anyone who has not signed in as the owner', signedIn, async () => {
  const staff = await signIn('staff');
  for (const [path, method] of [
    ['/api/promotions?all=true', 'GET'], ['/api/promotions', 'POST'], ['/api/promotions/x', 'PUT'], ['/api/promotions/x', 'PATCH'], ['/api/promotions/x', 'DELETE'],
    ['/api/promotions/preview', 'POST'],
  ] as const) {
    assert.equal((await call(path, { method, body: method === 'GET' ? undefined : {} })).status, 401, `${method} ${path}`);
    assert.equal((await call(path, { method, body: method === 'GET' ? undefined : {}, cookie: staff })).status, 401, `${method} ${path} as staff`);
  }
});

test('a promotion: created off, switched on, priced from the catalogue, shown, edited and deleted', signedIn, async () => {
  const admin = await signIn('admin');
  const { main, others } = await languages(SHOP as string, '/promotions');
  const prices = await itemPrices(main);
  const sixtyPrice = prices.get(60) as number;
  const title = titles('Spring pack');
  const created = await call('/api/promotions', {
    cookie: admin,
    body: { title, conditions: { en: 'Five sessions, to be used within a year.' }, itemSlugs: [ITEM], packSize: 5, discountPercent: 10, image: { data: PIXEL, mimeType: 'image/png' } },
  });
  assert.equal(created.status, 201, created.text);
  const id = created.json.id as string;
  assert.deepEqual([created.json.active, created.json.status, created.json.image.bytes > 0], [false, 'inactive', true]);
  assert.equal((await call(`/api/promotions/${id}?item=${ITEM}`)).status, 404, 'an inactive promotion is not offered');

  const on = await call(`/api/promotions/${id}`, { method: 'PATCH', cookie: admin, body: { active: true } });
  assert.deepEqual([on.status, on.json.status], [200, 'active']);

  // The banner on the service's page: the pack price of every length, five sessions at the price less 10%, in whole units.
  const offer = await call(`/api/promotions/${id}?item=${ITEM}&language=${main}`);
  assert.equal(offer.status, 200, offer.text);
  assert.deepEqual([offer.json.title, offer.json.packSize, offer.json.discountPercent], [title[main as keyof typeof title], 5, 10]);
  assert.deepEqual(offer.json.rows.map((row: { minutes: number }) => row.minutes), [...prices.keys()].sort((a, b) => a - b));
  const sixty = offer.json.rows.find((row: { minutes: number }) => row.minutes === 60);
  assert.equal(unitsShown(sixty.pack, main), packUnits(sixtyPrice, 5, 10), `five sessions at ${sixtyPrice} less 10%: ${sixty.pack}`);
  assert.equal(unitsShown(sixty.full, main), sixtyPrice * 5, `five sessions at ${sixtyPrice}: ${sixty.full}`);
  assert.equal((await call(`/api/promotions/${id}?item=${OTHER}`)).status, 404, 'a service the promotion does not cover');

  const listing = await call(`/api/promotions/${id}`);
  assert.deepEqual(listing.json.items.map((item: { slug: string }) => item.slug), [ITEM]);
  assert.ok((await call('/api/promotions')).json.promotions.some((item: { id: string }) => item.id === id));
  assert.equal((await call('/api/promotions/featured')).json.promotions[0].id, id, 'the newest active promotion is featured first');

  const page = await call('/promotions');
  assert.ok(page.text.includes(title[main as keyof typeof title]), 'the promotions page lists it');
  assert.ok(page.text.includes(`gift-cards?promotion=${id}&amp;item=${ITEM}&amp;minutes=60`), 'with a link to buy the 60-minute pack');
  for (const language of others) assert.ok((await call(`/${language}/promotions`)).text.includes(title[language as keyof typeof title]), language);
  assert.equal((await call(`${(await service(SHOP as string, ITEM, main)).path}?promotion=${id}`)).status, 200);

  const preview = await call('/api/promotions/preview', { cookie: admin, body: { itemSlugs: [ITEM], packSize: 3, discountPercent: 10 } });
  assert.deepEqual([preview.status, preview.json.preview.itemCount], [200, 1]);
  const threeOf = (rows: Array<{ minutes: number; pack: string }>) => unitsShown(rows.find((row) => row.minutes === 60)?.pack ?? '', main);
  assert.equal(threeOf(preview.json.preview.first.rows), packUnits(sixtyPrice, 3, 10));

  const edited = await call(`/api/promotions/${id}`, { method: 'PUT', cookie: admin, body: { packSize: 3, image: null } });
  assert.equal(edited.status, 200, edited.text);
  assert.deepEqual([edited.json.packSize, edited.json.image], [3, null]);
  assert.equal(threeOf((await call(`/api/promotions/${id}?item=${ITEM}&language=${main}`)).json.rows), packUnits(sixtyPrice, 3, 10));

  const tooLarge = Buffer.alloc(524289, 1).toString('base64');
  for (const [body, code] of [
    [{ image: { data: tooLarge, mimeType: 'image/png' } }, 'IMAGE_TOO_LARGE'],
    [{ image: { data: PIXEL, mimeType: 'image/svg+xml' } }, 'IMAGE_TYPE'],
    [{ activateAt: '2026-05-02T10:00', deactivateAt: '2026-05-01T10:00' }, 'INVALID_DATES'],
    [{ itemSlugs: [] }, 'MISSING_FIELDS'],
  ] as const) {
    const refused = await call(`/api/promotions/${id}`, { method: 'PUT', cookie: admin, body });
    assert.deepEqual([refused.status, refused.json.error], [400, code]);
  }
  assert.equal((await call('/api/promotions', { cookie: admin, body: { title: { en: 'No pack' } } })).json.error, 'MISSING_FIELDS');

  assert.equal((await call(`/api/promotions/${id}`, { method: 'DELETE', cookie: admin })).status, 200);
  assert.equal((await call(`/api/promotions/${id}?item=${ITEM}`)).status, 404);
  assert.equal((await call(`/api/promotions/${id}`, { method: 'DELETE', cookie: admin })).status, 404);
  assert.equal((await call('/admin/promotions')).status, 200);
});

test('schedules are read on the shop\'s wall clock, and a switch by hand is not undone by a passed start', signedIn, async () => {
  const admin = await signIn('admin');
  const started = await promotion(admin, { title: titles('Started'), allItems: true, packSize: 2, discountPercent: 5, activateAt: '2020-01-01T09:00' }, false);
  const later = await promotion(admin, { title: titles('Later'), categorySlugs: [OTHER_CATEGORY], packSize: 2, discountPercent: 5, activateAt: '2099-01-01T09:00', deactivateAt: '2099-02-01T09:00' }, false);
  const listed = (await call('/api/promotions?all=true', { cookie: admin })).json.promotions as Array<{ id: string; status: string; activateAt: string; deactivateAt: string; itemCount: number }>;
  const first = listed.find((item) => item.id === started);
  const second = listed.find((item) => item.id === later);
  assert.deepEqual([first?.status, first?.activateAt], ['active', '2020-01-01T09:00'], 'a start that has passed switches it on');
  assert.deepEqual([second?.status, second?.activateAt, second?.deactivateAt, second?.itemCount], ['scheduled', '2099-01-01T09:00', '2099-02-01T09:00', 2]);
  assert.equal((await call(`/api/promotions/${started}`, { method: 'PATCH', cookie: admin, body: { active: false } })).json.active, false);
  const again = (await call('/api/promotions?all=true', { cookie: admin })).json.promotions.find((item: { id: string }) => item.id === started);
  assert.deepEqual([again.active, again.activateAt], [false, '']);
  for (const id of [started, later]) assert.equal((await call(`/api/promotions/${id}`, { method: 'DELETE', cookie: admin })).status, 200);
});

test('a pack is sold as a gift card at the price the promotion gives, never the price a page sends', signedIn, async (context) => {
  const admin = await signIn('admin');
  if ((await call('/api/admin/outbox', { cookie: admin })).status === 404) return context.skip('email is live, so the confirmation code cannot be read');
  const { main } = await languages(SHOP as string, '/promotions');
  const sixtyPrice = (await itemPrices(main)).get(60) as number;
  const id = await promotion(admin, { title: titles('Pack sale'), itemSlugs: [ITEM], packSize: 5, discountPercent: 10 });
  const packPrice = (await call(`/api/promotions/${id}?item=${ITEM}&language=${main}`)).json.rows.find((row: { minutes: number }) => row.minutes === 60).pack as string;
  const sender = `pack.${RUN}@example.com`;
  const cookie = await verified(admin, sender);
  const purchase = { promotionId: id, itemSlug: ITEM, minutes: 60, amount: 1, senderName: 'Pat Example', senderEmail: sender, language: 'en' };

  assert.equal((await call('/api/gift-cards/checkout', { body: { ...purchase, itemSlug: OTHER }, cookie })).status, 400, 'a service the promotion does not cover');
  const started = await call('/api/gift-cards/checkout', { body: purchase, cookie });
  assert.equal(started.status, 200, started.text);
  const checkout = new URL(started.json.url).searchParams.get('id');
  assert.ok(checkout, started.json.url);
  const payment = await call(`/simulated-checkout?id=${encodeURIComponent(checkout)}`);
  assert.equal(payment.status, 200);
  assert.ok(payment.text.includes(packPrice), `the payment is for ${packPrice}: five 60-minute sessions at ${sixtyPrice} less 10%`);
  const paid = await call('/api/payments/simulate', { body: { id: checkout, action: 'pay' } });
  assert.equal(paid.status, 200, paid.text);
  await mailTo(admin, sender, (message) => /[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/.test(message.html));

  assert.equal((await call(`/api/promotions/${id}`, { method: 'PATCH', cookie: admin, body: { active: false } })).json.active, false);
  assert.equal((await call('/api/gift-cards/checkout', { body: purchase, cookie })).status, 404, 'a promotion switched off sells nothing');
  assert.equal((await call(`/api/promotions/${id}`, { method: 'DELETE', cookie: admin })).status, 200);
});
