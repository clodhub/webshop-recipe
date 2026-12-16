import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, SectionHeading } from '@/ui/primitives';
import { bookingOffered } from '@/features/booking';
import { pathPrefix } from '@/features/language';
import { settings } from '@/config';
import { CancelBooking } from './cancel-booking';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ token?: string }> };

// The cancellation link of a booking email: the customer's or the owner's token.
export default async function CancelReservationPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!settings.booking || !bookingOffered) notFound();
  const { token } = await searchParams;
  const t = await getTranslations('ReservationCancel');
  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-md">
          <SectionHeading as="h1" className="text-center">{t('title')}</SectionHeading>
          <CancelBooking token={typeof token === 'string' ? token : ''} bookHref={`${pathPrefix(locale)}/reserve`} homeHref={`${pathPrefix(locale)}/`} />
        </div>
      </Container>
    </main>
  );
}
