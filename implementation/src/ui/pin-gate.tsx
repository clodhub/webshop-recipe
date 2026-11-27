'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Container, Notice, inputClass } from './primitives';

type Role = 'admin' | 'staff';

// Shows its children to a browser signed in with the role (admin also passes a staff gate); otherwise asks for the PIN.
export function PinGate({ role, title, children }: { role: Role; title: string; children: ReactNode }) {
  const t = useTranslations('Admin');
  const [state, setState] = useState<'checking' | 'open' | 'locked'>('checking');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/admin/session', { cache: 'no-store' })
      .then((response) => response.json())
      .then((value: { role: Role | null }) => setState(value.role === 'admin' || value.role === role ? 'open' : 'locked'))
      .catch(() => setState('locked'));
  }, [role]);

  async function submit(event: { preventDefault(): void }) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const response = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, pin }) });
    setBusy(false);
    if (response.ok) {
      setPin('');
      setState('open');
      return;
    }
    const body = (await response.json().catch(() => ({}))) as { error?: string; retryAfter?: number };
    if (body.error === 'TOO_MANY_ATTEMPTS') setError(t('pinTooMany', { minutes: Math.max(1, Math.ceil((body.retryAfter ?? 60) / 60)) }));
    else setError(body.error === 'NOT_CONFIGURED' ? t('pinNotConfigured') : body.error === 'FAILED' ? t('pinFailed') : t('pinWrong'));
  }

  if (state === 'open') return <>{children}</>;
  return (
    <main>
      <Container className="py-24">
        <Card padding="lg" className="mx-auto max-w-sm">
          <h1 className="font-heading text-2xl font-bold text-shop-text-soft">{title}</h1>
          {state === 'checking' ? (
            <p className="mt-4 text-shop-muted">{t('checking')}</p>
          ) : (
            <form onSubmit={submit} className="mt-6 space-y-4">
              <label className="block text-sm text-shop-muted" htmlFor="pin">
                {role === 'admin' ? t('adminPin') : t('staffPin')}
              </label>
              <input id="pin" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value)} className={inputClass} />
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" disabled={busy || !pin} className="w-full">
                {t('enter')}
              </Button>
            </form>
          )}
        </Card>
      </Container>
    </main>
  );
}
