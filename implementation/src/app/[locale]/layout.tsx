import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '@/i18n/routing';
import { fontCss, themeCss } from '@/features/theme';
import { activeSchedule, schemaHours } from '@/features/hours';
import { businessScript, metadataFor } from '@/features/metadata';
import { shop, text } from '@/content';
import { isLocal, settings } from '@/config';
import { mailOffered } from '@/features/mail';
import { filesOffered } from '@/features/files';
import { Icon } from '@/ui/icon';
import { SiteHeader } from '@/ui/site-header';
import { SiteFooter } from '@/ui/site-footer';
import { CookieBanner } from '@/ui/cookie-banner';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return { title: shop.name };
  const t = await getTranslations({ locale, namespace: 'Meta' });
  return {
    ...metadataFor({ title: t('title', { shop: shop.name }), description: text(shop.description, locale), path: '/', language: locale }),
    icons: shop.images.logo ? { icon: shop.images.logo } : undefined,
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const { schedule } = await activeSchedule();
  const common = await getTranslations({ locale, namespace: 'Common' });
  const header = await getTranslations({ locale, namespace: 'Header' });
  return (
    <html lang={locale}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: fontCss }} />
        <style dangerouslySetInnerHTML={{ __html: themeCss }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: businessScript(schemaHours(schedule), locale) }} />
      </head>
      <body className="bg-surface-base font-body text-text-secondary antialiased">
        <NextIntlClientProvider>
          {!settings.live && !isLocal() && (
            <p role="status" data-simulated-site className="border-b border-status-warning bg-surface-default px-4 py-2 text-center text-sm font-medium text-status-warning">
              {common('simulatedSite')}
            </p>
          )}
          <SiteHeader
            shopName={shop.name}
            logo={shop.images.logo ?? null}
            features={{
              booking: settings.booking, giftCards: settings.giftCards, promotions: settings.promotions, memberPricing: settings.memberPricing,
              simulatedEmail: mailOffered && !settings.live, files: filesOffered,
            }}
            languages={routing.locales as string[]}
            icons={{ menu: <Icon name="menu" label={header('openMenu')} size={24} />, close: <Icon name="x" label={header('closeMenu')} size={24} /> }}
          />
          {children}
          <SiteFooter locale={locale} />
          <CookieBanner />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
