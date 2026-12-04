import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Card, Container, SectionHeading } from '@/ui/primitives';
import { Icon } from '@/ui/icon';
import { bookingOffered } from '@/features/booking';
import { pathPrefix } from '@/features/language';
import { settings } from '@/config';
import { SuccessStatus } from './success-status';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ checkout?: string; booked?: string }> };

// Where the customer lands after paying the deposit (?checkout=<id>) or after a booking with nothing to pay (?booked=1).
export default async function ReserveSuccessPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!settings.booking || !bookingOffered) notFound();
  const { checkout, booked } = await searchParams;
  const t = await getTranslations('ReserveSuccess');
  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-lg text-center">
          <SectionHeading as="h1" className="text-center">{t('title')}</SectionHeading>
          <Card padding="lg" className="mt-8">
            <SuccessStatus checkout={typeof checkout === 'string' ? checkout : ''} booked={booked === '1'} confirmedIcon={<Icon name="check" size={40} />} />
          </Card>
          <div className="mt-8 flex justify-center gap-4">
            <ButtonLink href={`${pathPrefix(locale)}/reserve`} variant="secondary">{t('bookAgain')}</ButtonLink>
            <ButtonLink href={`${pathPrefix(locale)}/`} variant="ghost" className="gap-2"><Icon name="arrow-left" size={18} />{t('backHome')}</ButtonLink>
          </div>
        </div>
      </Container>
    </main>
  );
}
