'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, Grid, Notice } from '@/ui/primitives';

export type ScheduleCard = { id: string; name: string; days: Array<{ name: string; hours: string }> };

export function ScheduleSwitch({ cards, active, updatedAt, timeZone }: { cards: ScheduleCard[]; active: string; updatedAt: string | null; timeZone: string }) {
  const t = useTranslations('ScheduleAdmin');
  const locale = useLocale();
  const [current, setCurrent] = useState({ id: active, updatedAt });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<'error' | 'signedOut' | null>(null);

  async function switchTo(id: string) {
    setBusy(true);
    setFailed(null);
    try {
      const response = await fetch('/api/schedule', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ schedule: id }) });
      if (response.ok) {
        const body = (await response.json()) as { active: string; updatedAt: string };
        setCurrent({ id: body.active, updatedAt: body.updatedAt });
        setConfirming(null);
      } else setFailed(response.status === 401 ? 'signedOut' : 'error');
    } catch {
      setFailed('error');
    }
    setBusy(false);
  }

  return (
    <Grid cols={2}>
      {cards.map((card) => {
        const isActive = card.id === current.id;
        return (
          <Card key={card.id} padding="lg">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-medium text-text-secondary">{card.name}</h2>
              {isActive && <span className="rounded-full border border-status-success px-2 py-0.5 text-xs font-medium text-status-success">{t('activeBadge')}</span>}
            </div>
            <ul className="mt-3 space-y-1 text-sm text-text-muted">
              {card.days.map((day) => (
                <li key={day.name} className="flex justify-between gap-4">
                  <span className="capitalize">{day.name}</span>
                  <span className="text-right text-text-secondary">{day.hours}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              {isActive ? (
                <p className="text-sm text-text-muted">
                  {current.updatedAt
                    ? t('activeSince', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(current.updatedAt)) })
                    : t('activeDefault')}
                </p>
              ) : confirming === card.id ? (
                <div className="space-y-3 border-t border-border-default pt-4">
                  <p className="text-sm text-text-secondary">{t('confirmSwitch')}</p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => switchTo(card.id)}>{busy ? t('switching') : t('confirmYes')}</Button>
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => setConfirming(null)}>{t('confirmNo')}</Button>
                  </div>
                  {failed && <Notice tone="error">{t(failed === 'signedOut' ? 'signedOut' : 'switchError')}</Notice>}
                </div>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => { setFailed(null); setConfirming(card.id); }}>{t('activate')}</Button>
              )}
            </div>
          </Card>
        );
      })}
    </Grid>
  );
}
