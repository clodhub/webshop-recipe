import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Card, Container, SectionHeading } from '@/ui/primitives';
import { Icon } from '@/ui/icon';
import { giftCardsOffered } from '@/features/gift-cards';
import { pathPrefix } from '@/features/language';
import { shop } from '@/content';
import { settings } from '@/config';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ pack?: string }> };

// After the payment page: the card itself is issued when the payment provider confirms the payment, then emailed.
export default async function GiftCardSuccessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!giftCardsOffered) notFound();
  const pack = (await searchParams).pack === '1';
  const t = await getTranslations('GiftCardSuccess');
  const prefix = pathPrefix(locale);
  return (
    <main>
      <Container className="py-20">
        <div className="mx-auto max-w-lg text-center">
          <SectionHeading className="text-center">{t('title')}</SectionHeading>
          <Card padding="lg" className="mt-8">
            <div className="mb-4 flex justify-center text-status-success"><Icon name="check" size={40} /></div>
            <p className="text-lg text-text-secondary">{pack ? t('messagePack') : t('message')}</p>
            <p className="mt-4 text-text-muted">{shop.email ? t('emailNote', { email: shop.email }) : t('emailNoteNoEmail')}</p>
          </Card>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            {settings.giftCards && <ButtonLink href={`${prefix}/gift-cards`} variant="secondary">{t('buyAnother')}</ButtonLink>}
            <ButtonLink href={prefix || '/'} variant="ghost" className="gap-2"><Icon name="arrow-left" size={18} />{t('backHome')}</ButtonLink>
          </div>
        </div>
      </Container>
    </main>
  );
}
