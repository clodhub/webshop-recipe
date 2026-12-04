import { NextResponse, type NextRequest } from 'next/server';
import { catalogue } from '@/content';
import { defaultLocale, languageFor, pathPrefix } from '@/features/language';

// Every category and item name in one language, for the header search (the browser filters them as the person types).
export function GET(request: NextRequest) {
  const language = languageFor(request.nextUrl.searchParams.get('language') ?? defaultLocale);
  const prefix = pathPrefix(language);
  const entries = [
    ...catalogue.categories(language).map((category) => ({ kind: 'category' as const, name: category.name, href: `/services/${category.slug}` })),
    ...catalogue.items(language).map((item) => ({ kind: 'item' as const, name: item.title, href: `/services/${item.categorySlug}/${item.slug}` })),
  ];
  return NextResponse.json({ language, prefix, entries });
}
