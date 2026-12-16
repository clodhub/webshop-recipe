'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Card, Container, Notice } from './primitives';
import { Form } from './form';

type Role = 'admin' | 'staff';

// Shows its children to a browser signed in with the role (admin also passes a staff gate); otherwise asks for the PIN in a form
// of the forms slot.
export function PinGate({ role, title, children }: { role: Role; title: string; children: ReactNode }) {
  const t = useTranslations('Admin');
  const [state, setState] = useState<'checking' | 'open' | 'locked'>('checking');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/session', { cache: 'no-store' })
      .then((response) => response.json())
      .then((value: { role: Role | null }) => setState(value.role === 'admin' || value.role === role ? 'open' : 'locked'))
      .catch(() => setState('locked'));
  }, [role]);

  // Never rejects: a sign-in that fails shows why below the form, and the form refuses another submission while it runs.
  async function signIn(pin: string) {
    setError('');
    const response = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, pin }) }).catch(() => null);
    if (!response) return setError(t('pinFailed'));
    if (response.ok) return setState('open');
    const body = (await response.json().catch(() => ({}))) as { error?: string; retryAfter?: number };
    if (body.error === 'TOO_MANY_ATTEMPTS') setError(t('pinTooMany', { minutes: Math.max(1, Math.ceil((body.retryAfter ?? 60) / 60)) }));
    else setError(body.error === 'NOT_CONFIGURED' ? t('pinNotConfigured') : body.error === 'FAILED' ? t('pinFailed') : t('pinWrong'));
  }

  if (state === 'open') return <>{children}</>;
  const pinLabel = role === 'admin' ? t('adminPin') : t('staffPin');
  return (
    <main>
      <Container className="py-24">
        <Card padding="lg" className="mx-auto max-w-sm">
          <h1 className="font-heading text-2xl font-bold text-shop-text-soft">{title}</h1>
          {state === 'checking' ? (
            <p className="mt-4 text-shop-muted">{t('checking')}</p>
          ) : (
            <>
              <Form
                className="mt-6"
                options={{
                  label: pinLabel,
                  submitLabel: t('enter'),
                  fields: [{
                    name: 'pin', label: pinLabel, type: 'password', inputMode: 'numeric', autocomplete: 'current-password', required: true,
                    messages: { required: t('pinWrong') },
                  }],
                  onSubmit: (values) => signIn(values.pin),
                }}
              />
              {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
            </>
          )}
        </Card>
      </Container>
    </main>
  );
}
