import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Container } from '@/ui/primitives';
import { page, shop, text } from '@/content';
import { metadataFor } from '@/features/metadata';
import { pathPrefix } from '@/features/language';
import { settings } from '@/config';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const about = page('about', locale);
  const t = await getTranslations({ locale, namespace: 'Pages' });
  return metadataFor({ title: `${about?.title ?? t('aboutTitle')} | ${shop.name}`, description: text(shop.description, locale), path: '/about', language: locale });
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('Pages');
  const about = page('about', locale);
  return (
    <main>
      <section className="bg-surface-default py-16">
        <Container>
          <h1 className="text-center font-heading text-4xl font-bold text-text-secondary md:text-5xl">{about?.title ?? t('aboutTitle')}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-center text-lg text-text-muted">{text(shop.tagline, locale)}</p>
        </Container>
      </section>
      <Container className="py-16">
        <article className="prose-shop mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: about?.html ?? `<p>${text(shop.description, locale)}</p>` }} />
        {settings.booking && (
          <div className="mt-12 text-center">
            <ButtonLink href={`${pathPrefix(locale)}/reserve`} size="lg">
              {t('bookCta')}
            </ButtonLink>
          </div>
        )}
      </Container>
    </main>
  );
}
