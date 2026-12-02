import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { settings } from '@/config';
import { legalPages, shop } from '@/content';

export async function SiteFooter({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'Footer' });
  const navigation = [
    { label: t('home'), href: '/' },
    { label: t('services'), href: '/services' },
    { label: t('about'), href: '/about' },
    ...(settings.giftCards ? [{ label: t('giftCards'), href: '/gift-cards' }] : []),
    ...(settings.promotions ? [{ label: t('promotions'), href: '/promotions' }] : []),
    ...(settings.booking ? [{ label: t('book'), href: '/reserve' }] : []),
  ];
  const legal = legalPages().map((name) => ({ label: t.has(`legal.${name}`) ? t(`legal.${name}`) : name, href: `/legal/${name}` }));
  // A contact detail the shop does not have is left out, and so is the column when it has none.
  const contact = Boolean(shop.email || shop.phone || shop.social?.length);
  return (
    <footer className="border-t border-border-default bg-surface-base">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          <div>
            <h2 className="text-sm font-semibold text-text-secondary">{t('navigation')}</h2>
            <ul className="mt-3 space-y-2">
              {navigation.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-text-muted hover:text-text-secondary">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {legal.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-text-secondary">{t('legalTitle')}</h2>
              <ul className="mt-3 space-y-2">
                {legal.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-sm text-text-muted hover:text-text-secondary">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {contact && (
            <div className="col-span-2">
              <h2 className="text-sm font-semibold text-text-secondary">{t('contact')}</h2>
              <ul className="mt-3 space-y-2 text-sm text-text-muted">
                {shop.email && (
                  <li>
                    <a href={`mailto:${shop.email}`} className="hover:text-text-secondary">
                      {shop.email}
                    </a>
                  </li>
                )}
                {shop.phone && (
                  <li>
                    <a href={`tel:${shop.phone.replace(/\s+/g, '')}`} className="hover:text-text-secondary">
                      {shop.phone}
                    </a>
                  </li>
                )}
                {(shop.social ?? []).map((link) => (
                  <li key={link.href}>
                    <a href={link.href} target="_blank" rel="noopener noreferrer" className="hover:text-text-secondary">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="mt-8 border-t border-border-default pt-8 text-sm text-text-muted">
          {t('copyright', { year: new Date().getFullYear(), shop: shop.legalName || shop.name })}
        </p>
      </div>
    </footer>
  );
}
