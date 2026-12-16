import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container } from '@/ui/primitives';
import { PinGate } from '@/ui/pin-gate';
import { giftCardChoices, giftCardsOffered } from '@/features/gift-cards';
import { locales } from '@/features/language';
import { settings } from '@/config';
import { FreeGiftForm } from './free-gift';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// The admin's free gift (admin PIN): a card the shop gives away, emailed like a bought one.
export default async function FreeGiftPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!giftCardsOffered || !settings.giftCards) notFound();
  const t = await getTranslations('GiftCardCreate');
  const choices = giftCardChoices(locale);
  return (
    <PinGate role="admin" title={t('title')}>
      <main>
        <Container className="py-20">
          <FreeGiftForm language={locale} languages={locales} minimum={choices.settings.minimumAmount} maximum={choices.settings.maximumAmount}
            digits={choices.digits} items={choices.items} />
        </Container>
      </main>
    </PinGate>
  );
}
