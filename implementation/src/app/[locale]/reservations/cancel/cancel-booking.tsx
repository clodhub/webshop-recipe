'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, ButtonLink, Card, Notice } from '@/ui/primitives';
import { price } from '@/features/money';
import type { CancelPreviewView } from '@/features/booking';

type Refund = 'none' | 'pending' | 'refunded' | 'not_eligible' | 'failed';
type Outcome = { refund: Refund; by: 'customer' | 'owner'; cardConsumed: boolean };

// Shows the booking a cancellation link names, what cancelling now refunds, and cancels it on request.
export function CancelBooking({ token, bookHref, homeHref }: { token: string; bookHref: string; homeHref: string }) {
  const t = useTranslations('ReservationCancel');
  const locale = useLocale();
  const [booking, setBooking] = useState<CancelPreviewView | null>(null);
  const [error, setError] = useState<string | null>(token ? null : t('invalidLink'));
  const [loading, setLoading] = useState(Boolean(token));
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/reservations/cancel?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (response.status === 404) setError(t('notFound'));
        else if (!response.ok) setError(t('error'));
        else setBooking((await response.json()) as CancelPreviewView);
      })
      .catch(() => setError(t('error')))
      .finally(() => setLoading(false));
  }, [token, t]);

  async function cancel() {
    setBusy(true);
    try {
      const response = await fetch('/api/reservations/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      const body = (await response.json().catch(() => ({}))) as Partial<Outcome> & { error?: string };
      if (response.ok) setOutcome({ refund: body.refund ?? 'none', by: body.by ?? 'customer', cardConsumed: body.cardConsumed ?? false });
      else if (body.error === 'ALREADY_CANCELLED') setBooking((current) => (current ? { ...current, status: 'cancelled' } : current));
      else setError(body.error === 'ALREADY_COMPLETED' ? t('alreadyCompleted') : body.error === 'NOT_FOUND' ? t('notFound') : t('error'));
    } catch {
      setError(t('error'));
    }
    setBusy(false);
  }

  const shopTime = (iso: string, zone: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(new Date(iso));
  const amount = booking?.deposit != null ? price(booking.deposit, locale) : '';
  const details = booking && (
    <div className="mb-6 space-y-1 rounded-md border border-shop-border bg-shop-raised p-4 text-sm text-shop-muted">
      <p>{t('when')}: <strong className="text-shop-text-soft">{shopTime(booking.startsAt, booking.timeZone)}</strong></p>
      <p>{t('services')}: <strong className="text-shop-text-soft">{booking.items.map((item) => t('serviceLine', { item: item.itemName, minutes: item.minutes })).join(', ')}</strong></p>
      <p>{t('client')}: <strong className="text-shop-text-soft">{booking.clientName}</strong></p>
      {booking.homeVisit && <p>{t('homeVisit')}</p>}
    </div>
  );

  if (loading) return <p className="mt-8 text-center text-shop-muted">{t('loading')}</p>;
  if (error) {
    return (
      <Card padding="lg" className="mt-8 text-center">
        <Notice tone="error">{error}</Notice>
        <ButtonLink href={bookHref} className="mt-6">{t('bookNew')}</ButtonLink>
      </Card>
    );
  }
  if (!booking) return null;

  if (outcome || booking.status === 'cancelled') {
    const by = outcome?.by ?? booking.by;
    const refund = outcome?.refund ?? 'none';
    const message = refund === 'none' ? t('cancelledMessage')
      : refund === 'refunded' ? t(by === 'owner' ? 'outcomeOwnerRefunded' : 'outcomeRefunded', { amount })
      : refund === 'not_eligible' ? t('outcomeNotEligible', { amount })
      : refund === 'pending' ? t('outcomePending')
      : t('outcomeFailed');
    return (
      <Card padding="lg" className="mt-8 text-center">
        <p className="text-lg font-semibold text-shop-text-soft">{t('cancelled')}</p>
        <div className="mt-4 text-left">{details}</div>
        <p className="text-sm text-shop-muted">{outcome || booking.status !== 'cancelled' ? message : t('alreadyCancelled')}</p>
        {outcome?.cardConsumed && booking.giftCardCode && <p className="mt-2 text-sm text-shop-muted">{t('cardUsed', { code: booking.giftCardCode })}</p>}
        <ButtonLink href={bookHref} className="mt-6">{t('bookNew')}</ButtonLink>
      </Card>
    );
  }

  if (booking.status === 'completed') {
    return (
      <Card padding="lg" className="mt-8 text-center">
        <Notice>{t('alreadyCompleted')}</Notice>
      </Card>
    );
  }

  const deadline = shopTime(booking.freeCancellationDeadline, booking.timeZone);
  const label = booking.by === 'owner' ? t('confirmOwner')
    : booking.deposit === null ? t('confirm')
    : booking.refundEligible ? t('confirmRefund') : t('confirmNoRefund');
  return (
    <Card padding="lg" className="mt-8">
      <p className="mb-4 text-shop-muted">{t(booking.by === 'owner' ? 'introOwner' : 'intro')}</p>
      {details}
      {booking.deposit !== null && (
        <div className="mb-6 space-y-1 rounded-md border border-shop-border bg-shop-raised p-4 text-sm">
          <p className="text-shop-muted">{t('depositPaid', { amount })}</p>
          <p className="text-shop-text-soft">
            {booking.by === 'owner' ? t('ownerRefund', { amount }) : booking.refundEligible ? t('refundFull', { amount }) : t('refundNone')}
          </p>
          <p className="text-shop-muted">{t('deadline', { deadline })}</p>
        </div>
      )}
      {booking.giftCardCode && booking.giftCardForfeited && <Notice tone="warning">{t('cardWarning', { code: booking.giftCardCode })}</Notice>}
      <div className="mt-6 flex justify-center gap-3">
        <ButtonLink href={homeHref} variant="ghost">{t('keep')}</ButtonLink>
        <Button onClick={cancel} disabled={busy}>{busy ? t('cancelling') : label}</Button>
      </div>
    </Card>
  );
}
