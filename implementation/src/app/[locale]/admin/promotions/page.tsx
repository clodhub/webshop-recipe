import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PinGate } from '@/ui/pin-gate';
import { catalogue } from '@/content';
import { settings } from '@/config';
import { locales } from '@/features/language';
import { promotionLimits, promotionsOffered } from '@/features/promotions';
import { PromotionsAdmin } from './promotions-admin';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

export default async function AdminPromotionsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!promotionsOffered || !settings.promotions) notFound();
  const t = await getTranslations('PromotionsAdmin');
  const items = catalogue.items(locale).map((item) => ({ slug: item.slug, name: item.title, categoryName: catalogue.category(item.categorySlug, locale)?.name ?? item.categorySlug }));
  const categories = catalogue.categories(locale).map((category) => ({ slug: category.slug, name: category.name }));
  return (
    <PinGate role="admin" title={t('title')}>
      <PromotionsAdmin languages={locales} items={items} categories={categories} limits={promotionLimits()} />
    </PinGate>
  );
}
