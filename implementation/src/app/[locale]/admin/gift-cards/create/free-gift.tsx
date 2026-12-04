'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Card, Notice, inputClass, labelClass } from '@/ui/primitives';
import { price } from '@/features/money';

type GiftItem = { slug: string; title: string; category: string; options: Array<{ minutes: number | null; label: string; price: number }> };
type Props = { language: string; languages: string[]; minimum: number; maximum: number; digits: number; items: GiftItem[] };

const ERRORS = ['MISSING_FIELDS', 'INVALID_EMAIL', 'INVALID_AMOUNT', 'MISSING_ITEM', 'UNKNOWN_OPTION', 'TOO_LONG', 'UNAUTHORIZED'];

// The admin's free gift: an amount card, or a card for one service at its price, emailed to the recipient.
export function FreeGiftForm({ language, languages, minimum, maximum, digits, items }: Props) {
  const t = useTranslations('GiftCardCreate');
  const names = useTranslations('LanguageSwitcher');
  const unit = 10 ** digits;
  const [kind, setKind] = useState<'amount' | 'item'>('amount');
  const [amount, setAmount] = useState(String(Math.round(Math.max(minimum, Math.min(maximum, 50 * unit)) / unit)));
  const [itemSlug, setItemSlug] = useState(items[0]?.slug ?? '');
  const [minutes, setMinutes] = useState<number | null>(items[0]?.options[0]?.minutes ?? null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [message, setMessage] = useState('');
  const [emailLanguage, setEmailLanguage] = useState(language);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<string | null>(null);

  const item = items.find((entry) => entry.slug === itemSlug) ?? null;
  const option = item?.options.find((entry) => entry.minutes === minutes) ?? item?.options[0] ?? null;

  async function submit(event: { preventDefault(): void }) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const whole = /^\d+$/.test(amount.trim()) ? Number(amount.trim()) * unit : null;
    const body = {
      kind, amount: kind === 'amount' ? whole : option?.price, itemSlug: kind === 'item' ? itemSlug : undefined, minutes: kind === 'item' ? option?.minutes : undefined,
      recipientName, recipientEmail, senderName, senderEmail, message, language: emailLanguage,
    };
    const response = await fetch('/api/gift-cards/admin-create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const value = (await response?.json().catch(() => ({}))) as { code?: string; error?: string } | undefined;
    setBusy(false);
    if (response?.ok && value?.code) return setCreated(value.code);
    setError(value?.error && ERRORS.includes(value.error) ? t(`errors.${value.error}`) : t('errors.FAILED'));
  }

  function another() {
    setCreated(null);
    setRecipientName('');
    setRecipientEmail('');
    setMessage('');
  }

  if (created) {
    return (
      <Card padding="lg" className="mx-auto max-w-md text-center">
        <h1 className="font-heading text-2xl font-bold text-text-secondary">{t('createdTitle')}</h1>
        <p className="mt-4 text-text-muted">{t('createdBody', { email: recipientEmail.trim() })}</p>
        <p className="mt-4 font-mono text-2xl text-action-primary">{created}</p>
        <Button variant="secondary" className="mt-6" onClick={another}>{t('createAnother')}</Button>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="font-heading text-3xl font-bold text-text-secondary">{t('title')}</h1>
      <p className="mt-2 text-sm text-text-muted">{t('subtitle')}</p>
      <Card padding="lg" className="mt-8">
        <form onSubmit={submit} className="space-y-5">
          <div>
            <p className={labelClass}>{t('kind')}</p>
            <div className="mt-2 flex gap-3">
              <Button type="button" variant={kind === 'amount' ? 'primary' : 'secondary'} onClick={() => setKind('amount')}>{t('kindAmount')}</Button>
              <Button type="button" variant={kind === 'item' ? 'primary' : 'secondary'} onClick={() => setKind('item')} disabled={items.length === 0}>{t('kindItem')}</Button>
            </div>
          </div>
          {kind === 'item' ? (
            <>
              <label className="block">
                <span className={labelClass}>{t('item')}</span>
                <select value={itemSlug} className={inputClass}
                  onChange={(event) => { setItemSlug(event.target.value); setMinutes(items.find((entry) => entry.slug === event.target.value)?.options[0]?.minutes ?? null); }}>
                  {items.map((entry) => <option key={entry.slug} value={entry.slug}>{entry.category}: {entry.title}</option>)}
                </select>
              </label>
              {item && item.options.length > 1 && (
                <label className="block">
                  <span className={labelClass}>{t('option')}</span>
                  <select value={String(option?.minutes ?? '')} className={inputClass} onChange={(event) => setMinutes(event.target.value ? Number(event.target.value) : null)}>
                    {item.options.map((entry) => <option key={`${entry.minutes}`} value={String(entry.minutes ?? '')}>{entry.label} ({price(entry.price, language)})</option>)}
                  </select>
                </label>
              )}
              {option && <p className="text-sm text-text-muted">{t('itemValue', { amount: price(option.price, language) })}</p>}
            </>
          ) : (
            <label className="block">
              <span className={labelClass}>{t('amount', { minimum: price(minimum, language), maximum: price(maximum, language) })}</span>
              <input type="number" inputMode="numeric" min={Math.ceil(minimum / unit)} max={Math.floor(maximum / unit)} value={amount} onChange={(event) => setAmount(event.target.value)} className={inputClass} />
            </label>
          )}
          <label className="block"><span className={labelClass}>{t('recipientName')}</span><input value={recipientName} onChange={(event) => setRecipientName(event.target.value)} className={inputClass} maxLength={100} /></label>
          <label className="block"><span className={labelClass}>{t('recipientEmail')}</span><input type="email" value={recipientEmail} onChange={(event) => setRecipientEmail(event.target.value)} className={inputClass} maxLength={254} /></label>
          <label className="block"><span className={labelClass}>{t('senderName')}</span><input value={senderName} onChange={(event) => setSenderName(event.target.value)} className={inputClass} maxLength={100} /></label>
          <label className="block"><span className={labelClass}>{t('senderEmail')}</span><input type="email" value={senderEmail} onChange={(event) => setSenderEmail(event.target.value)} className={inputClass} maxLength={254} /></label>
          <label className="block"><span className={labelClass}>{t('message')}</span><textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={3} className={inputClass} maxLength={500} /></label>
          {languages.length > 1 && (
            <label className="block">
              <span className={labelClass}>{t('emailLanguage')}</span>
              <select value={emailLanguage} onChange={(event) => setEmailLanguage(event.target.value)} className={inputClass}>
                {languages.map((code) => <option key={code} value={code}>{names(code)}</option>)}
              </select>
            </label>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? t('creating') : t('create')}</Button>
        </form>
      </Card>
    </div>
  );
}
