import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Card, Container, Grid, ItemCard, PricingTable, SectionHeading } from '@/ui/primitives';
import { PromotionBanner } from '@/ui/promotion-banner';
import { Link } from '@/i18n/navigation';
import { catalogue, shop } from '@/content';
import { price } from '@/features/money';
import { locales, pathPrefix } from '@/features/language';
import { metadataFor } from '@/features/metadata';
import { settings } from '@/config';

type Props = { params: Promise<{ locale: string; category: string; item: string }> };

export function generateStaticParams() {
  return locales.flatMap((locale) => catalogue.items(locale).map((item) => ({ locale, category: item.categorySlug, item: item.slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, category, item: slug } = await params;
  const item = catalogue.item(slug, locale);
  if (!item) return {};
  return metadataFor({ title: `${item.title} | ${shop.name}`, description: item.description, path: `/services/${category}/${slug}`, language: locale, image: item.image ?? undefined });
}

export default async function ItemPage({ params }: Props) {
  const { locale, category: categorySlug, item: slug } = await params;
  setRequestLocale(locale);
  const item = catalogue.item(slug, locale);
  if (!item || item.categorySlug !== categorySlug) notFound();
  const category = catalogue.category(categorySlug, locale);
  const t = await getTranslations('Catalogue');
  const common = await getTranslations('Common');
  const related = (category?.items ?? []).filter((other) => other.slug !== slug).slice(0, 3);
  const lowest = item.options.length ? Math.min(...item.options.map((option) => option.price)) : null;
  const priceLabel = (options: Array<{ price: number }>) => {
    if (!options.length) return '';
    const minimum = Math.min(...options.map((option) => option.price));
    return options.length > 1 ? common('from', { price: price(minimum, locale) }) : price(minimum, locale);
  };

  return (
    <main>
      <section className="bg-shop-surface py-16">
        <Container>
          <nav className="mb-4 text-sm text-shop-muted" aria-label={t('breadcrumbs')}>
            <Link href="/" className="hover:text-shop-text-soft">{t('home')}</Link>
            {' › '}
            <Link href="/services" className="hover:text-shop-text-soft">{t('title')}</Link>
            {' › '}
            <Link href={`/services/${categorySlug}`} className="hover:text-shop-text-soft">{category?.name ?? categorySlug}</Link>
            {' › '}
            <span className="text-shop-text-soft">{item.title}</span>
          </nav>
          <div className="flex flex-col md:flex-row md:items-start md:gap-10">
            <div className="flex min-w-0 flex-1 items-start gap-6">
              {item.icon && (
                <span className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-xl bg-shop-raised">
                  <img src={item.icon} alt="" className="h-14 w-14" />
                </span>
              )}
              <div>
                <h1 className="font-heading text-3xl font-bold text-shop-text-soft md:text-4xl">{item.title}</h1>
                <p className="mt-4 text-lg text-shop-muted">{item.description}</p>
              </div>
            </div>
            {item.image && <img src={item.image} alt={item.title} className="mt-8 aspect-[4/3] w-full shrink-0 rounded-md object-cover md:mt-0 md:w-80 lg:w-96" />}
          </div>
        </Container>
      </section>

      <Container className="py-16">
        {settings.promotions && (
          <Suspense fallback={null}>
            <PromotionBanner itemSlug={item.slug} />
          </Suspense>
        )}
        <div className="grid gap-12 lg:grid-cols-3">
          <div className="space-y-12 lg:col-span-2">
            {item.options.length > 0 && (
              <section>
                <h2 className="mb-4 font-heading text-xl font-semibold text-shop-text-soft">{t('prices')}</h2>
                <Card>
                  <PricingTable rows={item.options.map((option) => ({ label: option.label, price: price(option.price, locale) }))} labels={{ option: t('option'), price: t('price') }} />
                </Card>
              </section>
            )}
            {item.benefits.length > 0 && (
              <section>
                <h2 className="mb-4 font-heading text-xl font-semibold text-shop-text-soft">{t('benefits')}</h2>
                <ul className="space-y-2">
                  {item.benefits.map((benefit) => (
                    <li key={benefit} className="flex items-start gap-3">
                      <span className="mt-1 text-shop-accent" aria-hidden="true">✓</span>
                      <span className="text-shop-muted">{benefit}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {item.whatToExpect && (
              <section>
                <h2 className="mb-4 font-heading text-xl font-semibold text-shop-text-soft">{t('whatToExpect')}</h2>
                <p className="leading-relaxed text-shop-muted">{item.whatToExpect}</p>
              </section>
            )}
            {item.recommendedFor.length > 0 && (
              <section>
                <h2 className="mb-4 font-heading text-xl font-semibold text-shop-text-soft">{t('recommendedFor')}</h2>
                <ul className="list-disc space-y-2 pl-6 text-shop-muted">
                  {item.recommendedFor.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </section>
            )}
            {item.aftercare.length > 0 && (
              <section>
                <h2 className="mb-4 font-heading text-xl font-semibold text-shop-text-soft">{t('aftercare')}</h2>
                <ul className="list-disc space-y-2 pl-6 text-shop-muted">
                  {item.aftercare.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <aside>
            <Card padding="lg" className="sticky top-24">
              <h2 className="mb-4 font-heading text-lg font-semibold text-shop-text-soft">{settings.booking ? t('bookTitle') : t('askTitle')}</h2>
              {lowest !== null && <p className="mb-4 text-2xl font-bold text-shop-accent">{priceLabel(item.options)}</p>}
              {settings.booking ? (
                <ButtonLink href={`${pathPrefix(locale)}/reserve?item=${encodeURIComponent(item.slug)}`} size="lg" className="w-full">
                  {t('bookCta')}
                </ButtonLink>
              ) : shop.email || shop.phone ? (
                // Asked by email, or by phone when the shop has no email address.
                <ButtonLink
                  href={shop.email ? `mailto:${shop.email}?subject=${encodeURIComponent(item.title)}` : `tel:${shop.phone!.replace(/\s+/g, '')}`}
                  size="lg"
                  className="w-full"
                >
                  {t('askCta')}
                </ButtonLink>
              ) : null}
              {settings.giftCards && (
                <ButtonLink href={`${pathPrefix(locale)}/gift-cards?item=${encodeURIComponent(item.slug)}`} variant="secondary" className="mt-3 w-full">
                  {t('giveCta')}
                </ButtonLink>
              )}
            </Card>
          </aside>
        </div>
        {related.length > 0 && (
          <section className="mt-20">
            <SectionHeading as="h2">{t('related')}</SectionHeading>
            <Grid cols={3} className="mt-8">
              {related.map((other) => (
                <ItemCard key={other.slug} name={other.title} description={other.description} price={priceLabel(other.options)} href={`${pathPrefix(locale)}/services/${categorySlug}/${other.slug}`} icon={other.icon} />
              ))}
            </Grid>
          </section>
        )}
      </Container>
    </main>
  );
}
