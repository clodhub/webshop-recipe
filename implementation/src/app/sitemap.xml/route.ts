import { catalogue, legalPages } from '@/content';
import { defaultLocale } from '@/features/language';
import { sitemap } from '@/features/metadata';
import { settings } from '@/config';

export const dynamic = 'force-static';

export function GET() {
  const paths = [
    '/',
    '/services',
    ...catalogue.categories(defaultLocale).map((category) => `/services/${category.slug}`),
    ...catalogue.items(defaultLocale).map((item) => `/services/${item.categorySlug}/${item.slug}`),
    '/about',
    ...(settings.giftCards ? ['/gift-cards'] : []),
    ...(settings.promotions ? ['/promotions'] : []),
    ...(settings.booking ? ['/reserve'] : []),
    ...legalPages().map((name) => `/legal/${name}`),
  ];
  return new Response(sitemap(paths), { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
