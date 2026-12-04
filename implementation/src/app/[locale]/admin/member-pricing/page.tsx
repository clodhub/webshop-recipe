import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PinGate } from '@/ui/pin-gate';
import { catalogue, shop } from '@/content';
import { settings } from '@/config';
import { locales } from '@/features/language';
import { memberLimits, memberPricingOffered } from '@/features/member-pricing';
import { MembersAdmin } from './members-admin';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> };

// The owner's member plans and members; with ?code=, one member, which staff may look up too (the QR code in a member's
// email opens it).
export default async function AdminMemberPricingPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { code } = await searchParams;
  setRequestLocale(locale);
  if (!memberPricingOffered || !settings.memberPricing) notFound();
  const t = await getTranslations('MembersAdmin');
  const items = catalogue.items(locale).map((item) => ({
    slug: item.slug,
    categorySlug: item.categorySlug,
    name: item.title,
    categoryName: catalogue.category(item.categorySlug, locale)?.name ?? item.categorySlug,
    options: item.options.filter((option) => option.minutes !== null).map((option) => ({ label: option.label, minutes: option.minutes as number, price: option.price })),
  }));
  const categories = catalogue.categories(locale).map((category) => ({ slug: category.slug, name: category.name }));
  const lookup = typeof code === 'string' && code.trim() !== '' ? code.trim() : null;
  return (
    <PinGate role={lookup ? 'staff' : 'admin'} title={t('title')}>
      <MembersAdmin languages={locales} items={items} categories={categories} limits={memberLimits()} code={lookup} timeZone={shop.timeZone} />
    </PinGate>
  );
}
