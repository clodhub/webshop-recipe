import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Container, Grid, ItemCard } from '@/ui/primitives';
import { Link } from '@/i18n/navigation';
import { catalogue, shop } from '@/content';
import { price } from '@/features/money';
import { locales, pathPrefix } from '@/features/language';
import { metadataFor } from '@/features/metadata';

type Props = { params: Promise<{ locale: string; category: string }> };

export function generateStaticParams() {
  return locales.flatMap((locale) => catalogue.categories(locale).map((category) => ({ locale, category: category.slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, category: slug } = await params;
  const category = catalogue.category(slug, locale);
  if (!category) return {};
  const t = await getTranslations({ locale, namespace: 'Catalogue' });
  return metadataFor({ title: `${category.name} | ${shop.name}`, description: t('categoryDescription', { category: category.name, shop: shop.name }), path: `/services/${slug}`, language: locale });
}

export default async function CategoryPage({ params }: Props) {
  const { locale, category: slug } = await params;
  setRequestLocale(locale);
  const category = catalogue.category(slug, locale);
  if (!category || category.items.length === 0) notFound();
  const t = await getTranslations('Catalogue');
  const common = await getTranslations('Common');
  return (
    <main>
      <section className="bg-shop-surface py-16">
        <Container>
          <nav className="mb-4 text-sm text-shop-muted" aria-label={t('breadcrumbs')}>
            <Link href="/" className="hover:text-shop-text-soft">{t('home')}</Link>
            {' › '}
            <Link href="/services" className="hover:text-shop-text-soft">{t('title')}</Link>
            {' › '}
            <span className="text-shop-text-soft">{category.name}</span>
          </nav>
          <h1 className="font-heading text-4xl font-bold text-shop-text-soft md:text-5xl">{category.name}</h1>
        </Container>
      </section>
      <Container className="py-16">
        {category.image && <img src={category.image} alt="" className="mb-12 aspect-[21/9] w-full rounded-md object-cover" />}
        <Grid cols={3}>
          {category.items.map((item) => {
            const lowest = item.options.length ? Math.min(...item.options.map((option) => option.price)) : null;
            const label = lowest === null ? '' : item.options.length > 1 ? common('from', { price: price(lowest, locale) }) : price(lowest, locale);
            return <ItemCard key={item.slug} name={item.title} description={item.description} price={label} href={`${pathPrefix(locale)}/services/${slug}/${item.slug}`} icon={item.icon} />;
          })}
        </Grid>
      </Container>
    </main>
  );
}
