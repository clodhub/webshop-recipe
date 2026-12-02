import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BookingCTA, ButtonLink, Card, Container, Grid, HeroSection, ItemCard, SectionHeading, TestimonialCard } from '@/ui/primitives';
import { Icon } from '@/ui/icon';
import { Link } from '@/i18n/navigation';
import { catalogue, postalAddress, shop, text } from '@/content';
import { price } from '@/features/money';
import { activeSchedule, hoursText } from '@/features/hours';
import { featuredPromotions } from '@/features/promotions';
import { settings } from '@/config';
import { pathPrefix } from '@/features/language';

export const revalidate = 300;

type Props = { params: Promise<{ locale: string }> };

function fromPrice(options: Array<{ price: number }>, language: string, from: (price: string) => string): string {
  if (options.length === 0) return '';
  const lowest = Math.min(...options.map((option) => option.price));
  return options.length > 1 ? from(price(lowest, language)) : price(lowest, language);
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('Home');
  const common = await getTranslations('Common');
  const categories = catalogue.categories(locale);
  const featured = shop.featured.map((slug) => catalogue.item(slug, locale)).filter((item) => item !== null);
  const promotions = settings.promotions ? await featuredPromotions(locale) : [];
  const { schedule } = await activeSchedule();
  const from = (amount: string) => common('from', { price: amount });
  const href = (path: string) => pathPrefix(locale) + path;

  return (
    <main>
      <HeroSection
        headline={shop.name}
        subheadline={text(shop.tagline, locale)}
        imageSrc={shop.images.hero}
        imageAlt={text(shop.images.heroAlt, locale)}
        cta={<ButtonLink href={href('/services')} size="lg">{t('heroCta')}</ButtonLink>}
      />

      <Container as="section" className="py-20">
        <SectionHeading className="mb-12 text-center">{t('servicesTitle')}</SectionHeading>
        <Grid cols={3}>
          {categories.map((category) => (
            <Link key={category.slug} href={`/services/${category.slug}`} className="group block">
              <Card padding="sm" className="h-full overflow-hidden transition-colors group-hover:border-action-primary">
                {category.image && <img src={category.image} alt="" className="mb-4 aspect-[16/9] w-full rounded-md object-cover" loading="lazy" />}
                <div className="px-2 pb-2 text-center">
                  <h3 className="font-heading text-lg font-semibold text-text-secondary transition-colors group-hover:text-action-primary">{category.name}</h3>
                  <p className="mt-2 text-sm text-text-muted">{common('itemCount', { count: category.itemCount })}</p>
                  {category.minPrice != null && <p className="mt-2 text-sm font-medium text-action-primary">{from(price(category.minPrice, locale))}</p>}
                </div>
              </Card>
            </Link>
          ))}
        </Grid>
      </Container>

      {featured.length > 0 && (
        <section className="bg-surface-default py-20">
          <Container>
            <SectionHeading className="mb-12 text-center">{t('featuredTitle')}</SectionHeading>
            <Grid cols={4}>
              {featured.map((item) => (
                <ItemCard
                  key={item.slug}
                  name={item.title}
                  description={item.summary}
                  price={fromPrice(item.options, locale, from)}
                  href={href(`/services/${item.categorySlug}/${item.slug}`)}
                  icon={item.icon}
                />
              ))}
            </Grid>
          </Container>
        </section>
      )}

      {promotions.length > 0 && (
        <Container as="section" className="py-20">
          <SectionHeading className="mb-12 text-center">{t('promotionsTitle')}</SectionHeading>
          <Grid cols={2}>
            {promotions.map((promotion) => (
              <Card key={promotion.id} padding="lg" className="flex flex-col gap-4">
                {promotion.image && <img src={promotion.image} alt="" className="mb-3 aspect-[16/9] w-full rounded-md object-cover" loading="lazy" />}
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-heading text-xl font-semibold leading-tight text-text-secondary">{promotion.title}</h3>
                  <span className="shrink-0 rounded-full bg-action-primary px-3 py-1 text-sm font-bold text-action-on-primary">
                    {common('percentOff', { percent: promotion.discountPercent })}
                  </span>
                </div>
                {promotion.packSize > 1 && <p className="text-sm font-medium text-action-primary">{common('packOf', { count: promotion.packSize })}</p>}
                <p className="flex-1 text-sm leading-relaxed text-text-muted">{promotion.conditions}</p>
                <ButtonLink href={href(`/gift-cards?promotion=${promotion.id}`)} className="w-full">
                  {t('buyPromotion')}
                </ButtonLink>
              </Card>
            ))}
          </Grid>
          <div className="mt-8 text-center">
            <ButtonLink href={href('/promotions')} variant="secondary">
              {t('allPromotions')}
            </ButtonLink>
          </div>
        </Container>
      )}

      <Container as="section" className="py-20">
        <div className="mx-auto max-w-3xl text-center">
          <SectionHeading className="text-center">{t('aboutTitle', { shop: shop.name })}</SectionHeading>
          <p className="mt-6 text-lg leading-relaxed text-text-muted">{text(shop.description, locale)}</p>
          <div className="mt-8">
            <ButtonLink href={href('/about')} variant="secondary">
              {t('aboutCta')}
            </ButtonLink>
          </div>
        </div>
      </Container>

      {shop.testimonials.length > 0 && (
        <section className="bg-surface-default py-20">
          <Container>
            <SectionHeading className="mb-12 text-center">{t('testimonialsTitle')}</SectionHeading>
            <Grid cols={3}>
              {shop.testimonials.map((testimonial) => (
                <TestimonialCard
                  key={testimonial.name}
                  quote={text(testimonial.quote, locale)}
                  name={testimonial.name}
                  rating={testimonial.rating}
                  ratingLabel={testimonial.rating ? common('stars', { count: testimonial.rating }) : undefined}
                />
              ))}
            </Grid>
          </Container>
        </section>
      )}

      <section className="py-20">
        <Container>
          <SectionHeading className="mb-12 text-center">{t('visitTitle')}</SectionHeading>
          <div className="mx-auto max-w-md space-y-4 text-center">
            {postalAddress() && <p className="text-text-secondary">{postalAddress()}</p>}
            {shop.phone && (
              <p>
                <a href={`tel:${shop.phone.replace(/\s+/g, '')}`} className="text-action-primary hover:text-action-primary-hover">
                  {shop.phone}
                </a>
                {shop.whatsapp && (
                  <>
                    {' · '}
                    <a href={`https://wa.me/${shop.whatsapp.replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="text-action-primary hover:text-action-primary-hover">
                      WhatsApp
                    </a>
                  </>
                )}
              </p>
            )}
            {shop.email && (
              <p>
                <a href={`mailto:${shop.email}`} className="text-action-primary hover:text-action-primary-hover">
                  {shop.email}
                </a>
              </p>
            )}
            <p className="text-text-muted">{hoursText(schedule, locale, { byAppointment: common('byAppointment'), closed: common('closed') })}</p>
          </div>
        </Container>
      </section>

      {settings.booking && <BookingCTA text={t('bookCta')} href={href('/reserve')} icon={<Icon name="calendar" size={22} />} />}
    </main>
  );
}
