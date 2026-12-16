// Turns the shop's content folder into src/generated/content.json before each build: the catalogue in every language the
// site offers (with the shop-catalogue component) and the text pages (about, legal) as HTML. It stops, with a non-zero
// exit, at an item or a price table row without a price in the shop's currency (scripts/price-rule.ts), at a shop that
// offers home visits without its map position, or has one that does not read (scripts/position-rule.ts), and at a live
// shop that still shows the recipe's example content or images (scripts/placeholder-rule.ts). A page's line whose shop
// detail is empty is left out (scripts/page-fill.ts).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCatalogues } from './catalogue-authoring/build.ts';
import { installedSettings as moneySettings, parseMoney } from '../components/money/web/index.ts';
import { settings } from '../src/config.ts';
import { defaultLocale, locales } from '../src/features/language.ts';
import { renderMarkdown } from '../src/lib/markdown.ts';
import { fillPage } from './page-fill.ts';
import { placeholderFiles, placeholderImages, placeholderRule } from './placeholder-rule.ts';
import { positionRule } from './position-rule.ts';
import { priceRule } from './price-rule.ts';
import { fontFiles, tokens } from '../components/theme/web/index.ts';
import { writeThemeAssets } from './theme-assets.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
writeThemeAssets(root, join(root, 'public'), fontFiles(tokens(), 'web'));
const content = join(root, 'content');
const currency = moneySettings().currency;

const built = await buildCatalogues({
  root: join(content, 'catalogue'),
  languages: locales,
  fileLanguage: defaultLocale,
  currency,
  parsePrice: parseMoney,
  assets: {
    iconDir: join(root, 'public/images/catalogue/icons'),
    iconUrl: '/images/catalogue/icons',
    imageDir: join(root, 'public/images/catalogue/items'),
    imageUrl: '/images/catalogue/items',
    categoryImageDir: join(root, 'public/images/catalogue/categories'),
    categoryImageUrl: '/images/catalogue/categories',
  },
});
const shop = JSON.parse(readFileSync(join(content, 'shop.json'), 'utf8')) as {
  name: string; legalName?: string; email: string; phone?: string;
  address?: { street?: string; city?: string; postalCode?: string; region?: string }; geo?: unknown; images?: { logo?: string; hero?: string };
};
const prices = priceRule(built, currency);
// The shop offers home visits when the design has their slot (the adapter, not its stand-in) and the setting is on.
const position = positionRule(shop, settings.homeVisits && existsSync(join(root, 'components', 'home-visits')));
// The example files and images the shop would show: a live shop refuses them, a simulated one builds with them.
const examples = placeholderFiles(root, { languages: locales, fileLanguage: defaultLocale, defaultLanguage: defaultLocale });
const exampleImages = placeholderImages(root, [shop.images?.logo, shop.images?.hero, ...Object.values(built.catalogues).flatMap((catalogue) =>
  catalogue.categories.flatMap((category) => [category.image, ...category.items.flatMap((item) => [item.image, item.icon])]))]);
const placeholders = settings.live ? placeholderRule(examples, exampleImages) : [];
for (const warning of prices.warnings) console.warn(`catalogue: ${warning}`);
if (!settings.live && examples.length + exampleImages.length > 0) {
  console.warn(`content: ${examples.length} files and ${exampleImages.length} images are the recipe's examples; a live shop refuses to build with them`);
}
if (built.errors.length || prices.refusal.length || position.length || placeholders.length) {
  for (const error of built.errors) console.error(`catalogue: ${error}`);
  for (const line of prices.refusal) console.error(line);
  for (const line of position) console.error(line);
  for (const line of placeholders) console.error(line);
  process.exit(1);
}

// %shop.name%, %shop.legalName%, %shop.email%, %shop.phone% and %shop.address% in a page are the shop's own details.
const address = shop.address
  ? [shop.address.street, [shop.address.postalCode, shop.address.city].filter(Boolean).join(' '), shop.address.region].filter(Boolean).join(', ')
  : '';
const details: Record<string, string> = {
  name: shop.name, legalName: shop.legalName || shop.name, email: shop.email ?? '', phone: shop.phone ?? '', address,
};

// content/pages/<name>.<language>.md and content/legal/<name>.<language>.md; a page missing in a language uses the default's.
function pages(folder: string): Record<string, Record<string, { title: string; html: string }>> {
  const directory = join(content, folder);
  const out: Record<string, Record<string, { title: string; html: string }>> = {};
  if (!existsSync(directory)) return out;
  for (const file of readdirSync(directory).sort()) {
    const match = /^([a-z0-9-]+)\.([a-z]{2})\.md$/.exec(file);
    if (!match) continue;
    const [, name, language] = match;
    (out[name] ??= {})[language] = renderMarkdown(fillPage(readFileSync(join(directory, file), 'utf8'), details, `${folder}/${file}`));
  }
  for (const [name, byLanguage] of Object.entries(out)) {
    const fallback = byLanguage[defaultLocale] ?? Object.values(byLanguage)[0];
    for (const language of locales) byLanguage[language] ??= fallback;
    if (!byLanguage[defaultLocale]) console.warn(`pages: ${folder}/${name} has no ${defaultLocale} text`);
  }
  return out;
}

const generated = join(root, 'src/generated');
mkdirSync(generated, { recursive: true });
const document = { catalogues: built.catalogues, pages: pages('pages'), legal: pages('legal') };
writeFileSync(join(generated, 'content.json'), JSON.stringify(document) + '\n');
const items = Object.values(built.catalogues)[0]?.categories.reduce((sum, category) => sum + category.items.length, 0) ?? 0;
console.log(`content: ${items} items in ${locales.join(', ')}; pages ${Object.keys(document.pages).join(', ') || 'none'}; legal ${Object.keys(document.legal).join(', ') || 'none'}`);
