import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ButtonLink, Card, Container, SectionHeading } from '@/ui/primitives';
import { Link } from '@/i18n/navigation';
import { shop } from '@/content';
import { settings } from '@/config';
import { pathPrefix } from '@/features/language';
import { metadataFor } from '@/features/metadata';
import { activePromotions, promotionsOffered } from '@/features/promotions';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Promotions' });
  return metadataFor({ title: `${t('title')} | ${shop.name}`, description: t('subtitle'), path: '/promotions', language: locale });
}

// The active promotions: the services each covers and the price of a pack of each length, linked to the service's page
// and to buying the pack as a gift card.
export default async function PromotionsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!promotionsOffered || !settings.promotions) notFound();
  const t = await getTranslations('Promotions');
  const promotions = await activePromotions(locale);
  const gift = (query: string) => `${pathPrefix(locale)}/gift-cards?${query}`;

  return (
    <main>
      <section className="bg-surface-default py-16">
        <Container>
          <div className="text-center">
            <SectionHeading as="h1" className="text-center">{t('title')}</SectionHeading>
            <p className="mt-4 text-text-muted">{t('subtitle')}</p>
          </div>
        </Container>
      </section>

      <Container className="py-16">
        {promotions.length === 0 ? (
          <p className="py-16 text-center text-lg text-text-muted">{t('none')}</p>
        ) : (
          <div className="columns-1 gap-6 sm:columns-2 lg:columns-3">
            {promotions.map((promotion) => (
              <Card key={promotion.id} padding="lg" className="mb-6 flex break-inside-avoid flex-col gap-4">
                {promotion.image && <img src={promotion.image} alt="" className="aspect-[16/9] w-full rounded-md object-cover" loading="lazy" />}
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-heading text-xl font-semibold leading-tight text-text-secondary">{promotion.title}</h2>
                  <span className="shrink-0 rounded-full bg-action-primary px-3 py-1 text-sm font-bold text-action-on-primary">{t('off', { percent: promotion.discountPercent })}</span>
                </div>
                {promotion.packSize > 1 && <p className="text-sm font-medium text-action-primary">{t('packOf', { count: promotion.packSize })}</p>}
                {promotion.items.some((item) => item.rows.length > 0) && (
                  <div className="space-y-3 rounded-md border border-border-default p-3">
                    {promotion.items
                      .filter((item) => item.rows.length > 0)
                      .map((item) => (
                        <div key={item.slug} className="space-y-2">
                          <Link
                            href={`/services/${item.categorySlug}/${item.slug}?promotion=${encodeURIComponent(promotion.id)}`}
                            className="text-xs font-semibold uppercase tracking-wide text-text-secondary hover:text-action-primary"
                          >
                            {item.name}
                          </Link>
                          {item.rows.map((row) => (
                            <div key={`${item.slug}-${row.label}`} className="flex items-center justify-between gap-3 rounded-md border border-border-default px-3 py-2">
                              <span className="flex items-baseline gap-2">
                                <span className="text-sm font-semibold text-action-primary">{row.label}</span>
                                <span className="text-xs text-text-muted line-through">{row.full}</span>
                              </span>
                              <a
                                href={gift(`promotion=${encodeURIComponent(promotion.id)}&item=${encodeURIComponent(item.slug)}${row.minutes ? `&minutes=${row.minutes}` : ''}`)}
                                className="shrink-0 rounded-full bg-action-primary px-3 py-1 text-sm font-bold text-action-on-primary"
                                aria-label={t('buyPackOf', { item: item.name, label: row.label, price: row.pack })}
                              >
                                {row.pack}
                              </a>
                            </div>
                          ))}
                        </div>
                      ))}
                  </div>
                )}
                {promotion.conditions && <p className="text-sm leading-relaxed text-text-muted">{promotion.conditions}</p>}
                <ButtonLink href={gift(`promotion=${encodeURIComponent(promotion.id)}`)} className="w-full">
                  {t('buyNow')}
                </ButtonLink>
              </Card>
            ))}
          </div>
        )}
      </Container>
    </main>
  );
}
