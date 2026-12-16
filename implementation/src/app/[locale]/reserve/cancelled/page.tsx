import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Container, SectionHeading } from '@/ui/primitives';
import { bookingOffered } from '@/features/booking';
import { pathPrefix } from '@/features/language';
import { settings } from '@/config';

type Props = { params: Promise<{ locale: string }> };

// Where the customer lands on leaving the payment page: nothing was charged; the basket is still there to try again.
export default async function ReserveCancelledPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!settings.booking || !bookingOffered) notFound();
  const t = await getTranslations('ReserveCancelled');
  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-lg text-center">
          <SectionHeading as="h1" className="text-center">{t('title')}</SectionHeading>
          <p className="mt-6 text-shop-muted">{t('message')}</p>
          <div className="mt-8 flex justify-center gap-4">
            <ButtonLink href={`${pathPrefix(locale)}/reserve`}>{t('tryAgain')}</ButtonLink>
            <ButtonLink href={`${pathPrefix(locale)}/`} variant="ghost">{t('backHome')}</ButtonLink>
          </div>
        </div>
      </Container>
    </main>
  );
}
