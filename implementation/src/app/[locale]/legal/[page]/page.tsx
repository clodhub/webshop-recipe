import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { Container } from '@/ui/primitives';
import { legalPage, legalPages, shop } from '@/content';
import { locales } from '@/features/language';
import { metadataFor } from '@/features/metadata';

type Props = { params: Promise<{ locale: string; page: string }> };

export function generateStaticParams() {
  return locales.flatMap((locale) => legalPages().map((page) => ({ locale, page })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, page: name } = await params;
  const document = legalPage(name, locale);
  if (!document) return {};
  return metadataFor({ title: `${document.title} | ${shop.name}`, description: document.title, path: `/legal/${name}`, language: locale });
}

export default async function LegalPage({ params }: Props) {
  const { locale, page: name } = await params;
  setRequestLocale(locale);
  const document = legalPage(name, locale);
  if (!document) notFound();
  return (
    <main>
      <section className="bg-surface-default py-16">
        <Container>
          <h1 className="text-center font-heading text-4xl font-bold text-text-secondary md:text-5xl">{document.title}</h1>
        </Container>
      </section>
      <Container className="py-16">
        <article className="prose-shop mx-auto max-w-3xl" dangerouslySetInnerHTML={{ __html: document.html }} />
      </Container>
    </main>
  );
}
