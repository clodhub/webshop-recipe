// Page metadata, the business's structured data, the sitemap and robots rules (site-metadata), filled from the shop's content.
import { installedSettings, jsonLdScript, localBusiness, pageMetadata, robotsTxt, sitemapXml } from '../../components/site-metadata/server/index.ts';
import { settings } from '../config.ts';
import { shop, text } from '../content/index.ts';
import { defaultLocale, locales } from './language.ts';

export function metadataFor(input: { title: string; description: string; path: string; language: string; image?: string }) {
  return pageMetadata({
    title: input.title,
    description: input.description,
    siteName: shop.name,
    siteAddress: settings.siteAddress,
    path: input.path,
    language: input.language,
    languages: locales,
    defaultLanguage: defaultLocale,
    image: input.image ?? shop.images.hero,
  });
}

// The address without its blank parts: a field the shop leaves empty in content/shop.json is not given.
function filled<T extends object>(address: T | undefined): T | undefined {
  if (!address) return undefined;
  return Object.fromEntries(Object.entries(address).filter(([, value]) => typeof value !== 'string' || value.trim() !== '')) as T;
}

export function businessScript(openingHours: string[], language: string): string {
  return jsonLdScript(
    localBusiness(
      {
        name: shop.name,
        url: settings.siteAddress,
        telephone: shop.phone || undefined,
        email: shop.email,
        address: filled(shop.address),
        geo: shop.geo,
        priceRange: shop.priceRange,
        openingHours,
        image: shop.images.hero ? new URL(shop.images.hero, settings.siteAddress).toString() : undefined,
        description: text(shop.description, language),
        sameAs: (shop.social ?? []).map((link) => link.href),
      },
      installedSettings().businessType,
    ),
  );
}

export function sitemap(paths: string[]): string {
  return sitemapXml(settings.siteAddress, paths.map((path) => ({ path, languages: locales })), defaultLocale);
}

export function robots(): string {
  return robotsTxt(settings.siteAddress, ['/admin', '/api', '/reservations', '/inscribe', '/simulated-checkout']);
}
