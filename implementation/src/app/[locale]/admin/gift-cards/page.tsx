import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container } from '@/ui/primitives';
import { PinGate } from '@/ui/pin-gate';
import { cardCodeForm, giftCardsOffered } from '@/features/gift-cards';
import { formsOffered } from '@/features/forms';
import { shop } from '@/content';
import { settings } from '@/config';
import { GiftCardDesk } from './desk';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> };

// The staff desk (staff PIN; the admin PIN works too). The QR code in a card's email opens it with ?code=.
export default async function GiftCardDeskPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!giftCardsOffered || !formsOffered || !(settings.giftCards || settings.promotions)) notFound();
  const { code } = await searchParams;
  const t = await getTranslations('GiftCardDesk');
  return (
    <PinGate role="staff" title={t('title')}>
      <main>
        <Container className="py-20">
          <GiftCardDesk initialCode={typeof code === 'string' ? code : ''} codeForm={cardCodeForm()} language={locale} timeZone={shop.timeZone} />
        </Container>
      </main>
    </PinGate>
  );
}
