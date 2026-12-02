'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button, Card, Container, Notice, SectionHeading, inputClass, labelClass } from '@/ui/primitives';
import { currencyDigits, price } from '@/features/money';
import { discountPercentFor, resolveItemPrice } from '@/features/member-pricing-web';

type LocalText = Record<string, string>;
type Mode = 'discount' | 'custom' | 'mixed';
type Unit = 'weeks' | 'months' | 'year';
type ItemPrice = { minutes: number; price: number; type?: 'discount' | 'fixed'; discountPercent?: number };
type Rule = { mode: Mode; discountPercent: number; itemSlugs: string[]; categorySlugs: string[]; allItems: boolean; itemPricing?: Record<string, ItemPrice> };
type Member = {
  code: string;
  planId: string;
  planTitle: LocalText | null;
  name: string;
  email: string;
  status: 'active' | 'expired' | 'revoked';
  language: string;
  rule: Rule;
  issuedAt: string;
  expiresAt: string;
};
type Plan = { id: string; title: LocalText; conditions: LocalText; rule: Rule; validity: { amount: number; unit: Unit }; active: boolean; memberCount: number; createdAt: string; members: Member[] };
type Limits = { minimumFixedPrice: number; maximumFixedPrice: number; fixedPriceStep: number; minimumMinutes: number; maximumMinutes: number; minutesStep: number; sessionMinutes: number };
type Item = { slug: string; categorySlug: string; name: string; categoryName: string; options: Array<{ label: string; minutes: number; price: number }> };
type Category = { slug: string; name: string };
type Scope = 'items' | 'categories' | 'all';
type Entry = { type: 'fixed' | 'discount'; minutes: number; price: number; discountPercent: number };
type Form = {
  title: LocalText;
  conditions: LocalText;
  mode: Mode;
  scope: Scope;
  itemSlugs: string[];
  categorySlugs: string[];
  discountPercent: number;
  pricing: Record<string, Entry>;
  amount: number;
  unit: Unit;
};
type SignUp = { sessionId: string; address: string; qr: string; state: 'pending_email' | 'pending_approval' | 'approved' | 'expired'; name: string | null; email: string | null; emailSent?: boolean };

const blank = (): Form => ({
  title: {}, conditions: {}, mode: 'discount', scope: 'all', itemSlugs: [], categorySlugs: [], discountPercent: 10, pricing: {}, amount: 3, unit: 'months',
});

const unit = 10 ** currencyDigits;

async function call(path: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; value: Record<string, unknown> }> {
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: response.ok, status: response.status, value };
}

// The owner's member plans: the three ways members pay, sign-ups by link or QR code, the members of each plan, and the
// lookup of one member's code.
export function MembersAdmin({ languages, items, categories, limits, code, timeZone }: { languages: string[]; items: Item[]; categories: Category[]; limits: Limits; code: string | null; timeZone: string }) {
  const t = useTranslations('MembersAdmin');
  const m = useTranslations('Members');
  const names = useTranslations('LanguageSwitcher');
  const locale = useLocale();
  const router = useRouter();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Plan | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [resend, setResend] = useState<{ code: string; email: string; state: 'idle' | 'sending' | 'sent' | 'error' } | null>(null);
  const [resendAll, setResendAll] = useState<{ planId: string; state: 'confirm' | 'sending' | 'done' | 'error'; sent?: number; failed?: number } | null>(null);
  const [signUp, setSignUp] = useState<SignUp | null>(null);
  const [copied, setCopied] = useState(false);
  const [lookupText, setLookupText] = useState('');

  const message = useCallback(
    (failure: unknown) => {
      const key = `errors.${typeof failure === 'string' ? failure : 'default'}`;
      const values = { minimum: price(limits.minimumFixedPrice, locale), maximum: price(limits.maximumFixedPrice, locale), step: price(limits.fixedPriceStep, locale) };
      return t.has(key) ? t(key, values) : t('errors.default');
    },
    [t, limits, locale],
  );

  const load = useCallback(async () => {
    const result = await call('/api/member-pricing/plans', 'GET');
    if (!result.ok) {
      setError(message(result.value.error));
      setPlans([]);
      return;
    }
    setPlans((result.value.plans as Plan[]) ?? []);
  }, [message]);

  useEffect(() => {
    if (!code) load();
  }, [code, load]);

  // While a sign-up is open, watch for the person's details and for approval.
  useEffect(() => {
    if (!signUp || signUp.state === 'approved' || signUp.state === 'expired') return;
    const sessionId = signUp.sessionId;
    const timer = setInterval(async () => {
      const result = await call(`/api/member-pricing/sessions/${encodeURIComponent(sessionId)}?language=${encodeURIComponent(locale)}`, 'GET').catch(() => null);
      if (!result) return;
      if (result.status === 404) return setSignUp((current) => (current && current.sessionId === sessionId ? { ...current, state: 'expired' } : current));
      if (!result.ok) return;
      const value = result.value as { state: SignUp['state']; name: string | null; email: string | null };
      setSignUp((current) => (current && current.sessionId === sessionId && current.state !== 'approved' ? { ...current, state: value.state, name: value.name, email: value.email } : current));
    }, 2000);
    return () => clearInterval(timer);
  }, [signUp, locale]);

  const local = (text: LocalText | null) => (text ? text[locale] ?? Object.values(text)[0] ?? '' : '');
  const day = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone }).format(new Date(value));
  const itemName = (slug: string) => items.find((item) => item.slug === slug)?.name ?? slug;
  const validity = (value: { amount: number; unit: Unit }) => m(value.unit === 'weeks' ? 'validityWeeks' : value.unit === 'months' ? 'validityMonths' : 'validityYears', { count: value.amount });
  const scopeOf = (rule: Rule) =>
    rule.allItems ? m('allItems') : [...rule.categorySlugs.map((slug) => categories.find((category) => category.slug === slug)?.name ?? slug), ...rule.itemSlugs.map(itemName)].join(', ');
  const ruleLines = (rule: Rule) =>
    rule.mode === 'discount'
      ? [`${m('off', { percent: rule.discountPercent })}: ${scopeOf(rule)}`]
      : Object.entries(rule.itemPricing ?? {}).map(([slug, entry]) =>
          `${itemName(slug)}: ${entry.type === 'discount' ? m('off', { percent: entry.discountPercent ?? 0 }) : m('fixedLine', { minutes: entry.minutes, price: price(entry.price, locale) })}`,
        );
  const summary = (plan: Plan) =>
    plan.rule.mode === 'discount'
      ? t('summaryDiscount', { percent: plan.rule.discountPercent, validity: validity(plan.validity) })
      : t('summaryPriced', { mode: t(`mode_${plan.rule.mode}`), count: Object.keys(plan.rule.itemPricing ?? {}).length, validity: validity(plan.validity) });

  function entryFor(item: Item, type: 'fixed' | 'discount'): Entry {
    const first = [...item.options].sort((a, b) => a.minutes - b.minutes)[0];
    const minutes = first && first.minutes % limits.minutesStep === 0 && first.minutes >= limits.minimumMinutes && first.minutes <= limits.maximumMinutes ? first.minutes : 60;
    const step = limits.fixedPriceStep;
    const suggested = first ? Math.round(first.price / step) * step : limits.minimumFixedPrice;
    return { type, minutes, price: Math.min(limits.maximumFixedPrice, Math.max(limits.minimumFixedPrice, suggested)), discountPercent: 10 };
  }

  function open(plan: Plan | null) {
    setEditing(plan);
    setError('');
    if (!plan) {
      setForm(blank());
      setView('form');
      return;
    }
    const rule = plan.rule;
    const pricing: Record<string, Entry> = {};
    for (const [slug, entry] of Object.entries(rule.itemPricing ?? {})) {
      pricing[slug] = { type: rule.mode === 'custom' || entry.type !== 'discount' ? 'fixed' : 'discount', minutes: entry.minutes || 60, price: entry.price || limits.minimumFixedPrice, discountPercent: entry.discountPercent ?? 10 };
    }
    setForm({
      title: { ...plan.title },
      conditions: { ...plan.conditions },
      mode: rule.mode,
      scope: rule.allItems ? 'all' : rule.categorySlugs.length > 0 && rule.itemSlugs.length === 0 ? 'categories' : 'items',
      itemSlugs: rule.mode === 'discount' ? [...rule.itemSlugs] : [],
      categorySlugs: [...rule.categorySlugs],
      discountPercent: rule.discountPercent || 10,
      pricing,
      amount: plan.validity.amount,
      unit: plan.validity.unit,
    });
    setView('form');
  }

  const update = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const toggle = (list: string[], slug: string) => (list.includes(slug) ? list.filter((entry) => entry !== slug) : [...list, slug]);
  function togglePriced(item: Item) {
    const pricing = { ...form.pricing };
    if (pricing[item.slug]) delete pricing[item.slug];
    else pricing[item.slug] = entryFor(item, 'fixed');
    update({ pricing });
  }
  const setEntry = (slug: string, change: Partial<Entry>) => update({ pricing: { ...form.pricing, [slug]: { ...form.pricing[slug], ...change } } });

  function body() {
    const base = { title: form.title, conditions: form.conditions, mode: form.mode, validity: { amount: form.amount, unit: form.unit } };
    if (form.mode === 'discount') {
      return {
        ...base,
        discountPercent: form.discountPercent,
        itemSlugs: form.scope === 'items' ? form.itemSlugs : [],
        categorySlugs: form.scope === 'categories' ? form.categorySlugs : [],
        allItems: form.scope === 'all',
      };
    }
    const itemPricing: Record<string, ItemPrice> = {};
    for (const [slug, entry] of Object.entries(form.pricing)) {
      itemPricing[slug] =
        form.mode === 'mixed' && entry.type === 'discount'
          ? { type: 'discount', discountPercent: entry.discountPercent, minutes: 0, price: 0 }
          : { type: 'fixed', minutes: entry.minutes, price: entry.price };
    }
    return { ...base, itemPricing };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await call(editing ? `/api/member-pricing/plans/${encodeURIComponent(editing.id)}` : '/api/member-pricing/plans', editing ? 'PUT' : 'POST', body());
    setBusy(false);
    if (!result.ok) return setError(message(result.value.error));
    setView('list');
    await load();
  }

  async function act(path: string, method: string, payload?: unknown): Promise<Record<string, unknown> | null> {
    setError('');
    const result = await call(path, method, payload);
    if (!result.ok) {
      setError(message(result.value.error));
      return null;
    }
    return result.value;
  }

  async function openSignUp(plan: Plan) {
    const value = await act('/api/member-pricing/sessions', 'POST', { planId: plan.id, language: locale });
    if (value) setSignUp({ sessionId: String(value.sessionId), address: String(value.address), qr: String(value.qr), state: 'pending_email', name: null, email: null });
  }

  async function approve() {
    if (!signUp) return;
    const value = await act(`/api/member-pricing/sessions/${encodeURIComponent(signUp.sessionId)}/approve`, 'POST');
    if (value) {
      setSignUp({ ...signUp, state: 'approved', name: String(value.name), email: String(value.email), emailSent: value.emailSent === true });
      await load();
    }
  }

  async function sendAgain() {
    if (!resend) return;
    setResend({ ...resend, state: 'sending' });
    const result = await call(`/api/member-pricing/members/${encodeURIComponent(resend.code)}/resend`, 'POST', { email: resend.email });
    setResend({ ...resend, state: result.ok ? 'sent' : 'error' });
    if (!result.ok) setError(message(result.value.error));
    await load();
  }

  async function sendAll(planId: string) {
    setResendAll({ planId, state: 'sending' });
    const result = await call(`/api/member-pricing/plans/${encodeURIComponent(planId)}/resend`, 'POST');
    setResendAll(result.ok ? { planId, state: 'done', sent: Number(result.value.sent), failed: Number(result.value.failed) } : { planId, state: 'error' });
  }

  if (code) return <MemberLookup code={code} items={items} categories={categories} timeZone={timeZone} />;

  if (view === 'form') {
    const priced = items.filter((item) => form.pricing[item.slug]);
    const minuteChoices: number[] = [];
    for (let minutes = Math.ceil(limits.minimumMinutes / limits.minutesStep) * limits.minutesStep; minutes <= limits.maximumMinutes; minutes += limits.minutesStep) minuteChoices.push(minutes);
    return (
      <main>
        <Container className="py-16">
          <div className="mx-auto max-w-3xl">
            <SectionHeading as="h1">{editing ? t('editPlan') : t('addPlan')}</SectionHeading>
            <Card padding="lg" className="mt-8">
              <form onSubmit={save} className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  {languages.map((language) => (
                    <label key={`title-${language}`} className="block">
                      <span className={labelClass}>{t('titleIn', { language: names(language) })}</span>
                      <input type="text" value={form.title[language] ?? ''} onChange={(event) => update({ title: { ...form.title, [language]: event.target.value } })} className={inputClass} required={language === languages[0]} />
                    </label>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {languages.map((language) => (
                    <label key={`conditions-${language}`} className="block">
                      <span className={labelClass}>{t('conditionsIn', { language: names(language) })}</span>
                      <textarea value={form.conditions[language] ?? ''} onChange={(event) => update({ conditions: { ...form.conditions, [language]: event.target.value } })} className={`${inputClass} resize-y`} rows={3} />
                    </label>
                  ))}
                </div>

                <fieldset>
                  <legend className={labelClass}>{t('mode')}</legend>
                  <div className="flex flex-wrap gap-6">
                    {(['discount', 'custom', 'mixed'] as const).map((mode) => (
                      <label key={mode} className="flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
                        <input type="radio" name="mode" checked={form.mode === mode} onChange={() => update({ mode })} className="accent-action-primary" />
                        {t(`mode_${mode}`)}
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-text-muted">{t(`modeNote_${form.mode}`)}</p>
                </fieldset>

                {form.mode === 'discount' ? (
                  <>
                    <fieldset>
                      <legend className={labelClass}>{t('scope')}</legend>
                      <div className="mb-3 flex flex-wrap gap-6">
                        {(['items', 'categories', 'all'] as const).map((scope) => (
                          <label key={scope} className="flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
                            <input type="radio" name="scope" checked={form.scope === scope} onChange={() => update({ scope })} className="accent-action-primary" />
                            {t(`scope_${scope}`)}
                          </label>
                        ))}
                      </div>
                      {form.scope === 'items' && (
                        <div className="max-h-56 overflow-y-auto rounded-md border border-border-default bg-surface-raised p-3">
                          {items.map((item) => (
                            <label key={item.slug} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                              <input type="checkbox" checked={form.itemSlugs.includes(item.slug)} onChange={() => update({ itemSlugs: toggle(form.itemSlugs, item.slug) })} className="accent-action-primary" />
                              <span className="text-text-secondary">{item.name}</span>
                              <span className="text-xs text-text-muted">({item.categoryName})</span>
                            </label>
                          ))}
                        </div>
                      )}
                      {form.scope === 'categories' && (
                        <div className="rounded-md border border-border-default bg-surface-raised p-3">
                          {categories.map((category) => (
                            <label key={category.slug} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                              <input type="checkbox" checked={form.categorySlugs.includes(category.slug)} onChange={() => update({ categorySlugs: toggle(form.categorySlugs, category.slug) })} className="accent-action-primary" />
                              <span className="text-text-secondary">{category.name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </fieldset>
                    <label className="block">
                      <span className={labelClass}>{t('discountPercent')}</span>
                      <input type="number" min={1} max={99} value={form.discountPercent} onChange={(event) => update({ discountPercent: Number(event.target.value) })} className={inputClass} required />
                    </label>
                  </>
                ) : (
                  <fieldset>
                    <legend className={labelClass}>{t('pricedItems')}</legend>
                    <div className="max-h-56 overflow-y-auto rounded-md border border-border-default bg-surface-raised p-3">
                      {items.map((item) => (
                        <label key={item.slug} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                          <input type="checkbox" checked={Boolean(form.pricing[item.slug])} onChange={() => togglePriced(item)} className="accent-action-primary" />
                          <span className="text-text-secondary">{item.name}</span>
                          <span className="text-xs text-text-muted">({item.categoryName})</span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 space-y-2">
                      {priced.map((item) => {
                        const entry = form.pricing[item.slug];
                        const fixed = form.mode === 'custom' || entry.type === 'fixed';
                        return (
                          <div key={item.slug} className="space-y-2 rounded-md border border-border-default px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="min-w-[10rem] flex-1 text-sm text-text-secondary">{item.name}</span>
                              {form.mode === 'mixed' && (
                                <div className="flex gap-2">
                                  {(['fixed', 'discount'] as const).map((type) => (
                                    <Button key={type} type="button" size="sm" variant={entry.type === type ? 'primary' : 'ghost'} onClick={() => setEntry(item.slug, { type })}>
                                      {t(`type_${type}`)}
                                    </Button>
                                  ))}
                                </div>
                              )}
                            </div>
                            {fixed ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <select aria-label={t('minutes')} value={entry.minutes} onChange={(event) => setEntry(item.slug, { minutes: Number(event.target.value) })} className={`${inputClass} w-32`}>
                                  {minuteChoices.map((minutes) => (
                                    <option key={minutes} value={minutes}>
                                      {m('minutes', { count: minutes })}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="number"
                                  aria-label={t('price')}
                                  min={limits.minimumFixedPrice / unit}
                                  max={limits.maximumFixedPrice / unit}
                                  step={limits.fixedPriceStep / unit}
                                  value={entry.price / unit}
                                  onChange={(event) => setEntry(item.slug, { price: Math.round(Number(event.target.value) * unit) })}
                                  className={`${inputClass} w-32`}
                                />
                                <span className="text-sm text-action-primary">{price(entry.price, locale)}</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2">
                                <input type="number" aria-label={t('discountPercent')} min={1} max={99} value={entry.discountPercent} onChange={(event) => setEntry(item.slug, { discountPercent: Number(event.target.value) })} className={`${inputClass} w-24`} />
                                <span className="text-sm text-text-muted">%</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className={labelClass}>{t('validityAmount')}</span>
                    <input type="number" min={1} max={1000} value={form.amount} onChange={(event) => update({ amount: Number(event.target.value) })} className={inputClass} required />
                  </label>
                  <label className="block">
                    <span className={labelClass}>{t('validityUnit')}</span>
                    <select value={form.unit} onChange={(event) => update({ unit: event.target.value as Unit })} className={inputClass}>
                      <option value="weeks">{t('unit_weeks')}</option>
                      <option value="months">{t('unit_months')}</option>
                      <option value="year">{t('unit_year')}</option>
                    </select>
                  </label>
                </div>

                <div className="rounded-md border border-border-default bg-surface-raised p-4">
                  <p className="mb-2 text-xs uppercase tracking-wider text-text-muted">{t('preview')}</p>
                  {(() => {
                    const draft = body() as { mode: Mode; discountPercent?: number; itemSlugs?: string[]; categorySlugs?: string[]; allItems?: boolean; itemPricing?: Record<string, ItemPrice> };
                    const rule: Rule = { mode: draft.mode, discountPercent: draft.discountPercent ?? 0, itemSlugs: draft.itemSlugs ?? [], categorySlugs: draft.categorySlugs ?? [], allItems: draft.allItems ?? false, itemPricing: draft.itemPricing };
                    const lines = ruleLines(rule);
                    return (
                      <div className="space-y-1 text-sm text-text-secondary">
                        {lines.length ? lines.map((line) => <p key={line}>{line}</p>) : <p className="text-text-muted">{t('previewNone')}</p>}
                        <p className="text-text-muted">{validity({ amount: form.amount, unit: form.unit })}</p>
                      </div>
                    );
                  })()}
                </div>

                {error && <Notice tone="error">{error}</Notice>}
                <div className="flex gap-3">
                  <Button type="submit" disabled={busy}>
                    {t('save')}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setView('list')}>
                    {t('cancel')}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </Container>
      </main>
    );
  }

  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-4xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <SectionHeading as="h1">{t('title')}</SectionHeading>
            <Button onClick={() => open(null)}>{t('addPlan')}</Button>
          </div>
          <form
            className="mb-8 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (lookupText.trim()) router.push(`/admin/member-pricing?code=${encodeURIComponent(lookupText.trim())}`);
            }}
          >
            <input type="text" value={lookupText} onChange={(event) => setLookupText(event.target.value)} placeholder={t('lookupPlaceholder')} aria-label={t('lookupCode')} className={`${inputClass} font-mono`} />
            <Button type="submit" variant="secondary" className="shrink-0">
              {t('lookup')}
            </Button>
          </form>
          {error && (
            <div className="mb-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {plans === null && <p className="py-8 text-center text-text-muted">{t('loading')}</p>}
          {plans?.length === 0 && (
            <Card padding="lg">
              <p className="text-center text-text-muted">{t('noPlans')}</p>
            </Card>
          )}
          <div className="space-y-4">
            {plans?.map((plan) => {
              const active = plan.members.filter((member) => member.status === 'active');
              return (
                <Card key={plan.id} padding="lg">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-medium text-text-secondary">{local(plan.title)}</h2>
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${plan.active ? 'border-status-success text-status-success' : 'border-border-default text-text-muted'}`}>
                        {plan.active ? t('statusOn') : t('statusOff')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
                      <span>{summary(plan)}</span>
                      {plan.rule.mode === 'discount' && <span>{scopeOf(plan.rule)}</span>}
                      <span>{t('memberCount', { count: plan.memberCount })}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {plan.active && (
                        <Button size="sm" onClick={() => openSignUp(plan)}>
                          {t('signUp')}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          if (await act(`/api/member-pricing/plans/${encodeURIComponent(plan.id)}`, 'PATCH', { active: !plan.active })) await load();
                        }}
                      >
                        {plan.active ? t('switchOff') : t('switchOn')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => open(plan)}>
                        {t('edit')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(confirmDelete === plan.id ? null : plan.id)}>
                        {t('delete')}
                      </Button>
                    </div>
                    {confirmDelete === plan.id && (
                      <div className="border-t border-border-default pt-4">
                        <p className="mb-3 text-sm text-text-secondary">{t('confirmDelete')}</p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={async () => {
                              setConfirmDelete(null);
                              if (await act(`/api/member-pricing/plans/${encodeURIComponent(plan.id)}`, 'DELETE')) await load();
                            }}
                          >
                            {t('deleteConfirm')}
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(null)}>
                            {t('cancel')}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 border-t border-border-default pt-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs uppercase tracking-wider text-text-muted">{t('members')}</p>
                      {active.length > 0 &&
                        (resendAll?.planId === plan.id && resendAll.state === 'confirm' ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-text-secondary">{t('resendAllConfirm', { count: active.length })}</span>
                            <Button size="sm" onClick={() => sendAll(plan.id)}>
                              {t('resendAllSend')}
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => setResendAll(null)}>
                              {t('cancel')}
                            </Button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            {resendAll?.planId === plan.id && resendAll.state === 'done' && <span className="text-xs text-status-success">{t('resendAllDone', { sent: resendAll.sent ?? 0, failed: resendAll.failed ?? 0 })}</span>}
                            {resendAll?.planId === plan.id && resendAll.state === 'error' && <span className="text-xs text-status-error">{t('errors.default')}</span>}
                            <Button variant="ghost" size="sm" disabled={resendAll?.planId === plan.id && resendAll.state === 'sending'} onClick={() => setResendAll({ planId: plan.id, state: 'confirm' })}>
                              {t('resendAll')}
                            </Button>
                          </div>
                        ))}
                    </div>
                    {plan.members.length === 0 ? (
                      <p className="text-sm italic text-text-muted">{t('noMembers')}</p>
                    ) : (
                      <div className="space-y-1">
                        {plan.members.map((member) => (
                          <div key={member.code}>
                            <div className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                              <div className="min-w-0">
                                <p className="text-sm font-medium leading-tight text-text-secondary">{member.name}</p>
                                <p className="truncate text-sm text-text-muted">{member.email}</p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${member.status === 'active' ? 'border-status-success text-status-success' : member.status === 'expired' ? 'border-status-warning text-status-warning' : 'border-status-error text-status-error'}`}>
                                  {t(`member_${member.status}`)}
                                </span>
                                <button type="button" onClick={() => router.push(`/admin/member-pricing?code=${encodeURIComponent(member.code)}`)} className="font-mono text-xs text-text-muted hover:text-action-primary">
                                  {member.code}
                                </button>
                                <span className="text-xs text-text-muted">{day(member.expiresAt)}</span>
                                <Button variant="ghost" size="sm" onClick={() => setResend(resend?.code === member.code ? null : { code: member.code, email: member.email, state: 'idle' })}>
                                  {t('resend')}
                                </Button>
                                <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(confirmRemove === member.code ? null : member.code)}>
                                  {t('remove')}
                                </Button>
                              </div>
                            </div>
                            {confirmRemove === member.code && (
                              <div className="mb-2 rounded-md border border-border-default bg-surface-raised p-3">
                                <p className="mb-2 text-sm text-text-secondary">{t('confirmRemove', { name: member.name })}</p>
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    onClick={async () => {
                                      setConfirmRemove(null);
                                      if (await act(`/api/member-pricing/members/${encodeURIComponent(member.code)}`, 'DELETE')) await load();
                                    }}
                                  >
                                    {t('removeConfirm')}
                                  </Button>
                                  <Button variant="secondary" size="sm" onClick={() => setConfirmRemove(null)}>
                                    {t('cancel')}
                                  </Button>
                                </div>
                              </div>
                            )}
                            {resend?.code === member.code && (
                              <div className="mb-2 rounded-md border border-border-default bg-surface-raised p-3">
                                {resend.state === 'sent' ? (
                                  <p className="text-sm text-status-success">{t('resendSent', { email: resend.email })}</p>
                                ) : (
                                  <>
                                    <p className="mb-2 text-sm text-text-secondary">{t('resendTo')}</p>
                                    <div className="flex gap-2">
                                      <input type="email" value={resend.email} onChange={(event) => setResend({ ...resend, email: event.target.value })} className={`${inputClass} py-1.5 text-sm`} />
                                      <Button size="sm" disabled={resend.state === 'sending'} onClick={sendAgain}>
                                        {t('resendSend')}
                                      </Button>
                                    </div>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      </Container>

      {signUp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="sign-up-title">
          <div className="relative w-full max-w-md rounded-xl border border-border-default bg-surface-base p-8">
            <button type="button" onClick={() => setSignUp(null)} className="absolute right-4 top-4 text-xl leading-none text-text-muted hover:text-text-secondary" aria-label={t('close')}>
              ×
            </button>
            <h2 id="sign-up-title" className="mb-6 text-xl font-semibold text-text-secondary">
              {t('signUpTitle')}
            </h2>
            {signUp.state === 'approved' ? (
              <div className="space-y-3 text-center">
                <p className="text-4xl text-status-success" aria-hidden="true">✓</p>
                <p className="font-medium text-status-success">{t('approvedMessage', { name: signUp.name ?? '', email: signUp.email ?? '' })}</p>
                {signUp.emailSent === false && <Notice tone="warning">{t('approvedNoEmail')}</Notice>}
              </div>
            ) : signUp.state === 'expired' ? (
              <p className="text-center text-status-error">{t('signUpExpired')}</p>
            ) : signUp.state === 'pending_approval' ? (
              <div className="space-y-4">
                <div className="rounded-md border border-border-default bg-surface-raised p-4 text-center">
                  <p className="text-lg font-semibold text-text-secondary">{signUp.name}</p>
                  <p className="text-sm text-text-muted">{signUp.email}</p>
                </div>
                {error && <Notice tone="error">{error}</Notice>}
                <Button className="w-full" onClick={approve}>
                  {t('approve')}
                </Button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex justify-center">
                  <img src={signUp.qr} alt={t('qrAlt')} width={200} height={200} className="rounded-lg" />
                </div>
                <p className="text-center text-sm text-text-muted">{t('scanHint')}</p>
                <div className="flex items-center gap-2 rounded-md border border-border-default bg-surface-raised px-3 py-2">
                  <span className="flex-1 truncate font-mono text-xs text-text-secondary">{signUp.address}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(signUp.address).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                  >
                    {copied ? t('copied') : t('copy')}
                  </Button>
                </div>
                <p className="animate-pulse text-center text-sm text-text-muted">{t('waitingForDetails')}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

// One member, found by code: their prices, the dates, a price check per service, and revoking (admin only).
function MemberLookup({ code, items, categories, timeZone }: { code: string; items: Item[]; categories: Category[]; timeZone: string }) {
  const t = useTranslations('MembersAdmin');
  const m = useTranslations('Members');
  const locale = useLocale();
  const router = useRouter();
  const [member, setMember] = useState<Member | null | undefined>(undefined);
  const [role, setRole] = useState<'admin' | 'staff' | null>(null);
  const [error, setError] = useState('');
  const [slug, setSlug] = useState('');
  const [minutes, setMinutes] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    call(`/api/member-pricing/members/${encodeURIComponent(code)}`, 'GET')
      .then((result) => active && setMember(result.ok ? (result.value as unknown as Member) : null))
      .catch(() => active && setMember(null));
    call('/api/admin/session', 'GET')
      .then((result) => active && setRole((result.value.role as 'admin' | 'staff' | null) ?? null))
      .catch(() => active && setRole(null));
    return () => {
      active = false;
    };
  }, [code]);

  const day = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }).format(new Date(value));
  const itemName = (value: string) => items.find((item) => item.slug === value)?.name ?? value;
  const back = () => router.push('/admin/member-pricing');

  async function revoke() {
    if (!member) return;
    setError('');
    const result = await call(`/api/member-pricing/members/${encodeURIComponent(member.code)}/revoke`, 'POST');
    if (result.ok) setMember(result.value as unknown as Member);
    else setError(t.has(`errors.${String(result.value.error)}`) ? t(`errors.${String(result.value.error)}`) : t('errors.default'));
  }

  const rule = member?.rule ?? null;
  const priced = rule ? items.filter((item) => discountPercentFor(rule, item.slug, item.categorySlug) !== null || (rule.itemPricing && item.slug in rule.itemPricing)) : [];
  const chosen = items.find((item) => item.slug === slug) ?? null;
  const result = chosen && rule && minutes !== null ? resolveItemPrice(rule, chosen.slug, chosen.categorySlug, chosen.options, minutes) : null;
  const regular = chosen?.options.find((option) => option.minutes === minutes) ?? null;
  const lengths = chosen && rule ? (rule.mode !== 'discount' && rule.itemPricing?.[chosen.slug]?.type !== 'discount' ? [rule.itemPricing?.[chosen.slug]?.minutes ?? 0] : chosen.options.map((option) => option.minutes)) : [];

  return (
    <main>
      <Container className="py-16">
        <div className="mx-auto max-w-2xl">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <SectionHeading as="h1">{t('lookupTitle')}</SectionHeading>
            {role === 'admin' && (
              <Button variant="secondary" onClick={back}>
                {t('back')}
              </Button>
            )}
          </div>
          {member === undefined && <p className="py-8 text-center text-text-muted">{t('loading')}</p>}
          {member === null && (
            <Card padding="lg">
              <p className="text-center text-status-error">{t('notFoundCode', { code })}</p>
            </Card>
          )}
          {member && (
            <Card padding="lg">
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-text-secondary">{member.name}</h2>
                    <p className="text-sm text-text-muted">{member.email}</p>
                  </div>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${member.status === 'active' ? 'border-status-success text-status-success' : member.status === 'expired' ? 'border-status-warning text-status-warning' : 'border-status-error text-status-error'}`}>
                    {t(`member_${member.status}`)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border-default bg-surface-raised px-4 py-3">
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('code')}</p>
                    <p className="font-mono text-lg tracking-wider text-text-secondary">{member.code}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(member.code).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                  >
                    {copied ? t('copied') : t('copy')}
                  </Button>
                </div>
                <div className="grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('plan')}</p>
                    <p className="text-text-secondary">{member.planTitle ? member.planTitle[locale] ?? Object.values(member.planTitle)[0] : t('planRemoved')}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('prices')}</p>
                    {member.rule.mode === 'discount' ? (
                      <p className="text-text-secondary">
                        {m('off', { percent: member.rule.discountPercent })}:{' '}
                        {member.rule.allItems ? m('allItems') : [...member.rule.categorySlugs.map((value) => categories.find((category) => category.slug === value)?.name ?? value), ...member.rule.itemSlugs.map(itemName)].join(', ')}
                      </p>
                    ) : (
                      Object.entries(member.rule.itemPricing ?? {}).map(([value, entry]) => (
                        <p key={value} className="text-text-secondary">
                          {itemName(value)}: {entry.type === 'discount' ? m('off', { percent: entry.discountPercent ?? 0 }) : m('fixedLine', { minutes: entry.minutes, price: price(entry.price, locale) })}
                        </p>
                      ))
                    )}
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('issued')}</p>
                    <p className="text-text-secondary">{day(member.issuedAt)}</p>
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase tracking-wider text-text-muted">{t('expires')}</p>
                    <p className="text-text-secondary">{day(member.expiresAt)}</p>
                  </div>
                </div>

                {member.status === 'active' && priced.length > 0 && (
                  <div className="space-y-3 border-t border-border-default pt-4">
                    <p className="font-medium text-text-secondary">{t('priceCheck')}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <select
                        aria-label={t('chooseItem')}
                        value={slug}
                        onChange={(event) => {
                          setSlug(event.target.value);
                          setMinutes(null);
                        }}
                        className={inputClass}
                      >
                        <option value="">{t('chooseItem')}</option>
                        {priced.map((item) => (
                          <option key={item.slug} value={item.slug}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                      <select aria-label={t('chooseLength')} value={minutes ?? ''} onChange={(event) => setMinutes(event.target.value === '' ? null : Number(event.target.value))} className={inputClass} disabled={!chosen}>
                        <option value="">{t('chooseLength')}</option>
                        {lengths.map((value) => (
                          <option key={value} value={value}>
                            {m('minutes', { count: value })}
                          </option>
                        ))}
                      </select>
                    </div>
                    {chosen && minutes !== null && (
                      <div className="rounded-lg border border-action-primary bg-surface-raised p-4 text-center">
                        {result ? (
                          <>
                            {regular && regular.price !== result.price && <p className="text-sm text-text-muted line-through">{price(regular.price, locale)}</p>}
                            <p className="mt-1 text-3xl font-bold text-action-primary">{price(result.price, locale)}</p>
                          </>
                        ) : (
                          <p className="text-sm text-text-muted">{t('notSold')}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {error && <Notice tone="error">{error}</Notice>}
                {member.status === 'active' && role === 'admin' && (
                  <div className="border-t border-border-default pt-4">
                    <Button variant="secondary" onClick={revoke}>
                      {t('revoke')}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </Container>
    </main>
  );
}
