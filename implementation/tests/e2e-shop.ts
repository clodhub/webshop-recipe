// What the end-to-end tests read from the running shop instead of assuming it: the languages it offers, its services and
// their lengths, a service's name, page and prices, the shop's name and map point, and amounts in the shop's own form. No
// test names a service or a category of the content: each picks them from the shop's catalogue (the first service with a
// 60-minute option, the first offered at home, ...), so they run against the example content and against a shop's own.
import assert from 'node:assert/strict';

// The languages the storefront has texts for; a shop offers one or more of them.
export const LANGUAGES = ['en', 'es', 'fr', 'de'];

export type Languages = { main: string; others: string[]; offered: string[]; missing: string[] };

// The shop's languages, probed on one of its pages: the main language's prefixed address redirects to the plain one,
// another language it offers answers under its prefix, and a language it does not offer is not found.
export async function languages(shop: string, page: string): Promise<Languages> {
  let main = '';
  const others: string[] = [];
  const missing: string[] = [];
  for (const language of LANGUAGES) {
    const response = await fetch(`${shop}/${language}${page}`, { redirect: 'manual' });
    await response.arrayBuffer();
    if (response.status >= 300 && response.status < 400) main = language;
    else if (response.status === 200) others.push(language);
    else missing.push(language);
  }
  assert.ok(main, `one of ${LANGUAGES.join(', ')} is the main language: its /<language>${page} redirects to ${page || '/'}`);
  return { main, others, offered: [main, ...others], missing };
}

// The path prefix of a language: none for the main one.
export const prefix = (language: string, main: string): string => (language === main ? '' : `/${language}`);

// The language a page says it is in, and the text of its first heading.
export const pageLanguage = (html: string): string | null => /<html[^>]*\slang="([^"]+)"/.exec(html)?.[1] ?? null;
export const heading = (html: string): string => (/<h1[^>]*>([^<]+)</.exec(html)?.[1] ?? '').trim();

const decode = (text: string): string =>
  text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");

// A service as the shop's catalogue route serves it: its slug, category, name in the asked language, the lengths of its options,
// and whether the shop offers it at home and as a gift.
export type ShopService = { slug: string; categorySlug: string; name: string; minutes: number[]; atHome: boolean; asGift: boolean };

export async function services(shop: string, language = 'en'): Promise<ShopService[]> {
  const answer = (await (await fetch(`${shop}/api/v1/catalogue?language=${language}`)).json()) as {
    categories: Array<{ items: Array<{ slug: string; categorySlug: string; title: string; options: Array<{ minutes: number | null }>; atHome: boolean; asGift: boolean }> }>;
  };
  return answer.categories.flatMap((category) => category.items.map((item) => ({
    slug: item.slug, categorySlug: item.categorySlug, name: item.title, atHome: item.atHome, asGift: item.asGift,
    minutes: item.options.flatMap((option) => (option.minutes === null ? [] : [option.minutes])),
  })));
}

// The first service with an option of `minutes` that also passes `when`, in the shop's order.
export async function serviceWith(shop: string, minutes: number, when: (service: ShopService) => boolean = () => true, what = ''): Promise<ShopService> {
  const found = (await services(shop)).find((service) => service.minutes.includes(minutes) && when(service));
  assert.ok(found, `the shop offers a service with a ${minutes}-minute option${what ? ` ${what}` : ''}`);
  return found;
}

// A service of the catalogue in a language: its name and the path of its page, from the header search the shop serves.
export async function service(shop: string, slug: string, language: string): Promise<{ name: string; path: string }> {
  const answer = (await (await fetch(`${shop}/api/catalogue/search?language=${language}`)).json()) as {
    prefix: string; entries: Array<{ kind: string; name: string; href: string }>;
  };
  const found = answer.entries.find((entry) => entry.kind === 'item' && entry.href.endsWith(`/${slug}`));
  assert.ok(found, `the catalogue has ${slug}`);
  return { name: found.name, path: `${answer.prefix}${found.href}` };
}

// The price table of a service's page: each row's label, the minutes it names and its price as the page shows it.
export function priceRows(html: string): Array<{ label: string; minutes: number | null; price: string }> {
  const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? '';
  return [...body.matchAll(/<tr[^>]*>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<\/tr>/g)].map(([, label, price]) => {
    const minutes = /\d+/.exec(label);
    return { label: decode(label), minutes: minutes ? Number(minutes[0]) : null, price: decode(price) };
  });
}

// The shop's name and map point, from the structured data on its home page.
export async function business(shop: string): Promise<{ name: string; point: { lat: number; lng: number } | null }> {
  const html = await (await fetch(`${shop}/`)).text();
  const script = /<script type="application\/ld\+json">([^<]+)<\/script>/.exec(html);
  assert.ok(script, "the home page has the business's structured data");
  const data = JSON.parse(script[1]) as { name: string; geo?: { latitude: number; longitude: number } };
  return { name: data.name, point: data.geo ? { lat: data.geo.latitude, lng: data.geo.longitude } : null };
}

const minorDigits = (currency: string): number =>
  new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;

// An amount in minor units as the shop shows it (its money component): the currency's narrow sign, and no decimals for a
// whole amount.
export function money(amount: number, currency: string, language: string): string {
  const digits = minorDigits(currency);
  const fraction = amount % 10 ** digits === 0 ? 0 : digits;
  return new Intl.NumberFormat(language, {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: fraction, maximumFractionDigits: fraction,
  }).format(amount / 10 ** digits);
}

// The units of currency a shown price holds, whatever the currency: 75 for "€75" or "CHF 75", 37.5 for "37,50 €".
export function unitsShown(text: string, language: string): number {
  const decimal = new Intl.NumberFormat(language).formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.';
  const kept = [...text].filter((character) => (character >= '0' && character <= '9') || character === decimal).join('');
  return Number(kept.replace(decimal, '.'));
}

// What a page or an email shows of a contact detail the shop does not have: a mailto: or tel: link with nothing to write to
// or call, an empty line in a block of lines, an empty value in the structured data, and text where an empty detail left
// its punctuation behind (a space before a full stop or a comma, empty brackets, a colon or comma with nothing after it).
// Each is described with the text around it; none for a page that leaves empty details out.
export function emptyContact(html: string): string[] {
  const found: string[] = [];
  for (const [, scheme, target] of html.matchAll(/href="(mailto:|tel:)([^"]*)"/g)) {
    if (!decode(target).split('?')[0].trim()) found.push(`an empty ${scheme} link`);
  }
  for (const [line] of html.matchAll(/.{0,60}<br\s*\/?>\s*(?:<br\s*\/?>|<\/(?:div|p|td)>).{0,20}/g)) found.push(`an empty line: ${line}`);
  for (const [value] of html.matchAll(/"(?:email|telephone|streetAddress|addressLocality|postalCode|addressRegion)":""/g)) found.push(`structured data ${value}`);
  const text = decode(html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ');
  for (const [around] of text.matchAll(/.{0,40}(?:\s[.,](?=\s|$)|\(\s*[,)]|[:,]\s*[.,)])/g)) found.push(`"${around.trim()}"`);
  return found;
}
