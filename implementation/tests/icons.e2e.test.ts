// The shop's icons against a running copy of the shop: every icon is drawn by the installed icon collection (lucide-icons or
// tabler-icons, whichever fills the icons slot), the menu's open and close icons stand alone with their labels from the shop's
// texts in each of its languages, and an icon beside text is hidden from assistive technology.
//   SHOP_URL=http://localhost:3104 node --test tests/icons.e2e.test.ts
// The expected markup comes from the installed collection itself, through src/features/icons.ts; the pages are read as the
// server renders them. GET /api/v1/shop says which features the shop offers; the pages of the others are skipped.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { iconMarkup, type IconName } from '../src/features/icons.ts';
import { LANGUAGES, prefix, services } from './e2e-shop.ts';

const SHOP = (process.env.SHOP_URL ?? '').replace(/\/+$/, '');
const shop = SHOP ? await (await fetch(`${SHOP}/api/v1/shop`)).json() : null;
const served = { skip: !SHOP && 'SHOP_URL is not set' };
const COMMON: IconName[] = ['arrow-left', 'arrow-right', 'calendar', 'check', 'mail', 'menu', 'minus', 'plus', 'search', 'shopping-cart', 'user', 'x'];

// The shop's texts for the header in a language, English filling a gap as the shop does.
function header(language: string): Record<string, string> {
  const read = (code: string) => JSON.parse(readFileSync(new URL(`../messages/${code}/common.json`, import.meta.url), 'utf8')).Header as Record<string, string>;
  return { ...read('en'), ...(LANGUAGES.includes(language) ? read(language) : {}) };
}

async function page(path: string): Promise<string> {
  const response = await fetch(`${SHOP}${path}`);
  assert.equal(response.status, 200, path);
  return response.text();
}

// An icon as the page has it: the collection's markup in the span src/ui/icon.tsx puts it in.
const drawn = (html: string, name: IconName, options: { size?: number; label?: string }) => html.includes(`>${iconMarkup(name, options)}</span>`);

test('the collection draws every common icon as an outline in the text colour, hidden beside text or named alone', () => {
  for (const name of COMMON) {
    const plain = iconMarkup(name, { size: 20 });
    assert.match(plain, /^<svg [^>]*viewBox="0 0 24 24"[^>]*>.*<\/svg>$/s, name);
    assert.match(plain, / stroke="currentColor"/, name);
    assert.match(plain, / aria-hidden="true"/, name);
    assert.match(plain, /<(path|circle|rect|line|polyline)\b/, `${name} draws something`);
    const named = iconMarkup(name, { size: 24, label: 'Ouvrir le menu' });
    assert.match(named, / role="img" aria-label="Ouvrir le menu"/, name);
    assert.doesNotMatch(named, /aria-hidden/, name);
  }
});

test("every language's texts label the menu's open and close icons", () => {
  for (const language of LANGUAGES) {
    const texts = header(language);
    for (const key of ['openMenu', 'closeMenu']) assert.ok(texts[key]?.trim(), `${language}: Header.${key}`);
    if (language !== 'en') assert.notEqual(texts.openMenu, header('en').openMenu, `${language}: Header.openMenu is not translated`);
  }
});

test("the menu's open and close icons carry their labels in each of the shop's languages", served, async () => {
  for (const language of shop.languages as string[]) {
    const html = await page(prefix(language, shop.defaultLanguage) || '/');
    const texts = header(language);
    assert.ok(drawn(html, 'menu', { size: 24, label: texts.openMenu }), `${language}: the open icon labelled "${texts.openMenu}"`);
    assert.ok(drawn(html, 'x', { size: 24, label: texts.closeMenu }), `${language}: the close icon labelled "${texts.closeMenu}"`);
    // The button is named by its icon alone.
    assert.match(html, /<button type="button" class="[^"]*lg:hidden" aria-expanded="false">/, `${language}: the menu button has no label of its own`);
  }
});

test('the booking, basket, back and confirmation icons are drawn beside their texts', served, async (context) => {
  const main: string = shop.defaultLanguage;
  if (!shop.features.booking && !shop.features.giftCards) return context.skip('the shop takes no bookings and sells no gift cards');
  if (shop.features.booking) {
    assert.ok(drawn(await page('/'), 'calendar', { size: 22 }), 'the home page: the booking icon');
    const item = (await services(SHOP, main))[0];
    assert.ok(item, 'the shop has a service');
    assert.ok(drawn(await page(`/services/${item.categorySlug}/${item.slug}`), 'calendar', { size: 22 }), "a service's page: the booking icon");
    assert.ok(drawn(await page('/reserve'), 'shopping-cart', { size: 20 }), 'the booking page: the basket icon');
    const confirmed = await page('/reserve/success?booked=1');
    assert.ok(drawn(confirmed, 'check', { size: 40 }), 'a confirmed booking: the confirmation icon');
    assert.ok(drawn(confirmed, 'arrow-left', { size: 18 }), 'a confirmed booking: the back icon');
  }
  if (shop.features.giftCards || shop.features.promotions) {
    const bought = await page('/gift-cards/success?checkout=cs_none');
    assert.ok(drawn(bought, 'check', { size: 40 }), 'a gift card bought: the confirmation icon');
    assert.ok(drawn(bought, 'arrow-left', { size: 18 }), 'a gift card bought: the back icon');
  }
});
