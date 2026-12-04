'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Notice, SectionHeading, inputClass, labelClass } from '@/ui/primitives';
import { price } from '@/features/money';
import { CHANNEL, notePending } from './verification';

type GiftOption = { minutes: number | null; label: string; price: number };
type GiftItem = { slug: string; title: string; category: string; options: GiftOption[] };
type PackOption = { minutes: number; label: string; full: string; pack: string };
type PackItem = { slug: string; title: string; options: PackOption[] };

export type PurchaseProps = {
  language: string;
  verification: boolean;
  validityDays: number;
  gift: { minimum: number; maximum: number; digits: number; presets: number[]; items: GiftItem[] } | null;
  pack: { promotionId: string; title: string; conditions: string; packSize: number; discountPercent: number; items: PackItem[] } | null;
  preselect: { item: string | null; minutes: number | null };
  // Drawn by the page: the icon collection stays on the server.
  backIcon: ReactNode;
};

const ERRORS = [
  'MISSING_FIELDS', 'INVALID_EMAIL', 'INVALID_AMOUNT', 'MISSING_ITEM', 'TOO_LONG', 'UNKNOWN_OPTION', 'EMAIL_NOT_VERIFIED', 'TOO_MANY_REQUESTS',
  'INVALID_CODE', 'NOT_SENT', 'NOT_OFFERED', 'NOT_FOUND', 'INACTIVE', 'NOT_COVERED', 'CHECKOUT_FAILED',
];
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

// The purchase of a gift card (an amount or a service) or of a promotion's pack: choose, details, confirm the email, pay.
export function PurchaseForm({ language, verification, validityDays, gift, pack, preselect, backIcon }: PurchaseProps) {
  const t = useTranslations('GiftCards');
  const packMode = pack !== null;
  const firstItem = packMode ? pack.items.find((item) => item.slug === preselect.item) ?? (pack.items.length === 1 ? pack.items[0] : null)
    : gift?.items.find((item) => item.slug === preselect.item) ?? null;
  const firstOptions: Array<{ minutes: number | null }> = firstItem?.options ?? [];
  const firstMinutes = firstOptions.find((option) => option.minutes === preselect.minutes)?.minutes ?? (firstOptions.length === 1 ? firstOptions[0].minutes : undefined);

  const [step, setStep] = useState(1);
  const [kind, setKind] = useState<'amount' | 'item' | null>(packMode ? 'item' : firstItem ? 'item' : null);
  const [preset, setPreset] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const [itemSlug, setItemSlug] = useState<string | null>(firstItem?.slug ?? null);
  const [minutes, setMinutes] = useState<number | null | undefined>(firstMinutes);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [codeRefused, setCodeRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stepRef = useRef(step);
  stepRef.current = step;

  const fail = (failure: string, values?: Record<string, number>) => setError(ERRORS.includes(failure) ? t(`errors.${failure}`, values) : t('errors.FAILED'));

  const packItem = packMode ? pack.items.find((item) => item.slug === itemSlug) ?? null : null;
  const packOption = packItem?.options.find((option) => option.minutes === minutes) ?? null;
  const giftItem = !packMode && gift ? gift.items.find((item) => item.slug === itemSlug) ?? null : null;
  const giftOption = giftItem?.options.find((option) => option.minutes === minutes) ?? null;
  const unit = 10 ** (gift?.digits ?? 2);
  const customAmount = custom.trim() && /^\d+$/.test(custom.trim()) ? Number(custom.trim()) * unit : null;
  const amount = packMode ? null : kind === 'amount' ? preset ?? customAmount : kind === 'item' ? giftOption?.price ?? null : null;
  const total = packMode ? packOption?.pack ?? '' : amount !== null ? price(amount, language) : '';
  const amountValid = packMode || kind !== 'amount' || (amount !== null && gift !== null && amount >= gift.minimum && amount <= gift.maximum);
  const amountRefused = preset === null && custom.trim() !== '' && !amountValid;
  const steps = verification ? 4 : 3;
  const shown = verification || step < 3 ? step : step - 1;

  const canChoose = packMode ? packOption !== null : kind === 'amount' ? amountValid && amount !== null : kind === 'item' ? giftOption !== null : false;
  const filled = (value: string) => value.trim() !== '';
  const canDetail = filled(senderName) && EMAIL.test(senderEmail.trim()) && (packMode || (filled(recipientName) && EMAIL.test(recipientEmail.trim())));

  // The buyer confirms in another tab (the link in the email): that tab announces it, and this one also asks the server.
  useEffect(() => {
    if (step !== 3) return;
    let active = true;
    const done = () => {
      if (!active || stepRef.current !== 3) return;
      setVerified(true);
      setError('');
      setStep(4);
    };
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (event: MessageEvent<{ email?: string }>) => {
        if (event.data?.email?.toLowerCase() === senderEmail.trim().toLowerCase()) done();
      };
    } catch {
      channel = null;
    }
    const timer = setInterval(async () => {
      const response = await fetch(`/api/email-verify/status?email=${encodeURIComponent(senderEmail.trim())}`, { cache: 'no-store' }).catch(() => null);
      const value = response?.ok ? ((await response.json()) as { verified?: boolean }) : null;
      if (value?.verified) done();
    }, 3000);
    return () => {
      active = false;
      clearInterval(timer);
      channel?.close();
    };
  }, [step, senderEmail]);

  async function afterDetails() {
    setError('');
    if (!verification) return setStep(4);
    const response = await fetch(`/api/email-verify/status?email=${encodeURIComponent(senderEmail.trim())}`, { cache: 'no-store' }).catch(() => null);
    const value = response?.ok ? ((await response.json()) as { verified?: boolean }) : null;
    setVerified(Boolean(value?.verified));
    setStep(value?.verified ? 4 : 3);
  }

  async function sendCode() {
    setBusy(true);
    setError('');
    const response = await fetch('/api/email-verify/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: senderEmail.trim(), language }),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) {
      notePending(senderEmail);
      return setSent(true);
    }
    const body = (await response?.json().catch(() => ({}))) as { error?: string; retryAfter?: number } | undefined;
    fail(body?.error ?? 'FAILED', { minutes: Math.max(1, Math.ceil((body?.retryAfter ?? 60) / 60)) });
  }

  async function confirmCode() {
    setBusy(true);
    setError('');
    const response = await fetch('/api/email-verify/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: senderEmail.trim(), code }),
    }).catch(() => null);
    setBusy(false);
    if (response?.ok) {
      setVerified(true);
      return setStep(4);
    }
    const body = (await response?.json().catch(() => ({}))) as { error?: string } | undefined;
    setCodeRefused(body?.error === 'INVALID_CODE');
    fail(body?.error ?? 'FAILED');
  }

  async function pay() {
    setBusy(true);
    setError('');
    const people = { senderName: senderName.trim(), senderEmail: senderEmail.trim(), language };
    const body = packMode
      ? { ...people, promotionId: pack.promotionId, itemSlug, minutes }
      : { ...people, recipientName: recipientName.trim(), recipientEmail: recipientEmail.trim(), message: message.trim(), kind, amount, itemSlug, minutes };
    const response = await fetch('/api/gift-cards/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const value = (await response?.json().catch(() => ({}))) as { url?: string; error?: string } | undefined;
    if (response?.ok && value?.url) return window.location.assign(value.url);
    setBusy(false);
    if (value?.error === 'EMAIL_NOT_VERIFIED') {
      setVerified(false);
      setSent(false);
      setStep(3);
    }
    fail(value?.error ?? 'FAILED');
  }

  const choice = (selected: boolean) =>
    `flex w-full flex-col justify-start rounded-md border p-4 text-left transition-colors ${selected ? 'border-action-primary bg-surface-raised' : 'border-text-muted hover:border-action-primary'}`;
  const description = packMode
    ? packItem ? t('describePack', { count: pack.packSize, item: packItem.title }) : ''
    : kind === 'amount' ? (amount !== null ? t('describeAmount', { amount: price(amount, language) }) : '')
    : giftItem ? (giftOption?.minutes ? t('describeMinutes', { item: giftItem.title, minutes: giftOption.minutes }) : giftItem.title) : '';

  return (
    <div className="mx-auto max-w-2xl">
      <ol className="mb-10 flex justify-center gap-2" aria-label={t('stepOf', { step: shown, total: steps })}>
        {Array.from({ length: steps }, (_, index) => index + 1).map((number) => (
          <li
            key={number}
            className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
              number < shown ? 'bg-action-primary text-action-on-primary' : number === shown ? 'border-2 border-action-primary text-action-primary' : 'border border-border-default text-text-muted'
            }`}
          >
            {number < shown ? '✓' : number}
          </li>
        ))}
      </ol>

      {error && (
        <div className="mb-6">
          <Notice tone="error" id="gift-card-error">{error}</Notice>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-8">
          {packMode ? (
            <>
              <Card>
                <p className="font-heading text-lg font-semibold text-action-primary">{pack.title}</p>
                {pack.conditions && <p className="mt-2 text-sm text-text-muted">{pack.conditions}</p>}
              </Card>
              <SectionHeading as="h2">{t('packChooseItem')}</SectionHeading>
              <div className="space-y-2">
                {pack.items.map((item) => (
                  <button key={item.slug} type="button" className={choice(itemSlug === item.slug)}
                    onClick={() => { setItemSlug(item.slug); setMinutes(item.options.length === 1 ? item.options[0].minutes : undefined); }}>
                    <span className="text-text-secondary">{item.title}</span>
                  </button>
                ))}
              </div>
              {packItem && (
                <div className="space-y-2">
                  <p className={labelClass}>{t('packChooseOption')}</p>
                  {packItem.options.map((option) => (
                    <button key={option.minutes} type="button" className={choice(minutes === option.minutes)} onClick={() => setMinutes(option.minutes)}>
                      <span className="flex items-center justify-between gap-4">
                        <span className="text-text-secondary">{option.label}</span>
                        <span className="text-sm text-text-muted">
                          <span className="line-through">{option.full}</span> <span className="font-semibold text-action-primary">{option.pack}</span>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {packOption && (
                <Card>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-text-muted">{t('rowSessions')}</dt><dd>{t('sessionsOf', { count: pack.packSize, length: packOption.label })}</dd></div>
                    <div className="flex justify-between"><dt className="text-text-muted">{t('packFullPrice')}</dt><dd className="line-through">{packOption.full}</dd></div>
                    <div className="flex justify-between"><dt className="text-text-muted">{t('rowDiscount')}</dt><dd>{t('percentOff', { percent: pack.discountPercent })}</dd></div>
                    <div className="flex justify-between border-t border-border-default pt-2 font-semibold text-action-primary"><dt>{t('packYouPay')}</dt><dd>{packOption.pack}</dd></div>
                  </dl>
                </Card>
              )}
            </>
          ) : (
            gift && (
              <>
                <SectionHeading as="h2">{t('chooseTitle')}</SectionHeading>
                <div className="grid gap-4 sm:grid-cols-2">
                  <button type="button" className={choice(kind === 'amount')} onClick={() => { setKind('amount'); setItemSlug(null); setMinutes(undefined); }}>
                    <span className="block font-heading text-lg font-semibold text-text-secondary">{t('amountTitle')}</span>
                    <span className="mt-2 block text-sm text-text-muted">{t('amountDescription')}</span>
                  </button>
                  <button type="button" className={choice(kind === 'item')} onClick={() => { setKind('item'); setPreset(null); setCustom(''); }}>
                    <span className="block font-heading text-lg font-semibold text-text-secondary">{t('itemTitle')}</span>
                    <span className="mt-2 block text-sm text-text-muted">{t('itemDescription')}</span>
                  </button>
                </div>
                {kind === 'amount' && (
                  <div className="space-y-4">
                    <p className={labelClass}>{t('chooseAmount')}</p>
                    <div className="flex flex-wrap gap-3">
                      {gift.presets.map((value) => (
                        <button key={value} type="button" onClick={() => { setPreset(value); setCustom(''); }}
                          className={`rounded-md px-6 py-3 text-lg font-medium transition-colors ${preset === value ? 'bg-action-primary text-action-on-primary' : 'border border-text-muted text-text-muted hover:border-action-primary hover:text-text-secondary'}`}>
                          {price(value, language)}
                        </button>
                      ))}
                    </div>
                    <label className="block">
                      <span className={labelClass}>{t('otherAmount', { minimum: price(gift.minimum, language), maximum: price(gift.maximum, language) })}</span>
                      <input type="number" inputMode="numeric" min={Math.ceil(gift.minimum / unit)} max={Math.floor(gift.maximum / unit)} step={1} value={custom}
                        onChange={(event) => { setCustom(event.target.value); setPreset(null); }} className={inputClass}
                        aria-invalid={amountRefused || undefined} aria-describedby={amountRefused ? 'amount-error' : undefined} />
                    </label>
                    {amountRefused && <Notice tone="error" id="amount-error">{t('errors.INVALID_AMOUNT')}</Notice>}
                  </div>
                )}
                {kind === 'item' && (
                  <div className="space-y-4">
                    <label className="block">
                      <span className={labelClass}>{t('chooseItem')}</span>
                      <select value={itemSlug ?? ''} className={inputClass}
                        onChange={(event) => {
                          const item = gift.items.find((entry) => entry.slug === event.target.value) ?? null;
                          setItemSlug(item?.slug ?? null);
                          setMinutes(item && item.options.length === 1 ? item.options[0].minutes : undefined);
                        }}>
                        <option value="">{t('chooseItem')}</option>
                        {[...new Set(gift.items.map((item) => item.category))].map((category) => (
                          <optgroup key={category} label={category}>
                            {gift.items.filter((item) => item.category === category).map((item) => (
                              <option key={item.slug} value={item.slug}>{item.title}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                    {giftItem && giftItem.options.length > 0 && (
                      <div className="space-y-2">
                        <p className={labelClass}>{t('chooseOption')}</p>
                        {giftItem.options.map((option) => (
                          <button key={`${option.minutes}-${option.label}`} type="button" className={choice(minutes === option.minutes)} onClick={() => setMinutes(option.minutes)}>
                            <span className="flex items-center justify-between gap-4">
                              <span className="text-text-secondary">{option.label}</span>
                              <span className="font-medium text-action-primary">{price(option.price, language)}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )
          )}
          <Button size="lg" className="w-full" disabled={!canChoose} onClick={() => { setError(''); setStep(2); }}>
            {t('next')}
          </Button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          <SectionHeading as="h2">{packMode ? t('packDetailsTitle') : t('detailsTitle')}</SectionHeading>
          {packMode && <p className="text-sm text-text-muted">{t('packDetailsHint')}</p>}
          <Card padding="lg">
            <div className="space-y-4">
              {!packMode && (
                <>
                  <label className="block">
                    <span className={labelClass}>{t('recipientName')}</span>
                    <input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} className={inputClass} maxLength={100} autoComplete="off" />
                  </label>
                  <label className="block">
                    <span className={labelClass}>{t('recipientEmail')}</span>
                    <input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} className={inputClass} maxLength={254} autoComplete="off" />
                  </label>
                </>
              )}
              <label className="block">
                <span className={labelClass}>{t('senderName')}</span>
                <input value={senderName} onChange={(event) => setSenderName(event.target.value)} className={inputClass} maxLength={100} autoComplete="name" />
              </label>
              <label className="block">
                <span className={labelClass}>{t('senderEmail')}</span>
                <input type="email" value={senderEmail} onChange={(event) => { setSenderEmail(event.target.value); setVerified(false); setSent(false); }} className={inputClass} maxLength={254} autoComplete="email" />
              </label>
              {!packMode && (
                <label className="block">
                  <span className={labelClass}>{t('message')}</span>
                  <textarea value={message} onChange={(event) => setMessage(event.target.value)} className={inputClass} rows={3} maxLength={500} placeholder={t('messagePlaceholder')} />
                </label>
              )}
            </div>
          </Card>
          <div className="flex gap-3">
            <Button variant="ghost" className="gap-2" onClick={() => { setError(''); setStep(1); }}>{backIcon}{t('back')}</Button>
            <Button size="lg" className="flex-1" disabled={!canDetail} onClick={afterDetails}>{t('next')}</Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-6">
          <SectionHeading as="h2">{t('verifyTitle')}</SectionHeading>
          <Card padding="lg">
            {!sent ? (
              <div className="space-y-4 text-center">
                <p className="text-text-muted">{t('verifyDescription', { email: senderEmail.trim() })}</p>
                <Button size="lg" className="w-full" disabled={busy} onClick={sendCode}>{busy ? t('verifySending') : t('verifySend')}</Button>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-center text-lg font-medium text-text-secondary">{t('verifySentTitle')}</p>
                <p className="text-center text-text-muted">{t('verifySentMessage', { email: senderEmail.trim() })}</p>
                <label className="block">
                  <span className={labelClass}>{t('verifyCodeLabel')}</span>
                  <input value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); setCodeRefused(false); }} className={`${inputClass} font-mono tracking-widest`} maxLength={12}
                    autoComplete="one-time-code" aria-invalid={codeRefused || undefined} aria-describedby={codeRefused && error ? 'gift-card-error' : undefined} />
                </label>
                <Button className="w-full" disabled={busy || code.trim().length < 4} onClick={confirmCode}>{t('verifyConfirm')}</Button>
                <p className="text-center text-sm text-text-muted">{t('verifyWaiting')}</p>
                <button type="button" className="mx-auto block text-sm text-action-primary underline" disabled={busy} onClick={() => { setSent(false); setCode(''); setCodeRefused(false); setError(''); }}>
                  {t('verifyResend')}
                </button>
              </div>
            )}
          </Card>
          <Button variant="ghost" className="gap-2" onClick={() => { setError(''); setStep(2); }}>{backIcon}{t('back')}</Button>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-6">
          <SectionHeading as="h2">{t('reviewTitle')}</SectionHeading>
          {verification && verified && <Notice tone="success">{t('verifiedNote', { email: senderEmail.trim() })}</Notice>}
          <Card padding="lg">
            <dl className="space-y-3">
              <div className="flex justify-between gap-4"><dt className="text-text-muted">{packMode ? t('rowPack') : t('rowGift')}</dt><dd className="text-right">{description}</dd></div>
              {packMode && packOption && (
                <>
                  <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('rowLength')}</dt><dd>{packOption.label}</dd></div>
                  <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('rowDiscount')}</dt><dd>{t('percentOff', { percent: pack.discountPercent })}</dd></div>
                </>
              )}
              {!packMode && (
                <>
                  <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('rowFor')}</dt><dd className="text-right">{recipientName.trim()} ({recipientEmail.trim()})</dd></div>
                  {message.trim() && <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('rowMessage')}</dt><dd className="text-right italic">&ldquo;{message.trim()}&rdquo;</dd></div>}
                </>
              )}
              <div className="flex justify-between gap-4"><dt className="text-text-muted">{t('rowFrom')}</dt><dd className="text-right">{senderName.trim()} ({senderEmail.trim()})</dd></div>
              <div className="flex justify-between gap-4 border-t border-border-default pt-3 text-lg font-semibold text-action-primary"><dt>{t('rowTotal')}</dt><dd>{total}</dd></div>
            </dl>
            <p className="mt-6 text-sm text-text-muted">{t('codeNote', { days: validityDays })}</p>
          </Card>
          <div className="flex gap-3">
            <Button variant="ghost" className="gap-2" disabled={busy} onClick={() => { setError(''); setStep(2); }}>{backIcon}{t('back')}</Button>
            <Button size="lg" className="flex-1" disabled={busy || !total} onClick={pay}>
              {busy ? t('paying') : t('pay', { amount: total })}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
