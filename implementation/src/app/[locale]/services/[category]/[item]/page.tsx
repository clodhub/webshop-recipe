import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Card, Container, Grid, ItemCard, PricingTable, SectionHeading } from '@/ui/primitives';
import { PromotionBanner } from '@/ui/promotion-banner';
import { Icon } from '@/ui/icon';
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
  return metadataFor({ title: `${item.title} | ${shop.name}`, description: item.summary, path: `/services/${category}/${slug}`, language: locale, image: item.image ?? undefined });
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
      <section className="bg-surface-default py-16">
        <Container>
          <nav className="mb-4 text-sm text-text-muted" aria-label={t('breadcrumbs')}>
            <Link href="/" className="hover:text-text-secondary">{t('home')}</Link>
            {' › '}
            <Link href="/services" className="hover:text-text-secondary">{t('title')}</Link>
            {' › '}
            <Link href={`/services/${categorySlug}`} className="hover:text-text-secondary">{category?.name ?? categorySlug}</Link>
            {' › '}
            <span className="text-text-secondary">{item.title}</span>
          </nav>
          <div className="flex flex-col md:flex-row md:items-start md:gap-10">
            <div className="flex min-w-0 flex-1 items-start gap-6">
              {item.icon && (
                <span className="flex h-20 w-20 flex-shrink-0 items-center justify-center rounded-xl bg-surface-raised">
                  <img src={item.icon} alt="" className="h-14 w-14" />
                </span>
              )}
              <div>
                <h1 className="font-heading text-3xl font-bold text-text-secondary md:text-4xl">{item.title}</h1>
                <p className="mt-4 text-lg text-text-muted">{item.summary}</p>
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
                <h2 className="mb-4 font-heading text-xl font-semibold text-text-secondary">{t('prices')}</h2>
                <Card>
                  <PricingTable rows={item.options.map((option) => ({ label: option.label, price: price(option.price, locale) }))} labels={{ option: t('option'), price: t('price') }} />
                </Card>
              </section>
            )}
            {item.sections.map((section, index) => (
              <section key={`${index}-${section.heading}`}>
                <h2 className="mb-4 font-heading text-xl font-semibold text-text-secondary">{section.heading}</h2>
                {section.paragraphs.map((paragraph, at) => (
                  <p key={at} className="mb-4 leading-relaxed text-text-muted">{paragraph}</p>
                ))}
                {section.bullets.length > 0 && (
                  <ul className="list-disc space-y-2 pl-6 text-text-muted">
                    {section.bullets.map((bullet, at) => (
                      <li key={at}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
          <aside>
            <Card padding="lg" className="sticky top-24">
              <h2 className="mb-4 font-heading text-lg font-semibold text-text-secondary">{settings.booking ? t('bookTitle') : t('askTitle')}</h2>
              {lowest !== null && <p className="mb-4 text-2xl font-bold text-action-primary">{priceLabel(item.options)}</p>}
              {settings.booking ? (
                <ButtonLink href={`${pathPrefix(locale)}/reserve?item=${encodeURIComponent(item.slug)}`} size="lg" className="w-full gap-3">
                  <Icon name="calendar" size={22} />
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
                <ItemCard key={other.slug} name={other.title} description={other.summary} price={priceLabel(other.options)} href={`${pathPrefix(locale)}/services/${categorySlug}/${other.slug}`} icon={other.icon} />
              ))}
            </Grid>
          </section>
        )}
      </Container>
    </main>
  );
}
