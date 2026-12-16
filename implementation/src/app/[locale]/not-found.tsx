import { useTranslations } from 'next-intl';
import { ButtonLink, Container } from '@/ui/primitives';

export default function NotFound() {
  const t = useTranslations('Common');
  return (
    <main>
      <Container className="py-32 text-center">
        <h1 className="font-heading text-4xl font-bold text-shop-text-soft">{t('notFoundTitle')}</h1>
        <p className="mt-4 text-shop-muted">{t('notFound')}</p>
        <div className="mt-8">
          <ButtonLink href="/">{t('backHome')}</ButtonLink>
        </div>
      </Container>
    </main>
  );
}
