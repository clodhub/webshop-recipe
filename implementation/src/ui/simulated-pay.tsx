'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Notice } from './primitives';

export function SimulatedPay({ id, paid }: { id: string; paid: boolean }) {
  const t = useTranslations('SimulatedCheckout');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function act(action: 'pay' | 'cancel') {
    setBusy(true);
    setError('');
    const response = await fetch('/api/payments/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) });
    const body = (await response.json().catch(() => ({}))) as { redirect?: string; error?: string };
    if (body.redirect) {
      window.location.assign(body.redirect);
      return;
    }
    setBusy(false);
    setError(t('failed'));
  }

  if (paid) return <p className="mt-6 text-shop-muted">{t('alreadyPaid')}</p>;
  return (
    <div className="mt-6 space-y-3">
      {error && <Notice tone="error">{error}</Notice>}
      <Button className="w-full" disabled={busy} onClick={() => act('pay')}>
        {t('pay')}
      </Button>
      <Button variant="ghost" className="w-full" disabled={busy} onClick={() => act('cancel')}>
        {t('cancel')}
      </Button>
    </div>
  );
}
