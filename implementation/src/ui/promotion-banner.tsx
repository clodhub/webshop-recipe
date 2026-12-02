'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { buttonClasses, Card } from './primitives';

type Offer = {
  id: string;
  title: string;
  conditions: string;
  packSize: number;
  discountPercent: number;
  rows: Array<{ label: string; minutes: number | null; full: string; pack: string }>;
};

// Shown on an item page opened from a promotion (?promotion=<id>): the pack prices for this item, and the way to buy one.
export function PromotionBanner({ itemSlug }: { itemSlug: string }) {
  const search = useSearchParams();
  const t = useTranslations('Promotions');
  const promotionId = search.get('promotion');
  const [offer, setOffer] = useState<Offer | null>(null);

  useEffect(() => {
    if (!promotionId) return setOffer(null);
    let active = true;
    fetch(`/api/promotions/${encodeURIComponent(promotionId)}?item=${encodeURIComponent(itemSlug)}&language=${encodeURIComponent(document.documentElement.lang)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((value: Offer | null) => active && setOffer(value))
      .catch(() => active && setOffer(null));
    return () => {
      active = false;
    };
  }, [promotionId, itemSlug]);

  if (!offer) return null;
  const buy = (minutes: number | null) =>
    `/gift-cards?promotion=${encodeURIComponent(offer.id)}&item=${encodeURIComponent(itemSlug)}${minutes ? `&minutes=${minutes}` : ''}`;
  return (
    <Card padding="lg" className="mb-10 border-action-primary">
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-action-primary">{t('special')}</p>
            <h2 className="mt-1 font-heading text-xl font-semibold text-text-secondary">{offer.title}</h2>
          </div>
          <span className="shrink-0 rounded-full bg-action-primary px-3 py-1 text-sm font-bold text-action-on-primary">{t('off', { percent: offer.discountPercent })}</span>
        </div>
        {offer.packSize > 1 && <p className="text-sm font-medium text-action-primary">{t('packOf', { count: offer.packSize })}</p>}
        {offer.rows.length > 0 && (
          <div className="space-y-2 rounded-md border border-border-default p-3">
            {offer.rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <span className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold text-action-primary">{row.label}</span>
                  <span className="text-xs text-text-muted line-through">{row.full}</span>
                </span>
                <Link href={buy(row.minutes)} className="shrink-0 rounded-full bg-action-primary px-3 py-1 text-sm font-bold text-action-on-primary">
                  {row.pack}
                </Link>
              </div>
            ))}
          </div>
        )}
        <p className="text-sm leading-relaxed text-text-muted">{offer.conditions}</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/promotions" className={buttonClasses('secondary')}>
            {t('backToPromotions')}
          </Link>
          <Link href={buy(null)} className={buttonClasses('primary')}>
            {t('buyNow')}
          </Link>
        </div>
      </div>
    </Card>
  );
}
