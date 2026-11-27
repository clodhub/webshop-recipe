import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, SectionHeading } from '@/ui/primitives';
import { PinGate } from '@/ui/pin-gate';
import { mailOffered } from '@/features/mail';
import { settings } from '@/config';
import { OutboxList } from './outbox-list';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// The owner's view of the emails the shop would have sent, while it is not live.
export default async function AdminOutboxPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!mailOffered || settings.live) notFound();
  const t = await getTranslations('Outbox');
  return (
    <PinGate role="admin" title={t('title')}>
      <main>
        <Container className="py-16">
          <div className="mx-auto max-w-4xl">
            <SectionHeading as="h1">{t('title')}</SectionHeading>
            <p className="mb-8 mt-4 text-shop-muted">{t('intro')}</p>
            <OutboxList />
          </div>
        </Container>
      </main>
    </PinGate>
  );
}
