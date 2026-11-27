import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Container, SectionHeading } from '@/ui/primitives';
import { giftCardsOffered } from '@/features/gift-cards';
import { pathPrefix } from '@/features/language';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ promotion?: string; item?: string; minutes?: string }> };

// The buyer left the payment page: nothing was charged. A pack's "try again" goes back to the same pack.
export default async function GiftCardCancelPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!giftCardsOffered) notFound();
  const query = await searchParams;
  const t = await getTranslations('GiftCardCancel');
  const prefix = pathPrefix(locale);
  const again = new URLSearchParams();
  for (const key of ['promotion', 'item', 'minutes'] as const) {
    const value = query[key];
    if (typeof value === 'string' && value) again.set(key, value);
  }
  const retry = `${prefix}/gift-cards${again.size ? `?${again.toString()}` : ''}`;
  return (
    <main>
      <Container className="py-20">
        <div className="mx-auto max-w-lg text-center">
          <SectionHeading className="text-center">{t('title')}</SectionHeading>
          <p className="mt-6 text-shop-muted">{t('message')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <ButtonLink href={retry}>{t('tryAgain')}</ButtonLink>
            <ButtonLink href={prefix || '/'} variant="ghost">{t('backHome')}</ButtonLink>
          </div>
        </div>
      </Container>
    </main>
  );
}
