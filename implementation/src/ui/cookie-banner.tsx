'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { acceptAll, consentSettings, createConsentStore, rejectAll } from '@/features/consent';
import { Link } from '@/i18n/navigation';

const settings = consentSettings();
const categories = settings.categories;

export function CookieBanner() {
  const t = useTranslations('CookieConsent');
  const [visible, setVisible] = useState(false);
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const store = useMemo(
    () =>
      typeof document === 'undefined'
        ? null
        : createConsentStore({ document, name: settings.cookieName, categories, maxAgeDays: settings.maxAgeDays, hostname: location.hostname }),
    [],
  );

  useEffect(() => {
    const current = store?.current();
    if (!current) setVisible(true);
    else setChoices(Object.fromEntries(categories.map((category) => [category, Boolean(current[category])])));
  }, [store]);

  if (!visible || !store) return null;
  const save = (consent: Record<string, boolean>) => {
    store.save({ ...consent, essential: true });
    setVisible(false);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-[100] p-4" role="dialog" aria-label={t('title')}>
      <div className="mx-auto max-w-2xl rounded-lg border border-border-default bg-surface-default p-6 shadow-lg">
        <h2 className="font-heading text-lg font-semibold text-text-secondary">{t('title')}</h2>
        <p className="mt-2 text-sm text-text-muted">
          {t('description')}{' '}
          <Link href="/legal/cookies" className="underline">
            {t('policy')}
          </Link>
        </p>
        <div className="mt-4 space-y-2">
          <label className="flex items-center gap-3 text-sm text-text-muted">
            <input type="checkbox" checked disabled className="accent-[var(--colour-action-primary)]" />
            {t('essential')}
          </label>
          {categories.map((category) => (
            <label key={category} className="flex cursor-pointer items-center gap-3 text-sm text-text-muted">
              <input
                type="checkbox"
                checked={Boolean(choices[category])}
                onChange={(event) => setChoices({ ...choices, [category]: event.target.checked })}
                className="accent-[var(--colour-action-primary)]"
              />
              {t.has(`category.${category}`) ? t(`category.${category}`) : category}
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => save(acceptAll(categories))} className="rounded-md bg-action-primary px-4 py-2 text-sm font-medium text-action-on-primary hover:bg-action-primary-hover">
            {t('acceptAll')}
          </button>
          <button onClick={() => save({ ...choices })} className="rounded-md border border-action-primary px-4 py-2 text-sm font-medium text-action-primary">
            {t('acceptSelected')}
          </button>
          <button onClick={() => save(rejectAll(categories))} className="rounded-md border border-border-default px-4 py-2 text-sm font-medium text-text-muted hover:text-text-secondary">
            {t('rejectAll')}
          </button>
        </div>
      </div>
    </div>
  );
}
