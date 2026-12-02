'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, Notice, checkboxClass, inputClass, labelClass } from '@/ui/primitives';
import { bookingTerms, dayOfWeek, depositFor, openBasket, type BookingBasket, type BookingLine } from '@/features/booking-web';
import { eligibility, quote as visitQuote } from '@/features/home-visits-web';
import { isFixedPrice, resolveItemPrice, type PricingRule } from '@/features/member-pricing-web';
import { price } from '@/features/money';
import type { BookingDatesView, QuoteView } from '@/features/booking';

const HomeVisitMap = dynamic(() => import('./home-visit-map'), { ssr: false, loading: () => <div className="h-72 w-full rounded-md border border-border-default bg-surface-raised" /> });

type Point = { lat: number; lng: number };
type Slot = { start: string; end: string };
export type BookableItem = { slug: string; title: string; categorySlug: string; options: Array<{ minutes: number; price: number }> };
type HomeVisits = {
  base: Point; eligibleSlugs: string[]; settings: { radiusKm: number; calloutFee: number; travelMinutes: number; minimumMinutes: number; gapMinutes: number };
  geocoding: boolean; tiles: string; attribution: string;
};
type Props = {
  items: BookableItem[];
  dates: BookingDatesView;
  homeVisits: HomeVisits | null;
  features: { giftCards: boolean; memberPricing: boolean };
  initial: { item: string; minutes: string; locked: boolean; gift: string; member: string };
  contact: { email: string; phone: string };
  termsHref: string;
  homeHref: string;
  // Drawn by the page: the icon collection stays on the server.
  icons: { basket: ReactNode; back: ReactNode };
};
type Member = { state: 'none' } | { state: 'checking' } | { state: 'valid'; code: string; rule: PricingRule } | { state: 'invalid'; reason: string };
type Gift = { state: 'none' } | { state: 'checking' } | { state: 'valid'; code: string; itemName: string } | { state: 'invalid'; reason: string };
type DayState = 'idle' | 'loading' | 'ready' | 'closed' | 'appointment' | 'tooSoon' | 'error';

const BASKET_KEY = 'shop.basket';
const TIME_CODES = ['TOO_SOON', 'CLOSED_DAY', 'OUTSIDE_HOURS', 'INVALID_FORMAT'];

// The lengths a service can be booked at: a member's fixed price sells only its own length.
function lengthsOf(item: BookableItem, rule: PricingRule | null): number[] {
  const fixed = rule && isFixedPrice(rule, item.slug) ? rule.itemPricing?.[item.slug]?.minutes : undefined;
  return fixed ? [fixed] : item.options.map((option) => option.minutes);
}

function useBasket() {
  const [basket, setBasket] = useState<BookingBasket>(() => openBasket(null));
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    setBasket(openBasket(window.sessionStorage.getItem(BASKET_KEY)));
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return undefined;
    window.sessionStorage.setItem(BASKET_KEY, basket.serialise());
    return basket.subscribe(() => window.sessionStorage.setItem(BASKET_KEY, basket.serialise()));
  }, [basket, restored]);
  const snapshot = useSyncExternalStore(basket.subscribe, basket.snapshot, basket.snapshot);
  return { basket, setBasket, restored, lines: snapshot.lines, totals: snapshot.totals };
}

export function ReserveForm({ items, dates, homeVisits, features, initial, contact, termsHref, homeHref, icons }: Props) {
  const t = useTranslations('Reserve');
  const gifts = useTranslations('GiftCards');
  const locale = useLocale();
  const prefix = homeHref.replace(/\/$/, '');
  const money = useCallback((amount: number) => price(amount, locale), [locale]);
  const bySlug = useMemo(() => new Map(items.map((item) => [item.slug, item])), [items]);
  const { basket, setBasket, restored, lines, totals } = useBasket();

  const [step, setStep] = useState(1);
  const [pick, setPick] = useState({ item: '', minutes: '' });
  const [memberCode, setMemberCode] = useState(initial.member);
  const [member, setMember] = useState<Member>({ state: 'none' });
  const [giftCode, setGiftCode] = useState(initial.gift);
  const [gift, setGift] = useState<Gift>({ state: 'none' });
  const [atHome, setAtHome] = useState(false);
  const [address, setAddress] = useState({ street: '', city: '', postalCode: '', notes: '' });
  const [point, setPoint] = useState<Point | null>(null);
  const [geocoding, setGeocoding] = useState<'idle' | 'finding' | 'notFound' | 'off' | 'busy' | 'error'>(homeVisits?.geocoding ? 'idle' : 'off');
  const [date, setDate] = useState(dates.firstDate);
  const [time, setTime] = useState('');
  const [day, setDay] = useState<{ state: DayState; slots: Slot[] }>({ state: 'idle', slots: [] });
  const [slotTaken, setSlotTaken] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [details, setDetails] = useState({ name: '', phone: '', email: '', message: '', website: '' });
  const [accepted, setAccepted] = useState(false);
  const [summary, setSummary] = useState<QuoteView | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // A booking with nothing to pay waits for the customer's address: asked when the shop answers EMAIL_NOT_VERIFIED, then the
  // code sent to it.
  const [verify, setVerify] = useState<'off' | 'ask' | 'sent'>('off');
  const [emailCode, setEmailCode] = useState('');
  const [codeRefused, setCodeRefused] = useState(false);
  const [emailRefused, setEmailRefused] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const rule = member.state === 'valid' ? member.rule : null;
  const lockExtras = initial.locked && !initial.gift;

  const priceOf = useCallback(
    (item: BookableItem, minutes: number) => resolveItemPrice(rule, item.slug, item.categorySlug, item.options, minutes),
    [rule],
  );

  const checkMember = useCallback(async (code: string) => {
    if (!code.trim()) return setMember({ state: 'none' });
    setMember({ state: 'checking' });
    try {
      const response = await fetch(`/api/member-pricing/validate?code=${encodeURIComponent(code.trim())}`);
      const body = (await response.json().catch(() => ({}))) as { valid?: boolean; code?: string; rule?: PricingRule; reason?: string };
      if (body.valid && body.rule) setMember({ state: 'valid', code: body.code ?? code.trim(), rule: body.rule });
      else setMember({ state: 'invalid', reason: body.reason ?? 'not_found' });
    } catch {
      setMember({ state: 'invalid', reason: 'error' });
    }
  }, []);

  const checkGift = useCallback(async (code: string) => {
    if (!code.trim()) return setGift({ state: 'none' });
    setGift({ state: 'checking' });
    try {
      const response = await fetch(`/api/gift-cards/validate?code=${encodeURIComponent(code.trim())}&language=${encodeURIComponent(locale)}`);
      const body = (await response.json().catch(() => ({}))) as { valid?: boolean; code?: string; itemName?: string; reason?: string };
      if (body.valid) setGift({ state: 'valid', code: body.code ?? code.trim(), itemName: body.itemName ?? '' });
      else setGift({ state: 'invalid', reason: body.reason ?? 'not_found' });
    } catch {
      setGift({ state: 'invalid', reason: 'error' });
    }
  }, [locale]);

  useEffect(() => {
    if (features.memberPricing && initial.member) void checkMember(initial.member);
    if (features.giftCards && initial.gift) void checkGift(initial.gift);
  }, [checkGift, checkMember, features.giftCards, features.memberPricing, initial.gift, initial.member]);

  // The basket's prices follow the member's rule, and services no longer offered leave it. The first time, a link with
  // ?item= (and &minutes=) starts an empty basket with that service.
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    if (!restored) return;
    const next = openBasket(null);
    for (const line of basket.lines()) {
      const item = bySlug.get(line.itemSlug);
      if (!item) continue;
      const resolved = priceOf(item, line.minutes);
      next.add({ itemSlug: line.itemSlug, itemName: item.title, categorySlug: item.categorySlug, minutes: line.minutes, price: resolved?.price ?? line.price });
    }
    if (!prefilled) {
      setPrefilled(true);
      const item = initial.item ? bySlug.get(initial.item) : undefined;
      if (item && next.lines().length === 0) {
        const minutes = Number(initial.minutes);
        const resolved = Number.isInteger(minutes) && minutes > 0 ? priceOf(item, minutes) : null;
        if (resolved) next.add({ itemSlug: item.slug, itemName: item.title, categorySlug: item.categorySlug, minutes: resolved.minutes, price: resolved.price });
        else setPick({ item: item.slug, minutes: '' });
      }
    }
    setBasket(next);
  }, [restored, rule]);

  const fit = homeVisits && lines.length ? eligibility([...lines], homeVisits.eligibleSlugs, homeVisits.settings) : { status: 'ineligible' as const };
  const showPlace = homeVisits !== null && fit.status !== 'ineligible';
  const visit = atHome && homeVisits && point ? visitQuote(homeVisits.base, point, homeVisits.settings) : null;
  const calloutFee = visit?.ok ? visit.calloutFee : 0;
  const addressComplete = Boolean(address.street.trim() && address.city.trim() && address.postalCode.trim());
  const placeReady = !atHome || (addressComplete && Boolean(visit?.ok));

  useEffect(() => {
    if (fit.status !== 'eligible' && atHome) setAtHome(false);
  }, [fit.status, atHome]);

  // The free times of the chosen day for the basket's length.
  useEffect(() => {
    if (step !== 3) return undefined;
    if (!date || totals.minutes === 0) {
      setTime('');
      return setDay({ state: 'idle', slots: [] });
    }
    if (date < dates.earliestDate) {
      setTime('');
      return setDay({ state: 'tooSoon', slots: [] });
    }
    const weekday = dayOfWeek(date);
    if (dates.byAppointmentDays.includes(weekday) || dates.closedDays.includes(weekday)) {
      setTime('');
      return setDay({ state: dates.byAppointmentDays.includes(weekday) ? 'appointment' : 'closed', slots: [] });
    }
    const controller = new AbortController();
    setDay({ state: 'loading', slots: [] });
    fetch(`/api/availability?date=${date}&minutes=${totals.minutes}${atHome ? '&travel=1' : ''}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { slots?: Slot[]; code?: string };
        if (body.slots) {
          const slots = body.slots;
          setDay({ state: 'ready', slots });
          setTime((chosen) => (slots.some((slot) => slot.start === chosen) ? chosen : ''));
        }
        else setDay({ state: body.code === 'TOO_SOON' ? 'tooSoon' : 'error', slots: [] });
      })
      .catch((reason: unknown) => {
        if ((reason as { name?: string }).name !== 'AbortError') setDay({ state: 'error', slots: [] });
      });
    return () => controller.abort();
  }, [step, date, totals.minutes, atHome, dates, refresh]);

  // The summary from the server: the prices it will charge, the gift card's value, the deposit and the balance.
  const memberApplied = member.state === 'valid' ? member.code : '';
  const giftApplied = gift.state === 'valid' ? gift.code : '';
  const linesKey = lines.map((line) => `${line.itemSlug}:${line.minutes}`).join(',');
  useEffect(() => {
    if (!linesKey) return setSummary(null);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch('/api/reserve/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          items: linesKey.split(',').map((entry) => ({ itemSlug: entry.split(':')[0], minutes: Number(entry.split(':')[1]) })),
          language: locale, memberCode: memberApplied || undefined, giftCardCode: giftApplied || undefined,
          isHomeVisit: atHome, point: atHome ? point : undefined, date: date || undefined, time: time || undefined,
        }),
      })
        .then((response) => response.json())
        .then((body: QuoteView) => setSummary(body))
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [linesKey, locale, memberApplied, giftApplied, atHome, point, date, time]);

  const quoted = summary && summary.ok ? summary : null;
  const giftRefused = gift.state === 'invalid' || (gift.state === 'valid' && quoted?.giftCard.status === 'not_applicable');
  const total = quoted ? quoted.total : totals.price + calloutFee;
  const { deposit, balance } = quoted ? quoted : depositFor(total, 0);
  const unavailable = quoted ? quoted.lines.filter((line) => !line.available) : [];

  function addPicked() {
    const item = bySlug.get(pick.item);
    const minutes = Number(pick.minutes);
    const resolved = item ? priceOf(item, minutes) : null;
    if (!item || !resolved) return;
    const added = basket.add({ itemSlug: item.slug, itemName: item.title, categorySlug: item.categorySlug, minutes: resolved.minutes, price: resolved.price });
    if (!added.ok) return setError(t(added.code === 'BASKET_FULL' ? 'basketFull' : 'errors.FAILED'));
    setError('');
    setPick({ item: '', minutes: '' });
  }

  function fromBasket() {
    setError('');
    if (showPlace) setStep(2);
    else {
      setAtHome(false);
      setStep(3);
    }
  }

  async function findAddress() {
    if (!addressComplete) return;
    setGeocoding('finding');
    try {
      const response = await fetch('/api/home-visits/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ street: address.street, city: address.city, postalCode: address.postalCode }),
      });
      const body = (await response.json().catch(() => ({}))) as { point?: Point | null };
      if (response.ok && body.point) {
        setPoint(body.point);
        setGeocoding('idle');
      } else if (response.ok) setGeocoding('notFound');
      else setGeocoding(response.status === 503 ? 'off' : response.status === 429 ? 'busy' : 'error');
    } catch {
      setGeocoding('error');
    }
  }

  async function book() {
    setSubmitting(true);
    setError('');
    setSlotTaken(false);
    try {
      const response = await fetch('/api/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: lines.map((line) => ({ itemSlug: line.itemSlug, minutes: line.minutes, categorySlug: line.categorySlug })),
          date, time, name: details.name, phone: details.phone, email: details.email, message: details.message, honeypot: details.website,
          language: locale,
          isHomeVisit: atHome,
          ...(atHome && point ? { homeVisitAddress: { ...address, lat: point.lat, lng: point.lng } } : {}),
          ...(memberApplied ? { memberCode: memberApplied } : {}),
          ...(giftApplied ? { giftCardCode: giftApplied } : {}),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { url?: string; confirmed?: boolean; code?: string; retryAfter?: number };
      if (response.ok && (body.confirmed || body.url)) {
        if (body.confirmed) {
          basket.clear();
          window.location.assign(`${prefix}/reserve/success?booked=1`);
        } else window.location.assign(body.url as string);
        return;
      }
      const code = body.code ?? 'FAILED';
      setEmailRefused(code === 'INVALID_EMAIL');
      if (code === 'EMAIL_NOT_VERIFIED') {
        setVerify((current) => (current === 'off' ? 'ask' : current));
      } else if (code === 'SLOT_TAKEN') {
        setSlotTaken(true);
        setTime('');
        setStep(3);
        setRefresh((value) => value + 1);
      } else if (TIME_CODES.includes(code)) {
        setStep(3);
        setError(t(`errors.${code}`));
      } else if (code === 'TOO_MANY_REQUESTS') {
        setError(t('errors.TOO_MANY_REQUESTS', { minutes: Math.max(1, Math.ceil((body.retryAfter ?? 60) / 60)) }));
      } else setError(t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.FAILED'));
    } catch {
      setError(t('errors.FAILED'));
    }
    setSubmitting(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (details.website || submitting) return;
    await book();
  }

  async function sendCode() {
    setVerifyBusy(true);
    setError('');
    const response = await fetch('/api/email-verify/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: details.email.trim(), language: locale, purpose: 'booking' }),
    }).catch(() => null);
    const body = response ? ((await response.json().catch(() => ({}))) as { error?: string; retryAfter?: number }) : {};
    if (response?.ok) {
      setVerify('sent');
      setCodeRefused(false);
    }
    else if (body.error === 'TOO_MANY_REQUESTS') setError(gifts('errors.TOO_MANY_REQUESTS', { minutes: Math.max(1, Math.ceil((body.retryAfter ?? 60) / 60)) }));
    else setError(body.error && gifts.has(`errors.${body.error}`) ? gifts(`errors.${body.error}`) : gifts('errors.NOT_SENT'));
    setVerifyBusy(false);
  }

  // The typed code confirms the address (this browser keeps the confirmation as a cookie), and the booking is sent again.
  async function confirmCode() {
    setVerifyBusy(true);
    setError('');
    const response = await fetch('/api/email-verify/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: details.email.trim(), code: emailCode.trim() }),
    }).catch(() => null);
    setVerifyBusy(false);
    if (!response?.ok) {
      setCodeRefused(true);
      return setError(gifts('errors.INVALID_CODE'));
    }
    setCodeRefused(false);
    setVerify('off');
    setEmailCode('');
    await book();
  }

  const steps = showPlace ? [1, 2, 3, 4] : [1, 3, 4];
  const picked = bySlug.get(pick.item);
  const choosable = items.filter((item) => lengthsOf(item, rule).some((minutes) => priceOf(item, minutes)));
  const whenText = date && time
    ? `${new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))}, ${time}`
    : '';
  const deadlineText = quoted?.freeCancellationDeadline
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: dates.timeZone }).format(new Date(quoted.freeCancellationDeadline))
    : '';

  return (
    <Card padding="lg">
      <form onSubmit={submit} noValidate>
        <input type="text" name="website" value={details.website} onChange={(event) => setDetails({ ...details, website: event.target.value })} className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />

        {step === 1 && (
          <div className="space-y-4">
            {choosable.length === 0 ? (
              <Notice>{t('noBookableItems')}</Notice>
            ) : (
              <>
                <label className="block">
                  <span className={labelClass}>{t('itemLabel')}</span>
                  <select className={inputClass} value={pick.item} disabled={lockExtras && lines.length > 0} onChange={(event) => setPick({ item: event.target.value, minutes: '' })}>
                    <option value="">{t('itemPlaceholder')}</option>
                    {choosable.map((item) => (
                      <option key={item.slug} value={item.slug}>{item.title}</option>
                    ))}
                  </select>
                </label>
                {picked && (
                  <label className="block">
                    <span className={labelClass}>{t('durationLabel')}</span>
                    <select className={inputClass} value={pick.minutes} onChange={(event) => setPick({ ...pick, minutes: event.target.value })}>
                      <option value="">{t('durationPlaceholder')}</option>
                      {lengthsOf(picked, rule).map((minutes) => {
                        const resolved = priceOf(picked, minutes);
                        if (!resolved) return null;
                        const usual = picked.options.find((option) => option.minutes === minutes)?.price;
                        return (
                          <option key={minutes} value={String(minutes)}>
                            {usual !== undefined && resolved.price < usual
                              ? t('durationOptionMember', { minutes, price: money(resolved.price), usual: money(usual) })
                              : t('durationOption', { minutes, price: money(resolved.price) })}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}
                <Button type="button" className="w-full" disabled={!pick.item || !pick.minutes || (lockExtras && lines.length > 0)} onClick={addPicked}>
                  {t('addToBasket')}
                </Button>
              </>
            )}
            {member.state === 'valid' && <Notice tone="success">{t('memberApplied')}</Notice>}

            <div className="rounded-md border border-border-default bg-surface-raised p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-medium text-text-secondary">{icons.basket}{t('basketTitle')}</h2>
                {lines.length > 0 && (
                  <button type="button" className="text-xs text-text-muted hover:text-text-secondary" onClick={() => basket.clear()}>
                    {t('basketClear')}
                  </button>
                )}
              </div>
              {lines.length === 0 ? (
                <p className="text-sm text-text-muted">{t('basketEmpty')}</p>
              ) : (
                <ul className="space-y-2">
                  {lines.map((line: BookingLine, index) => (
                    <li key={line.id}>
                      <div className="flex items-start justify-between gap-2 rounded-md bg-surface-default px-3 py-2">
                        <div>
                          <p className="text-sm text-text-secondary">{line.itemName}</p>
                          <p className="text-xs text-text-muted">{t('lineDetail', { minutes: line.minutes, price: money(line.price) })}</p>
                        </div>
                        <button type="button" className="text-sm text-text-muted hover:text-text-secondary" aria-label={t('basketRemove', { item: line.itemName })} onClick={() => basket.remove(line.id)}>
                          ×
                        </button>
                      </div>
                      {index < lines.length - 1 && bookingTerms.gapMinutes > 0 && <p className="px-2 pt-1 text-xs text-text-muted">{t('basketGap', { minutes: bookingTerms.gapMinutes })}</p>}
                    </li>
                  ))}
                  <li className="mt-3 border-t border-border-default pt-3 text-sm">
                    <p className="flex justify-between text-text-muted"><span>{t('basketTotalMinutes')}</span><span>{t('minutes', { minutes: totals.minutes })}</span></p>
                    <p className="mt-1 flex justify-between text-text-secondary"><span>{t('basketTotal')}</span><span className="text-action-primary">{money(totals.price)}</span></p>
                    <p className="mt-1 text-xs text-text-muted">
                      {deposit > 0 ? t('depositLine', { percent: bookingTerms.depositPercent, amount: money(deposit) }) : t('noDepositLine')}
                    </p>
                  </li>
                </ul>
              )}
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="button" className="w-full" disabled={lines.length === 0} onClick={fromBasket}>
              {t('continue')}
            </Button>
          </div>
        )}

        {step === 2 && homeVisits && (
          <div className="space-y-4">
            {fit.status === 'duration_shortfall' ? (
              <>
                <Notice>{t('homeTooShort', { minutes: homeVisits.settings.minimumMinutes })}</Notice>
                <div className="flex gap-3">
                  <Button type="button" variant="ghost" className="flex-1 gap-2" onClick={() => setStep(1)}>{icons.back}{t('back')}</Button>
                  <Button type="button" className="flex-1" onClick={() => { setAtHome(false); setStep(3); }}>{t('continueAtShop')}</Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-text-secondary">{t('whereTitle')}</p>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('whereTitle')}>
                  {[false, true].map((home) => (
                    <button
                      key={String(home)}
                      type="button"
                      role="radio"
                      aria-checked={atHome === home}
                      onClick={() => setAtHome(home)}
                      className={`rounded-md border px-3 py-2 text-sm transition-colors ${atHome === home ? 'border-action-primary bg-action-primary font-medium text-action-on-primary' : 'border-text-muted text-text-muted hover:border-action-primary hover:text-text-secondary'}`}
                    >
                      {home ? t('atHome') : t('atShop')}
                    </button>
                  ))}
                </div>
                {atHome && (
                  <div className="space-y-3 rounded-md border border-border-default bg-surface-raised p-4">
                    <label className="block">
                      <span className={labelClass}>{t('addressStreet')}</span>
                      <input className={inputClass} value={address.street} autoComplete="street-address" onChange={(event) => setAddress({ ...address, street: event.target.value })} />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className={labelClass}>{t('addressCity')}</span>
                        <input className={inputClass} value={address.city} autoComplete="address-level2" onChange={(event) => setAddress({ ...address, city: event.target.value })} />
                      </label>
                      <label className="block">
                        <span className={labelClass}>{t('addressPostalCode')}</span>
                        <input className={inputClass} value={address.postalCode} autoComplete="postal-code" onChange={(event) => setAddress({ ...address, postalCode: event.target.value })} />
                      </label>
                    </div>
                    <label className="block">
                      <span className={labelClass}>{t('addressNotes')}</span>
                      <textarea className={inputClass} rows={2} value={address.notes} placeholder={t('addressNotesPlaceholder')} onChange={(event) => setAddress({ ...address, notes: event.target.value })} />
                    </label>
                    {homeVisits.geocoding && geocoding !== 'off' && (
                      <Button type="button" variant="secondary" size="sm" disabled={!addressComplete || geocoding === 'finding'} onClick={findAddress}>
                        {geocoding === 'finding' ? t('finding') : t('findAddress')}
                      </Button>
                    )}
                    {geocoding === 'notFound' && <Notice tone="warning">{t('addressNotFound')}</Notice>}
                    {(geocoding === 'busy' || geocoding === 'error') && <Notice tone="warning">{t('findFailed')}</Notice>}
                    <p className="text-xs text-text-muted">{geocoding === 'off' ? t('placePin') : t('mapHelp')}</p>
                    <HomeVisitMap
                      base={homeVisits.base}
                      point={point}
                      onPick={setPoint}
                      tiles={homeVisits.tiles}
                      attribution={homeVisits.attribution}
                      labels={{ shop: t('mapShop'), home: t('mapHome') }}
                    />
                    {visit && <p className="text-sm text-text-muted">{t('distance', { distance: Math.round(visit.distanceKm) })}</p>}
                    {visit && !visit.ok && <Notice tone="error">{t('outsideArea', { radius: homeVisits.settings.radiusKm, distance: Math.round(visit.distanceKm) })}</Notice>}
                    <p className="flex justify-between rounded-md bg-surface-default px-3 py-2 text-sm">
                      <span className="text-text-muted">{t('calloutFee')}</span>
                      <span className="text-action-primary">{money(homeVisits.settings.calloutFee)}</span>
                    </p>
                    {!placeReady && <p className="text-xs text-text-muted">{t('addressNeeded')}</p>}
                  </div>
                )}
                <div className="flex gap-3">
                  <Button type="button" variant="ghost" className="gap-2" onClick={() => setStep(1)}>{icons.back}{t('back')}</Button>
                  <Button type="button" className="flex-1" disabled={!placeReady} onClick={() => setStep(3)}>{t('next')}</Button>
                </div>
              </>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <label className="block">
              <span className={labelClass}>{t('dateLabel')}</span>
              <input type="date" className={inputClass} value={date} min={dates.earliestDate} onChange={(event) => { setSlotTaken(false); setError(''); setDate(event.target.value); }} />
            </label>
            {slotTaken && <Notice tone="error">{t('slotTaken')}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
            {day.state === 'loading' && <p className="text-sm text-text-muted">{t('loadingSlots')}</p>}
            {day.state === 'closed' && <Notice tone="warning">{t('closedDay')}</Notice>}
            {day.state === 'appointment' && (
              <Notice tone="warning">
                {contact.phone || contact.email
                  ? t('byAppointmentDay', { contact: [contact.phone, contact.email].filter(Boolean).join(', ') })
                  : t('byAppointmentDayNoContact')}
              </Notice>
            )}
            {day.state === 'tooSoon' && <Notice tone="warning">{t('tooSoon', { date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${dates.earliestDate}T12:00:00Z`)) })}</Notice>}
            {day.state === 'error' && <Notice tone="error">{t('slotsError')}</Notice>}
            {day.state === 'ready' && day.slots.length === 0 && <Notice tone="warning">{t('noSlots')}</Notice>}
            {day.slots.length > 0 && (
              <fieldset>
                <legend className={labelClass}>{t('timeLabel')}</legend>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {day.slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      aria-pressed={time === slot.start}
                      onClick={() => { setSlotTaken(false); setTime(slot.start); }}
                      className={`rounded-md px-3 py-2 text-sm transition-colors ${time === slot.start ? 'bg-action-primary font-medium text-action-on-primary' : 'border border-text-muted text-text-muted hover:border-action-primary hover:text-text-secondary'}`}
                    >
                      {slot.start}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="flex gap-3">
              <Button type="button" variant="ghost" className="gap-2" onClick={() => setStep(showPlace ? 2 : 1)}>{icons.back}{t('back')}</Button>
              <Button type="button" className="flex-1" disabled={!date || !time} onClick={() => { setError(''); setStep(4); }}>{t('next')}</Button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-4">
            <section className="rounded-md border border-border-default bg-surface-raised p-4 text-sm text-text-muted" aria-live="polite">
              <h2 className="mb-2 font-medium text-text-secondary">{t('summaryTitle')}</h2>
              <p className="text-text-secondary">{whenText}</p>
              <ul className="mt-2 space-y-1">
                {(quoted ? quoted.lines : lines).map((line, index) => (
                  <li key={`${line.itemSlug}-${index}`} className="flex justify-between gap-4">
                    <span className="text-text-secondary">{t('summaryLine', { item: line.itemName, minutes: line.minutes })}</span>
                    <span>{money(line.price)}</span>
                  </li>
                ))}
              </ul>
              {unavailable.map((line) => (
                <p key={`missing-${line.itemSlug}`} className="mt-1 text-status-error">{t('unavailableLine', { item: line.itemName })}</p>
              ))}
              {atHome && (
                <div className="mt-3 border-t border-border-default pt-3">
                  <p className="text-text-secondary">{t('summaryHome', { address: `${address.street}, ${address.postalCode} ${address.city}` })}</p>
                  {address.notes.trim() && <p>{t('summaryNotes', { notes: address.notes })}</p>}
                  <p className="flex justify-between"><span>{t('calloutFee')}</span><span>{money(calloutFee)}</span></p>
                </div>
              )}
              <div className="mt-3 space-y-1 border-t border-border-default pt-3">
                <p className="flex justify-between text-text-secondary"><span>{t('summaryTotal')}</span><span className="text-action-primary">{money(total)}</span></p>
                {quoted && quoted.giftCard.value > 0 && <p className="flex justify-between"><span>{t('summaryCard')}</span><span>- {money(quoted.giftCard.value)}</span></p>}
                <p className="flex justify-between"><span>{t('summaryDeposit')}</span><span className="text-text-secondary">{money(deposit)}</span></p>
                <p className="flex justify-between"><span>{t('summaryBalance')}</span><span className="text-text-secondary">{money(balance)}</span></p>
                {deadlineText && deposit > 0 && <p className="pt-1">{t('summaryDeadline', { deadline: deadlineText })}</p>}
                {features.giftCards && <p className="pt-1 text-xs">{t('summaryCardNote')}</p>}
              </div>
            </section>

            {features.memberPricing && (
              <div className="rounded-md border border-border-default p-4">
                <label className="block">
                  <span className={labelClass}>{t('memberCodeLabel')}</span>
                  <input
                    className={`${inputClass} font-mono tracking-wider`}
                    value={memberCode}
                    placeholder="XXXX-XXXX-XXXX"
                    autoComplete="off"
                    onChange={(event) => { setMemberCode(event.target.value.toUpperCase()); if (member.state !== 'none') setMember({ state: 'none' }); }}
                    onBlur={() => void checkMember(memberCode)}
                    aria-invalid={member.state === 'invalid' || undefined}
                    aria-describedby={member.state === 'invalid' ? 'member-code-error' : undefined}
                  />
                </label>
                {member.state === 'checking' && <p className="mt-1 text-xs text-text-muted">{t('checking')}</p>}
                {member.state === 'valid' && <p className="mt-1 text-sm text-status-success">{t('memberApplied')}</p>}
                {member.state === 'invalid' && <p id="member-code-error" className="mt-1 text-sm text-status-error">{t(`member.${['expired', 'revoked'].includes(member.reason) ? member.reason : 'not_found'}`)}</p>}
              </div>
            )}

            {features.giftCards && (
              <div className="rounded-md border border-border-default p-4">
                <label className="block">
                  <span className={labelClass}>{t('giftCardLabel')}</span>
                  <input
                    className={`${inputClass} font-mono tracking-wider`}
                    value={giftCode}
                    placeholder="XXXX-XXXX-XXXX"
                    autoComplete="off"
                    onChange={(event) => { setGiftCode(event.target.value.toUpperCase()); if (gift.state !== 'none') setGift({ state: 'none' }); }}
                    onBlur={() => void checkGift(giftCode)}
                    aria-invalid={giftRefused || undefined}
                    aria-describedby={giftRefused ? 'gift-code-error' : undefined}
                  />
                </label>
                {gift.state === 'checking' && <p className="mt-1 text-xs text-text-muted">{t('checking')}</p>}
                {gift.state === 'valid' && quoted?.giftCard.status === 'applied' && <p className="mt-1 text-sm text-status-success">{t('giftCardApplied', { amount: money(quoted.giftCard.value) })}</p>}
                {gift.state === 'valid' && quoted?.giftCard.status === 'not_applicable' && <p id="gift-code-error" className="mt-1 text-sm text-status-error">{t('giftCardNotApplicable', { item: gift.itemName })}</p>}
                {gift.state === 'invalid' && <p id="gift-code-error" className="mt-1 text-sm text-status-error">{t(`gift.${['expired', 'redeemed'].includes(gift.reason) ? gift.reason : 'not_found'}`)}</p>}
              </div>
            )}

            <label className="block">
              <span className={labelClass}>{t('nameLabel')}</span>
              <input className={inputClass} value={details.name} autoComplete="name" required onChange={(event) => setDetails({ ...details, name: event.target.value })} />
            </label>
            <label className="block">
              <span className={labelClass}>{t('phoneLabel')}</span>
              <input type="tel" className={inputClass} value={details.phone} autoComplete="tel" required onChange={(event) => setDetails({ ...details, phone: event.target.value })} />
            </label>
            <label className="block">
              <span className={labelClass}>{t('emailLabel')}</span>
              <input type="email" className={inputClass} value={details.email} autoComplete="email" required
                onChange={(event) => { setDetails({ ...details, email: event.target.value }); setVerify('off'); setEmailRefused(false); }}
                aria-invalid={emailRefused || undefined} aria-describedby={emailRefused && error ? 'booking-error' : undefined} />
            </label>
            <label className="block">
              <span className={labelClass}>{t('messageLabel')}</span>
              <textarea className={inputClass} rows={3} value={details.message} placeholder={t('messagePlaceholder')} onChange={(event) => setDetails({ ...details, message: event.target.value })} />
            </label>
            <label className="flex items-start gap-2 text-sm text-text-muted">
              <input type="checkbox" className={`${checkboxClass} mt-1`} checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
              <span>{t.rich('acceptTerms', { link: (chunks) => <a href={termsHref} target="_blank" rel="noopener noreferrer" className="underline">{chunks}</a> })}</span>
            </label>
            {verify !== 'off' && (
              <div className="space-y-3 rounded-md border border-border-default bg-surface-raised p-4">
                <p className="font-medium text-text-secondary">{t('verifyTitle')}</p>
                {verify === 'ask' ? (
                  <>
                    <p className="text-sm text-text-muted">{t('verifyDescription', { email: details.email.trim() })}</p>
                    <Button type="button" className="w-full" disabled={verifyBusy} onClick={() => void sendCode()}>{verifyBusy ? t('verifySending') : t('verifySend')}</Button>
                  </>
                ) : (
                  <>
                    <p className="text-sm text-text-muted">{t('verifySent', { email: details.email.trim() })}</p>
                    <label className="block">
                      <span className={labelClass}>{t('verifyCodeLabel')}</span>
                      <input
                        className={`${inputClass} font-mono tracking-wider`}
                        value={emailCode}
                        autoComplete="one-time-code"
                        onChange={(event) => { setEmailCode(event.target.value.toUpperCase()); setCodeRefused(false); }}
                        aria-invalid={codeRefused || undefined}
                        aria-describedby={codeRefused && error ? 'booking-error' : undefined}
                      />
                    </label>
                    <Button type="button" className="w-full" disabled={verifyBusy || submitting || emailCode.trim().length < 4} onClick={() => void confirmCode()}>
                      {t('verifyConfirm')}
                    </Button>
                    <button type="button" className="text-sm text-text-muted underline" disabled={verifyBusy} onClick={() => void sendCode()}>{t('verifyResend')}</button>
                  </>
                )}
              </div>
            )}
            {error && <Notice tone="error" id="booking-error">{error}</Notice>}
            <div className="flex gap-3">
              <Button type="button" variant="ghost" className="gap-2" onClick={() => setStep(3)}>{icons.back}{t('back')}</Button>
              <Button
                type="submit"
                className="flex-1"
                disabled={submitting || !accepted || !details.name.trim() || !details.phone.trim() || !details.email.trim() || unavailable.length > 0}
              >
                {submitting ? t('sending') : deposit > 0 ? t('payDeposit', { amount: money(deposit) }) : t('confirmBooking')}
              </Button>
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-center gap-2" aria-hidden="true">
          {steps.map((entry) => (
            <span key={entry} className={`h-2 w-8 rounded-full ${entry <= step ? 'bg-action-primary' : 'bg-surface-raised'}`} />
          ))}
        </div>
      </form>
    </Card>
  );
}
