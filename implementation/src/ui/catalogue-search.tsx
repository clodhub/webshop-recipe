'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

type Entry = { kind: 'category' | 'item'; name: string; href: string };

export function CatalogueSearch() {
  const t = useTranslations('CatalogueSearch');
  const locale = useLocale();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/catalogue/search?language=${encodeURIComponent(locale)}`)
      .then((response) => response.json())
      .then((data: { entries: Entry[] }) => active && setEntries(data.entries))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [locale]);

  useEffect(() => {
    function outside(event: MouseEvent) {
      if (container.current && !container.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, []);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? entries.filter((entry) => words.every((word) => entry.name.toLowerCase().includes(word))) : [];

  return (
    <div ref={container} className="relative">
      <input
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(event.target.value.trim().length > 0);
        }}
        onFocus={() => query.trim() && setOpen(true)}
        placeholder={t('placeholder')}
        aria-label={t('placeholder')}
        className="w-full rounded-md border border-border-default bg-surface-default px-3 py-1.5 text-sm text-text-secondary placeholder:text-text-muted focus:border-action-primary focus:outline-none"
      />
      {open && found.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-72 w-full min-w-64 overflow-y-auto rounded-md border border-border-default bg-surface-default shadow-lg">
          {found.map((entry) => (
            <li key={`${entry.kind}-${entry.href}`}>
              <Link href={entry.href} className="flex items-center justify-between gap-3 px-3 py-2 text-sm text-text-secondary hover:bg-surface-raised">
                <span className="truncate">{entry.name}</span>
                <span className="shrink-0 rounded bg-surface-base px-1.5 py-0.5 text-[11px] text-text-muted">
                  {entry.kind === 'category' ? t('category') : t('item')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {open && words.length > 0 && found.length === 0 && (
        <div className="absolute z-50 mt-1 w-full min-w-64 rounded-md border border-border-default bg-surface-default px-3 py-2.5 text-sm text-text-muted shadow-lg">
          {t('noResults')}
        </div>
      )}
    </div>
  );
}
