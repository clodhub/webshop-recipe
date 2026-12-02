'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, Container, Notice, SectionHeading, inputClass, labelClass } from '@/ui/primitives';

type Summary = {
  mode: 'discount' | 'custom' | 'mixed';
  discountPercent: number;
  allItems: boolean;
  scope: string[];
  lines: Array<{ name: string; minutes: number | null; price: string | null; discountPercent: number | null }>;
};
type View = {
  state: 'pending_email' | 'pending_approval' | 'approved';
  name: string | null;
  email: string | null;
  plan: { title: string; conditions: string; summary: Summary; validity: { amount: number; unit: 'weeks' | 'months' | 'year' } } | null;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function SignUp({ sessionId }: { sessionId: string }) {
  const t = useTranslations('Members');
  const locale = useLocale();
  const [view, setView] = useState<View | null>(null);
  const [problem, setProblem] = useState<'expired' | 'error' | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/member-pricing/sessions/${encodeURIComponent(sessionId)}?language=${encodeURIComponent(locale)}`, { cache: 'no-store' });
      if (response.status === 404) return setProblem('expired');
      if (!response.ok) return setProblem('error');
      setProblem(null);
      setView((await response.json()) as View);
    } catch {
      setProblem('error');
    }
  }, [sessionId, locale]);

  useEffect(() => {
    load();
  }, [load]);

  // Once the details are in, the page changes by itself when the shop approves.
  useEffect(() => {
    if (view?.state !== 'pending_approval') return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [view?.state, load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    const address = email.trim().toLowerCase();
    setNameError(trimmed ? '' : t('nameRequired'));
    setEmailError(EMAIL.test(address) ? '' : t('emailInvalid'));
    if (!trimmed || !EMAIL.test(address)) return;
    setBusy(true);
    setSubmitError('');
    const response = await fetch(`/api/member-pricing/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, email: address, language: locale }),
    }).catch(() => null);
    setBusy(false);
    if (!response) return setSubmitError(t('errors.default'));
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (body.error === 'NOT_FOUND') return setProblem('expired');
      return setSubmitError(t.has(`errors.${body.error}`) ? t(`errors.${body.error}`) : t('errors.default'));
    }
    await load();
  }

  const validity = (value: { amount: number; unit: string }) =>
    t(value.unit === 'weeks' ? 'validityWeeks' : value.unit === 'months' ? 'validityMonths' : 'validityYears', { count: value.amount });

  let content;
  if (problem === 'expired') content = <Notice tone="error">{t('expired')}</Notice>;
  else if (problem === 'error') content = <Notice tone="error">{t('errors.default')}</Notice>;
  else if (!view) content = <p className="text-center text-text-muted">{t('loading')}</p>;
  else if (view.state === 'approved')
    content = (
      <Card padding="lg">
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="text-4xl text-status-success" aria-hidden="true">✓</span>
          <p className="text-lg font-semibold text-text-secondary">{t('approved')}</p>
          <p className="text-text-muted">{t('checkEmail')}</p>
        </div>
      </Card>
    );
  else if (view.state === 'pending_approval')
    content = (
      <Card padding="lg">
        <div className="flex flex-col items-center gap-4 text-center" role="status">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-action-primary border-t-transparent" aria-hidden="true" />
          <p className="text-text-secondary">{t('waiting')}</p>
          <p className="text-sm text-text-muted">{t('waitingNote')}</p>
        </div>
      </Card>
    );
  else
    content = (
      <>
        {view.plan && (
          <Card padding="lg">
            <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('planLabel')}</p>
            <p className="text-lg font-semibold text-action-primary">{view.plan.title}</p>
            {view.plan.summary.mode === 'discount' ? (
              <p className="mt-2 text-text-secondary">
                {t('off', { percent: view.plan.summary.discountPercent })}: {view.plan.summary.allItems ? t('allItems') : view.plan.summary.scope.join(', ')}
              </p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm text-text-secondary">
                {view.plan.summary.lines.map((line) => (
                  <li key={line.name}>
                    {line.name}: {line.price !== null ? t('fixedLine', { minutes: line.minutes ?? 0, price: line.price }) : t('off', { percent: line.discountPercent ?? 0 })}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-sm text-text-muted">{validity(view.plan.validity)}</p>
            {view.plan.conditions && <p className="mt-2 text-sm text-text-muted">{view.plan.conditions}</p>}
          </Card>
        )}
        <Card padding="lg" className="mt-4">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <p className="text-sm text-text-muted">{t('enterDetails')}</p>
            <label className="block">
              <span className={labelClass}>{t('name')}</span>
              <input type="text" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} autoComplete="name" required />
              {nameError && <span className="mt-1 block text-sm text-status-error">{nameError}</span>}
            </label>
            <label className="block">
              <span className={labelClass}>{t('email')}</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass} autoComplete="email" required />
              {emailError && <span className="mt-1 block text-sm text-status-error">{emailError}</span>}
            </label>
            {submitError && <Notice tone="error">{submitError}</Notice>}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? t('submitting') : t('submit')}
            </Button>
          </form>
        </Card>
      </>
    );

  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-lg">
          <SectionHeading as="h1" className="mb-8">
            {t('signUpTitle')}
          </SectionHeading>
          {content}
        </div>
      </Container>
    </main>
  );
}
