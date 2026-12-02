// The storefront's pages against a running copy of the shop: a contact detail the shop does not have (an empty email
// address, phone number or postal address in content/shop.json) is left out, never shown as an empty link or line, and a
// simulated shop whose address is not this machine says on every page that its payments are not real.
//   SHOP_URL=http://localhost:3104 node --test tests/site.e2e.test.ts
// The pages are read in the shop's main language, and the home page in every language it offers: the home page, the about
// page, every legal page, a service's page, and the booking page and the gift card confirmation page when the shop offers
// them. The emails are checked where they are read: tests/booking.e2e.test.ts, gift-cards.e2e.test.ts and
// member-pricing.e2e.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyContact, prefix, service, services } from './e2e-shop.ts';

const SHOP = (process.env.SHOP_URL ?? '').replace(/\/+$/, '');
const shop = SHOP ? await (await fetch(`${SHOP}/api/v1/shop`)).json() : null;
// A service's page: the first service of the shop's catalogue.
const ITEM = SHOP ? ((await services(SHOP))[0]?.slug ?? '') : '';

test('the pages leave out the contact details the shop does not have: no empty mailto: or tel: link, address or contact line', { skip: !SHOP && 'SHOP_URL is not set' }, async () => {
  const main: string = shop.defaultLanguage;
  const paths = [
    ...(shop.languages as string[]).map((language) => prefix(language, main) || '/'),
    '/about',
    ...(shop.legal as Array<{ page: string }>).map((entry) => `/legal/${entry.page}`),
    (await service(SHOP, ITEM, main)).path,
    ...(shop.features.booking ? ['/reserve'] : []),
    ...(shop.features.giftCards || shop.features.promotions ? ['/gift-cards/success?checkout=cs_none'] : []),
  ];
  const problems: string[] = [];
  for (const path of paths) {
    const response = await fetch(`${SHOP}${path}`);
    assert.equal(response.status, 200, path);
    problems.push(...emptyContact(await response.text()).map((problem) => `${path}: ${problem}`));
  }
  assert.deepEqual(problems, []);
});

test('a simulated shop whose address is not this machine says on every page that its payments are not real; any other shop does not', { skip: !SHOP && 'SHOP_URL is not set' }, async () => {
  const host = new URL(shop.siteAddress).hostname;
  const here = ['localhost', '127.0.0.1', '[::1]'].includes(host) || host.endsWith('.localhost');
  const expected = !shop.live && !here;
  const main: string = shop.defaultLanguage;
  for (const path of [...(shop.languages as string[]).map((language) => prefix(language, main) || '/'), '/about', (await service(SHOP, ITEM, main)).path]) {
    const html = await (await fetch(`${SHOP}${path}`)).text();
    assert.equal(/<p[^>]*data-simulated-site/.test(html), expected, `${path}: ${expected ? 'the banner is missing' : 'a banner it should not show'}`);
  }
});
