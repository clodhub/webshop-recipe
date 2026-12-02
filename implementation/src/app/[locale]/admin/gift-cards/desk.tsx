'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Notice } from '@/ui/primitives';
import { Form } from '@/ui/form';
import { price } from '@/features/money';

type DeskCard = {
  code: string; kind: 'amount' | 'item'; amount: number; itemName: string; minutes: number | null; recipientName: string; senderName: string;
  status: 'issued' | 'redeemed' | 'expired'; issuedBy: 'payment' | 'admin'; issuedAt: string; redeemedAt: string | null; expiresAt: string;
  pack: boolean; sessionsTotal: number; sessionsUsed: number; sessionsLeft: number; balance: number | null;
};

const ERRORS = ['NOT_FOUND', 'REDEEMED', 'EXPIRED', 'MISSING_CODE', 'UNAUTHORIZED'];

// The staff desk: look a card up by the code the customer shows (or the QR code's link), and use one session. The code is typed
// in a form of the forms slot, which the link's code fills when it is made of a code's characters.
export function GiftCardDesk({ initialCode, codeForm, language, timeZone }: { initialCode: string; codeForm: { example: string; pattern: string }; language: string; timeZone: string }) {
  const t = useTranslations('GiftCardDesk');
  const [card, setCard] = useState<DeskCard | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  // The form does not wait for a submission, so one made while a lookup runs is ignored.
  const running = useRef(false);
  const linked = /^[A-Za-z0-9-]{1,64}$/.test(initialCode) ? initialCode : '';
  const date = (value: string) => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone }).format(new Date(value));
  const fail = useCallback((failure: string | undefined) => setError(failure && ERRORS.includes(failure) ? t(`errors.${failure}`) : t('errors.FAILED')), [t]);

  const lookup = useCallback(async (value: string) => {
    if (!value.trim() || running.current) return;
    running.current = true;
    setSearching(true);
    setBusy(true);
    setError('');
    setDone('');
    setCard(null);
    const response = await fetch(`/api/gift-cards/lookup?code=${encodeURIComponent(value.trim())}&language=${encodeURIComponent(language)}`, { cache: 'no-store' }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as { card?: DeskCard; error?: string } | undefined;
    running.current = false;
    setSearching(false);
    setBusy(false);
    if (response?.ok && body?.card) setCard(body.card);
    else fail(body?.error);
  }, [fail, language]);

  useEffect(() => {
    if (linked) void lookup(linked.toUpperCase());
  }, [linked, lookup]);

  async function redeem() {
    if (!card) return;
    setBusy(true);
    setError('');
    setDone('');
    const response = await fetch('/api/gift-cards/redeem', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: card.code }) }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as { sessionsUsed?: number; sessionsTotal?: number; fullyRedeemed?: boolean; error?: string } | undefined;
    setBusy(false);
    if (!response?.ok || body?.sessionsUsed === undefined) {
      const failure = body?.error;
      await lookup(card.code);
      fail(failure);
      return;
    }
    const used = body.sessionsUsed;
    const total = body.sessionsTotal ?? card.sessionsTotal;
    setCard({
      ...card, sessionsUsed: used, sessionsLeft: total - used, status: body.fullyRedeemed ? 'redeemed' : 'issued', balance: card.balance === null ? null : body.fullyRedeemed ? 0 : card.balance,
      redeemedAt: body.fullyRedeemed ? new Date().toISOString() : card.redeemedAt,
    });
    setDone(body.fullyRedeemed ? t('redeemedAll') : t('redeemedOne', { used, total }));
  }

  const kindLabel = card ? (card.pack ? t('typePack', { count: card.sessionsTotal, item: card.itemName }) : card.kind === 'amount' ? t('typeAmount') : t('typeItem', { item: card.itemName })) : '';
  const statusTone = card?.status === 'issued' ? 'text-status-success' : card?.status === 'redeemed' ? 'text-status-warning' : 'text-status-error';

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="font-heading text-3xl font-bold text-text-secondary">{t('title')}</h1>
      <Card padding="lg" className="mt-8">
        <Form
          className="[&_input]:font-mono [&_input]:uppercase [&_input]:tracking-wider"
          options={{
            label: t('lookUpForm'),
            submitLabel: t('lookUp'),
            fields: [{
              name: 'code', label: t('codeLabel'), description: t('codeDescription', { example: codeForm.example }), required: true,
              defaultValue: linked, pattern: codeForm.pattern,
              messages: { required: t('errors.MISSING_CODE'), pattern: t('codeFormat', { example: codeForm.example }) },
            }],
            onSubmit: (values) => void lookup(values.code.toUpperCase()),
          }}
        />
        <p role="status" className="text-sm text-shop-muted [&:not(:empty)]:mt-4">{searching ? t('lookingUp') : ''}</p>
      </Card>
      {error && <div className="mt-6"><Notice tone="error">{error}</Notice></div>}
      {card && (
        <Card padding="lg" className="mt-6">
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('code')}</dt><dd className="font-mono text-action-primary">{card.code}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('type')}</dt><dd className="text-right">{kindLabel}{card.minutes ? ` (${t('minutes', { count: card.minutes })})` : ''}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{card.kind === 'amount' || card.issuedBy === 'admin' ? t('value') : t('paid')}</dt><dd className="text-lg font-bold text-action-primary">{price(card.amount, language)}</dd></div>
            {card.balance !== null && card.balance !== card.amount && <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('balance')}</dt><dd className="font-bold text-action-primary">{price(card.balance, language)}</dd></div>}
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('recipient')}</dt><dd>{card.recipientName}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('from')}</dt><dd>{card.senderName}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('status')}</dt><dd className={`font-medium ${statusTone}`}>{t(`statuses.${card.status}`)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('issued')}</dt><dd>{date(card.issuedAt)}{card.issuedBy === 'admin' ? ` (${t('given')})` : ''}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('expires')}</dt><dd>{date(card.expiresAt)}</dd></div>
            {card.redeemedAt && <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('redeemed')}</dt><dd>{date(card.redeemedAt)}</dd></div>}
          </dl>
          {card.sessionsTotal > 1 && (
            <div className="mt-4 border-t border-border-default pt-4">
              <p className="flex justify-between text-sm"><span className="text-text-muted">{t('sessions')}</span><span>{t('sessionsProgress', { used: card.sessionsUsed, total: card.sessionsTotal })}</span></p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                <div className="h-full rounded-full bg-action-primary" style={{ width: `${Math.round((card.sessionsUsed / card.sessionsTotal) * 100)}%` }} />
              </div>
            </div>
          )}
          {done && <div className="mt-4"><Notice tone="success">{done}</Notice></div>}
          {card.status === 'issued' && card.sessionsLeft > 0 && (
            <Button size="lg" className="mt-6 w-full" disabled={busy} onClick={redeem}>
              {card.sessionsTotal > 1 ? t('redeemSession') : t('redeemCard')}
            </Button>
          )}
        </Card>
      )}
    </div>
  );
}
