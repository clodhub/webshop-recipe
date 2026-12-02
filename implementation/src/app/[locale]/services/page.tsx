import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Card, Container, Grid } from '@/ui/primitives';
import { Link } from '@/i18n/navigation';
import { catalogue, shop } from '@/content';
import { price } from '@/features/money';
import { metadataFor } from '@/features/metadata';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Catalogue' });
  return metadataFor({ title: t('metaTitle', { shop: shop.name }), description: t('metaDescription', { shop: shop.name }), path: '/services', language: locale });
}

export default async function ServicesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('Catalogue');
  const common = await getTranslations('Common');
  return (
    <main>
      <section className="bg-surface-default py-16">
        <Container>
          <h1 className="text-center font-heading text-4xl font-bold text-text-secondary md:text-5xl">{t('title')}</h1>
        </Container>
      </section>
      <Container className="py-16">
        <Grid cols={3}>
          {catalogue.categories(locale).map((category) => (
            <Link key={category.slug} href={`/services/${category.slug}`} className="group block">
              <Card padding="sm" className="h-full overflow-hidden transition-colors group-hover:border-action-primary">
                {category.image && <img src={category.image} alt="" className="mb-4 aspect-[16/9] w-full rounded-md object-cover" loading="lazy" />}
                <div className="px-2 pb-2 text-center">
                  <h2 className="font-heading text-xl font-semibold text-text-secondary transition-colors group-hover:text-action-primary">{category.name}</h2>
                  <p className="mt-2 text-text-muted">{common('itemCount', { count: category.itemCount })}</p>
                  {category.minPrice != null && <p className="mt-3 text-sm font-medium text-action-primary">{common('from', { price: price(category.minPrice, locale) })}</p>}
                </div>
              </Card>
            </Link>
          ))}
        </Grid>
      </Container>
    </main>
  );
}
