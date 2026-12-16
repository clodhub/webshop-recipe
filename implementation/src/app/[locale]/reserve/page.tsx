import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, SectionHeading } from '@/ui/primitives';
import { Icon } from '@/ui/icon';
import { bookingDates, bookingOffered } from '@/features/booking';
import { geocodingConfigured, homeVisitTerms, homeVisitsOffered } from '@/features/home-visits';
import { giftCardsOffered } from '@/features/gift-cards';
import { memberPricingOffered } from '@/features/member-pricing';
import { metadataFor } from '@/features/metadata';
import { pathPrefix } from '@/features/language';
import { catalogue, shop } from '@/content';
import { settings } from '@/config';
import { ReserveForm, type BookableItem } from './reserve-form';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const escapeText = (value: string) => value.replace(/[&<>"]/g, (character) => `&#${character.charCodeAt(0)};`);

// OpenStreetMap's tiles with its credit, or another provider's (MAP_TILE_URL) with the credit line it asks for
// (MAP_TILE_ATTRIBUTION, HTML as the provider gives it). The credit always matches the tiles shown.
function mapTiles(contributors: string): { tiles: string; attribution: string } {
  const url = process.env.MAP_TILE_URL;
  const credit = process.env.MAP_TILE_ATTRIBUTION?.trim();
  if (url && url.startsWith('https://') && credit) return { tiles: url, attribution: credit };
  if (url) console.error('MAP_TILE_URL is ignored: it needs an https address and MAP_TILE_ATTRIBUTION, the credit line its provider asks for.');
  return { tiles: OSM_TILES, attribution: `&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> ${escapeText(contributors)}` };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Reserve' });
  return metadataFor({ title: `${t('title')} | ${shop.name}`, description: t('subtitle'), path: '/reserve', language: locale });
}

export default async function ReservePage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!settings.booking || !bookingOffered) notFound();
  const query = await searchParams;
  const one = (name: string) => {
    const value = query[name];
    return (Array.isArray(value) ? value[0] : value) ?? '';
  };
  const t = await getTranslations('Reserve');
  const dates = await bookingDates();
  const items: BookableItem[] = catalogue
    .items(locale)
    .map((item) => ({
      slug: item.slug,
      title: item.title,
      categorySlug: item.categorySlug,
      options: item.options.filter((option) => option.minutes !== null).map((option) => ({ minutes: option.minutes as number, price: option.price })),
    }))
    .filter((item) => item.options.length > 0);
  const visits = homeVisitsOffered ? homeVisitTerms() : null;
  const map = mapTiles(t('mapContributors'));

  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-xl">
          <SectionHeading as="h1">{t('title')}</SectionHeading>
          <p className="mb-8 mt-4 text-shop-muted">{t('subtitle')}</p>
          <ReserveForm
            items={items}
            dates={dates}
            homeVisits={visits ? { ...visits, geocoding: geocodingConfigured(), ...map } : null}
            features={{ giftCards: giftCardsOffered, memberPricing: settings.memberPricing && memberPricingOffered }}
            initial={{ item: one('item'), minutes: one('minutes'), locked: one('locked') === 'true', gift: one('gift'), member: one('member') }}
            contact={{ email: shop.email, phone: shop.phone ?? '' }}
            termsHref={`${pathPrefix(locale)}/legal/terms`}
            homeHref={`${pathPrefix(locale)}/`}
            icons={{ basket: <Icon name="shopping-cart" />, back: <Icon name="arrow-left" size={18} /> }}
          />
        </div>
      </Container>
    </main>
  );
}
