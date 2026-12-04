import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, Container, Notice } from '@/ui/primitives';
import { Icon } from '@/ui/icon';
import { giftCardChoices, giftCardSettings, giftCardsOffered, packChoices } from '@/features/gift-cards';
import { emailVerificationOffered } from '@/features/email-verification';
import { metadataFor } from '@/features/metadata';
import { pathPrefix } from '@/features/language';
import { shop } from '@/content';
import { settings } from '@/config';
import { PurchaseForm } from './purchase-form';
import { VerifyLanding } from './verify-landing';

export const dynamic = 'force-dynamic';

type Search = { promotion?: string; item?: string; minutes?: string; verify?: string; email?: string };
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Search> };

const one = (value: unknown): string => (typeof value === 'string' ? value : '');

export async function generateMetadata({ params }: Pick<Props, 'params'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'GiftCards' });
  return metadataFor({ title: `${t('title')} | ${shop.name}`, description: t('subtitle'), path: '/gift-cards', language: locale });
}

// Gift cards for an amount or a service, and the packs of the shop's promotions (?promotion=<id>, with item and minutes).
export default async function GiftCardsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!giftCardsOffered || !(settings.giftCards || settings.promotions)) notFound();
  const query = await searchParams;
  const t = await getTranslations('GiftCards');
  if (emailVerificationOffered && one(query.verify) && one(query.email)) {
    return <VerifyLanding email={one(query.email)} code={one(query.verify)} giftCardsPath={settings.giftCards ? `${pathPrefix(locale)}/gift-cards` : null} />;
  }

  const minutes = /^\d{1,4}$/.test(one(query.minutes)) ? Number(query.minutes) : null;
  const preselect = { item: one(query.item) || null, minutes };
  const promotionId = one(query.promotion);
  const validityDays = giftCardSettings().validityDays;
  const back = <Icon name="arrow-left" size={18} />;
  let form;
  let heading = t('title');
  let subheading = t('subtitle');

  if (promotionId) {
    if (!settings.promotions) notFound();
    const pack = await packChoices(promotionId, locale);
    if (!pack.ok) {
      const known = ['NOT_FOUND', 'INACTIVE', 'NOT_COVERED', 'NOT_OFFERED'].includes(pack.code);
      return (
        <main>
          <Container className="py-20">
            <Card padding="lg" className="mx-auto max-w-md text-center">
              <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('packTitle')}</h1>
              <div className="mt-6">
                <Notice tone="warning">{known ? t(`errors.${pack.code}`) : t('errors.FAILED')}</Notice>
              </div>
              <a href={`${pathPrefix(locale)}/promotions`} className="mt-6 inline-block text-action-primary underline">{t('allPromotions')}</a>
            </Card>
          </Container>
        </main>
      );
    }
    heading = t('packTitle');
    subheading = t('packSubtitle', { count: pack.packSize, percent: pack.discountPercent });
    form = (
      <PurchaseForm language={locale} verification={emailVerificationOffered} validityDays={validityDays} gift={null} preselect={preselect} backIcon={back}
        pack={{ promotionId: pack.promotionId, title: pack.title, conditions: pack.conditions, packSize: pack.packSize, discountPercent: pack.discountPercent, items: pack.items }} />
    );
  } else {
    if (!settings.giftCards) notFound();
    const choices = giftCardChoices(locale);
    form = (
      <PurchaseForm language={locale} verification={emailVerificationOffered} validityDays={validityDays} pack={null} preselect={preselect} backIcon={back}
        gift={{ minimum: choices.settings.minimumAmount, maximum: choices.settings.maximumAmount, digits: choices.digits, presets: choices.presets, items: choices.items }} />
    );
  }

  return (
    <main>
      <section className="bg-surface-default py-16">
        <Container>
          <h1 className="text-center font-heading text-4xl font-bold text-text-secondary md:text-5xl">{heading}</h1>
          <p className="mt-4 text-center text-lg text-text-muted">{subheading}</p>
        </Container>
      </section>
      <Container className="py-16">{form}</Container>
    </main>
  );
}
