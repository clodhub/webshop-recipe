import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, Notice, SectionHeading } from '@/ui/primitives';
import { PinGate } from '@/ui/pin-gate';
import { MAX_FILE_BYTES, STORAGE_VARIABLES, filesOffered, storageProblem } from '@/features/files';
import { onHostingProvider } from '@/features/host';
import { shop } from '@/content';
import { FilesAdmin } from './files-admin';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

// The staff's files: pictures and documents for the site's pages, uploaded, listed newest first and deleted here.
export default async function AdminFilesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!filesOffered) notFound();
  const t = await getTranslations('Files');
  const problem = storageProblem();
  if (problem) console.error(`The shop cannot keep files: ${problem}`);
  return (
    <PinGate role="staff" title={t('title')}>
      <main>
        <Container className="py-16">
          <div className="mx-auto max-w-4xl">
            <SectionHeading as="h1">{t('title')}</SectionHeading>
            <p className="mb-8 mt-4 text-shop-muted">{t('intro')}</p>
            {problem ? (
              <Notice tone="warning">{t('notConfigured', { variables: STORAGE_VARIABLES.join(', ') })}</Notice>
            ) : (
              <FilesAdmin maximumBytes={MAX_FILE_BYTES} hosted={onHostingProvider} timeZone={shop.timeZone} />
            )}
          </div>
        </Container>
      </main>
    </PinGate>
  );
}
