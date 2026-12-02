'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { CatalogueSearch } from './catalogue-search';

type Features = { booking: boolean; giftCards: boolean; promotions: boolean; memberPricing: boolean; simulatedEmail: boolean; files: boolean };
type Role = 'admin' | 'staff' | null;

// The menu's two icons come drawn from the layout, each labelled from the shop's texts: the icon collection stays on the server.
export function SiteHeader({ shopName, logo, features, languages, icons }: {
  shopName: string; logo: string | null; features: Features; languages: string[]; icons: { menu: ReactNode; close: ReactNode };
}) {
  const t = useTranslations('Header');
  const ls = useTranslations('LanguageSwitcher');
  const outbox = useTranslations('Outbox');
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [role, setRole] = useState<Role>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/session')
      .then((response) => (response.ok ? response.json() : { role: null }))
      .then((value: { role: Role }) => active && setRole(value.role))
      .catch(() => active && setRole(null));
    return () => {
      active = false;
    };
  }, []);

  const links = [
    { label: t('home'), href: '/' },
    { label: t('services'), href: '/services' },
    { label: t('about'), href: '/about' },
    ...(features.giftCards ? [{ label: t('giftCards'), href: '/gift-cards' }] : []),
    ...(features.promotions ? [{ label: t('promotions'), href: '/promotions' }] : []),
    ...(features.booking ? [{ label: t('book'), href: '/reserve' }] : []),
  ];
  const admin = role === 'admin';
  const staffLinks = role
    ? [
        ...(admin ? [{ label: t('manageSchedule'), href: '/admin/schedule' }] : []),
        ...(features.promotions && admin ? [{ label: t('managePromotions'), href: '/admin/promotions' }] : []),
        ...(features.memberPricing && admin ? [{ label: t('manageMembers'), href: '/admin/member-pricing' }] : []),
        ...(features.giftCards && admin ? [{ label: t('createGift'), href: '/admin/gift-cards/create' }] : []),
        ...(features.giftCards || features.promotions ? [{ label: t('giftCardDesk'), href: '/admin/gift-cards' }] : []),
        ...(features.files ? [{ label: t('manageFiles'), href: '/admin/files' }] : []),
        ...(features.simulatedEmail && admin ? [{ label: outbox('menu'), href: '/admin/outbox' }] : []),
      ]
    : [];

  const switcher =
    languages.length > 1 ? (
      <select
        value={locale}
        onChange={(event) => router.replace(pathname, { locale: event.target.value })}
        aria-label={ls('label')}
        className="rounded-md border border-action-primary bg-surface-default px-2 py-1 text-sm text-text-secondary"
      >
        {languages.map((code) => (
          <option key={code} value={code}>
            {ls(code)}
          </option>
        ))}
      </select>
    ) : null;

  const all = [...links, ...staffLinks];
  return (
    <header
      className="sticky top-0 z-50 border-b border-border-default backdrop-blur-sm"
      style={{ backgroundColor: 'color-mix(in srgb, var(--colour-surface-base) 92%, transparent)' }}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3 font-heading text-xl font-bold text-action-primary">
          {logo && <img src={logo} alt="" className="h-10 w-auto" />}
          <span>{shopName}</span>
        </Link>
        <nav className="hidden items-center gap-5 lg:flex" aria-label={t('navigation')}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className="whitespace-nowrap text-sm text-text-muted transition-colors hover:text-text-secondary">
              {link.label}
            </Link>
          ))}
          <CatalogueSearch />
          {switcher}
        </nav>
        <button
          type="button"
          className="p-2 text-text-muted hover:text-text-secondary lg:hidden"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
        >
          <span className={menuOpen ? 'hidden' : 'flex'}>{icons.menu}</span>
          <span className={menuOpen ? 'flex' : 'hidden'}>{icons.close}</span>
        </button>
      </div>
      {staffLinks.length > 0 && (
        <nav className="hidden border-t border-border-default lg:block" aria-label={t('staffNavigation')}>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-5 gap-y-1 px-4 py-1.5 sm:px-6 lg:px-8">
            {staffLinks.map((link) => (
              <Link key={link.href} href={link.href} className="whitespace-nowrap text-xs text-text-muted transition-colors hover:text-text-secondary">
                {link.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
      {menuOpen && (
        <nav className="border-t border-border-default bg-surface-base px-4 pb-4 lg:hidden" aria-label={t('navigation')}>
          <div className="border-b border-border-default py-3">
            <CatalogueSearch />
          </div>
          {all.map((link) => (
            <Link key={link.href} href={link.href} className="block border-b border-border-default py-3 text-text-muted last:border-0 hover:text-text-secondary">
              {link.label}
            </Link>
          ))}
          {switcher && <div className="pt-3">{switcher}</div>}
        </nav>
      )}
    </header>
  );
}
