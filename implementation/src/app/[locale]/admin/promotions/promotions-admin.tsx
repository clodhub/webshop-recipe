'use client';

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, Container, Notice, SectionHeading, checkboxClass, inputClass, labelClass, radioClass } from '@/ui/primitives';

type LocalText = Record<string, string>;
type Status = 'active' | 'scheduled' | 'inactive';
type Promotion = {
  id: string;
  title: LocalText;
  conditions: LocalText;
  itemSlugs: string[];
  categorySlugs: string[];
  allItems: boolean;
  packSize: number;
  discountPercent: number;
  active: boolean;
  status: Status;
  activateAt: string;
  deactivateAt: string;
  image: { src: string; mimeType: string; bytes: number } | null;
  createdAt: string;
  itemCount: number;
};
type Limits = { maximumPackSize: number; maximumImageBytes: number; imageTypes: string[]; timeZone: string };
type Item = { slug: string; name: string; categoryName: string };
type Category = { slug: string; name: string };
type Scope = 'items' | 'categories' | 'all';
type Row = { label: string; minutes: number | null; full: string; pack: string };
type Preview = { itemCount: number; first: { name: string; rows: Row[] } | null } | null;
type Picture = { data: string; mimeType: string; bytes: number; src: string };
type Form = {
  title: LocalText;
  conditions: LocalText;
  scope: Scope;
  itemSlugs: string[];
  categorySlugs: string[];
  packSize: number;
  discountPercent: number;
  activateAt: string;
  deactivateAt: string;
  image: Picture | null;
  imageChanged: boolean;
};

const blank = (): Form => ({
  title: {}, conditions: {}, scope: 'items', itemSlugs: [], categorySlugs: [], packSize: 5, discountPercent: 10, activateAt: '', deactivateAt: '',
  image: null, imageChanged: false,
});

function formOf(promotion: Promotion): Form {
  return {
    title: { ...promotion.title },
    conditions: { ...promotion.conditions },
    scope: promotion.allItems ? 'all' : promotion.categorySlugs.length > 0 && promotion.itemSlugs.length === 0 ? 'categories' : 'items',
    itemSlugs: [...promotion.itemSlugs],
    categorySlugs: [...promotion.categorySlugs],
    packSize: promotion.packSize,
    discountPercent: promotion.discountPercent,
    activateAt: promotion.activateAt,
    deactivateAt: promotion.deactivateAt,
    image: promotion.image ? { data: '', mimeType: promotion.image.mimeType, bytes: promotion.image.bytes, src: promotion.image.src } : null,
    imageChanged: false,
  };
}

function coverage(form: Form) {
  return {
    itemSlugs: form.scope === 'items' ? form.itemSlugs : [],
    categorySlugs: form.scope === 'categories' ? form.categorySlugs : [],
    allItems: form.scope === 'all',
  };
}

const kilobytes = (bytes: number) => Math.round((bytes / 1024) * 10) / 10;

// The owner's promotions: create, edit, schedule, switch on and off, delete.
export function PromotionsAdmin({ languages, items, categories, limits }: { languages: string[]; items: Item[]; categories: Category[]; limits: Limits }) {
  const t = useTranslations('PromotionsAdmin');
  const names = useTranslations('LanguageSwitcher');
  const locale = useLocale();
  const [promotions, setPromotions] = useState<Promotion[] | null>(null);
  const [view, setView] = useState<'list' | 'form'>('list');
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>(null);

  const message = useCallback(
    (code: string) => {
      const values = { size: kilobytes(limits.maximumImageBytes), types: limits.imageTypes.join(', ') };
      return t.has(`errors.${code}`) ? t(`errors.${code}`, values) : t('errors.default');
    },
    [t, limits],
  );

  const load = useCallback(async () => {
    const response = await fetch('/api/promotions?all=true', { cache: 'no-store' });
    const body = (await response.json().catch(() => ({}))) as { promotions?: Promotion[]; error?: string };
    if (!response.ok) {
      setError(message(body.error ?? 'default'));
      setPromotions([]);
      return;
    }
    setPromotions(body.promotions ?? []);
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  const { itemSlugs, categorySlugs, allItems } = coverage(form);
  const coverageKey = JSON.stringify([itemSlugs, categorySlugs, allItems, form.packSize, form.discountPercent]);
  useEffect(() => {
    if (view !== 'form') return;
    let active = true;
    const timer = setTimeout(() => {
      fetch(`/api/promotions/preview?language=${encodeURIComponent(locale)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemSlugs, categorySlugs, allItems, packSize: form.packSize, discountPercent: form.discountPercent }),
      })
        .then((response) => (response.ok ? response.json() : { preview: null }))
        .then((value: { preview: Preview }) => active && setPreview(value.preview))
        .catch(() => active && setPreview(null));
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // coverageKey holds every form value the preview depends on.
  }, [view, coverageKey, locale]);

  function open(promotion: Promotion | null) {
    setEditing(promotion);
    setForm(promotion ? formOf(promotion) : blank());
    setError('');
    setPreview(null);
    setView('form');
  }

  const update = (change: Partial<Form>) => setForm((current) => ({ ...current, ...change }));
  const toggle = (list: string[], slug: string) => (list.includes(slug) ? list.filter((entry) => entry !== slug) : [...list, slug]);

  function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!limits.imageTypes.some((type) => file.type === `image/${type}`)) return setError(message('IMAGE_TYPE'));
    if (file.size > limits.maximumImageBytes) return setError(message('IMAGE_TOO_LARGE'));
    const reader = new FileReader();
    reader.onload = () => {
      const match = /^data:([^;]+);base64,(.*)$/.exec(typeof reader.result === 'string' ? reader.result : '');
      if (!match) return setError(message('IMAGE_TYPE'));
      setError('');
      update({ image: { data: match[2], mimeType: match[1], bytes: file.size, src: reader.result as string }, imageChanged: true });
    };
    reader.readAsDataURL(file);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const body = {
      title: form.title,
      conditions: form.conditions,
      ...coverage(form),
      packSize: form.packSize,
      discountPercent: form.discountPercent,
      activateAt: form.activateAt,
      deactivateAt: form.deactivateAt,
      ...(form.imageChanged || !editing ? { image: form.image ? { data: form.image.data, mimeType: form.image.mimeType } : null } : {}),
    };
    const response = await fetch(editing ? `/api/promotions/${encodeURIComponent(editing.id)}` : '/api/promotions', {
      method: editing ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!response.ok) {
      const reply = (await response.json().catch(() => ({}))) as { error?: string };
      return setError(message(reply.error ?? 'default'));
    }
    setView('list');
    await load();
  }

  async function act(promotion: Promotion, method: 'PATCH' | 'DELETE') {
    setError('');
    const response = await fetch(`/api/promotions/${encodeURIComponent(promotion.id)}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'PATCH' ? JSON.stringify({ active: !promotion.active }) : undefined,
    });
    if (!response.ok) {
      const reply = (await response.json().catch(() => ({}))) as { error?: string };
      setError(message(reply.error ?? 'default'));
    }
    setConfirmDelete(null);
    await load();
  }

  const titleOf = (text: LocalText) => text[locale] ?? Object.values(text)[0] ?? '';
  const when = (value: string) =>
    value ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(`${value}:00Z`)) : '';
  const scopeLabel = (promotion: Promotion) =>
    promotion.allItems
      ? t('scopeAll')
      : [
          ...promotion.categorySlugs.map((slug) => categories.find((category) => category.slug === slug)?.name ?? slug),
          ...(promotion.itemSlugs.length ? [t('scopeItems', { count: promotion.itemSlugs.length })] : []),
        ].join(', ');

  if (view === 'form') {
    return (
      <main>
        <Container className="py-16">
          <div className="mx-auto max-w-3xl">
            <SectionHeading as="h1">{editing ? t('edit') : t('create')}</SectionHeading>
            <Card padding="lg" className="mt-8">
              <form onSubmit={save} className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  {languages.map((language) => (
                    <label key={`title-${language}`} className="block">
                      <span className={labelClass}>{t('titleIn', { language: names(language) })}</span>
                      <input
                        type="text"
                        value={form.title[language] ?? ''}
                        onChange={(event) => update({ title: { ...form.title, [language]: event.target.value } })}
                        className={inputClass}
                        required={language === languages[0]}
                      />
                    </label>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {languages.map((language) => (
                    <label key={`conditions-${language}`} className="block">
                      <span className={labelClass}>{t('conditionsIn', { language: names(language) })}</span>
                      <textarea
                        value={form.conditions[language] ?? ''}
                        onChange={(event) => update({ conditions: { ...form.conditions, [language]: event.target.value } })}
                        className={`${inputClass} resize-y`}
                        rows={3}
                      />
                    </label>
                  ))}
                </div>

                <fieldset>
                  <legend className={labelClass}>{t('scope')}</legend>
                  <div className="mb-3 flex flex-wrap gap-6">
                    {(['items', 'categories', 'all'] as const).map((scope) => (
                      <label key={scope} className="flex cursor-pointer items-center gap-2 text-sm text-text-secondary">
                        <input type="radio" name="scope" checked={form.scope === scope} onChange={() => update({ scope })} className={radioClass} />
                        {t(`scope_${scope}`)}
                      </label>
                    ))}
                  </div>
                  {form.scope === 'items' && (
                    <div className="max-h-56 overflow-y-auto rounded-md border border-border-default bg-surface-raised p-3">
                      {items.map((item) => (
                        <label key={item.slug} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                          <input type="checkbox" checked={form.itemSlugs.includes(item.slug)} onChange={() => update({ itemSlugs: toggle(form.itemSlugs, item.slug) })} className={checkboxClass} />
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
                          <input
                            type="checkbox"
                            checked={form.categorySlugs.includes(category.slug)}
                            onChange={() => update({ categorySlugs: toggle(form.categorySlugs, category.slug) })}
                            className={checkboxClass}
                          />
                          <span className="text-text-secondary">{category.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className={labelClass}>{t('packSize', { maximum: limits.maximumPackSize })}</span>
                    <input type="number" min={1} max={limits.maximumPackSize} value={form.packSize} onChange={(event) => update({ packSize: Number(event.target.value) })} className={inputClass} required />
                  </label>
                  <label className="block">
                    <span className={labelClass}>{t('discountPercent')}</span>
                    <input type="number" min={1} max={99} value={form.discountPercent} onChange={(event) => update({ discountPercent: Number(event.target.value) })} className={inputClass} required />
                  </label>
                </div>

                <div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block">
                      <span className={labelClass}>{t('startAt')}</span>
                      <input type="datetime-local" value={form.activateAt} onChange={(event) => update({ activateAt: event.target.value })} className={inputClass} />
                    </label>
                    <label className="block">
                      <span className={labelClass}>{t('endAt')}</span>
                      <input type="datetime-local" value={form.deactivateAt} onChange={(event) => update({ deactivateAt: event.target.value })} className={inputClass} />
                    </label>
                  </div>
                  <p className="mt-2 text-xs text-text-muted">{t('scheduleNote', { zone: limits.timeZone })}</p>
                </div>

                <div className="space-y-3">
                  <span className={labelClass}>{t('image')}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex cursor-pointer items-center rounded-md border border-action-primary px-3 py-1.5 text-sm text-action-primary hover:bg-action-primary hover:text-action-on-primary has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action-primary">
                      {t('chooseImage')}
                      <input type="file" accept={limits.imageTypes.map((type) => `image/${type}`).join(',')} onChange={chooseImage} className="sr-only" />
                    </label>
                    {form.image ? (
                      <>
                        <span className="text-sm text-text-muted">{t('imageSize', { size: kilobytes(form.image.bytes) })}</span>
                        <Button type="button" variant="ghost" size="sm" onClick={() => update({ image: null, imageChanged: true })}>
                          {t('removeImage')}
                        </Button>
                      </>
                    ) : (
                      <span className="text-sm text-text-muted">{t('noImage')}</span>
                    )}
                  </div>
                  <p className="text-xs text-text-muted">{t('imageLimits', { types: limits.imageTypes.join(', '), size: kilobytes(limits.maximumImageBytes) })}</p>
                  {form.image && <img src={form.image.src} alt="" className="w-full max-w-sm rounded-md border border-border-default object-cover" />}
                </div>

                <div className="rounded-md border border-border-default bg-surface-raised p-4">
                  <p className="mb-2 text-xs uppercase tracking-wider text-text-muted">{t('preview')}</p>
                  {preview?.first ? (
                    <div className="space-y-1 text-sm">
                      <p className="text-text-muted">{t('previewCount', { count: preview.itemCount })}</p>
                      {preview.first.rows.map((row) => (
                        <p key={row.label} className="text-text-secondary">
                          {t('previewLine', { item: preview.first?.name ?? '', label: row.label, pack: row.pack, full: row.full, count: form.packSize })}
                        </p>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-text-muted">{t('previewNone')}</p>
                  )}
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
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <SectionHeading as="h1">{t('title')}</SectionHeading>
            <Button onClick={() => open(null)}>{t('create')}</Button>
          </div>
          {error && (
            <div className="mb-4">
              <Notice tone="error">{error}</Notice>
            </div>
          )}
          {promotions === null && <p className="py-8 text-center text-text-muted">{t('loading')}</p>}
          {promotions?.length === 0 && (
            <Card padding="lg">
              <p className="text-center text-text-muted">{t('none')}</p>
            </Card>
          )}
          <div className="space-y-4">
            {promotions?.map((promotion) => (
              <Card key={promotion.id} padding="lg">
                <div className="flex flex-col gap-4 sm:flex-row">
                  {promotion.image && <img src={promotion.image.src} alt="" className="h-24 w-40 shrink-0 rounded-md object-cover" />}
                  <div className="min-w-0 flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="font-medium text-text-secondary">{titleOf(promotion.title)}</h2>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                          promotion.status === 'active' ? 'border-status-success text-status-success' : promotion.status === 'scheduled' ? 'border-status-info text-status-info' : 'border-border-default text-text-muted'
                        }`}
                      >
                        {t(`status_${promotion.status}`)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted">
                      <span>{t('packSummary', { count: promotion.packSize, percent: promotion.discountPercent })}</span>
                      <span>{scopeLabel(promotion)}</span>
                      {promotion.activateAt && <span>{t('starts', { date: when(promotion.activateAt) })}</span>}
                      {promotion.deactivateAt && <span>{t('ends', { date: when(promotion.deactivateAt) })}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="secondary" size="sm" onClick={() => act(promotion, 'PATCH')}>
                        {promotion.active ? t('switchOff') : t('switchOn')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => open(promotion)}>
                        {t('editAction')}
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(confirmDelete === promotion.id ? null : promotion.id)}>
                        {t('delete')}
                      </Button>
                    </div>
                    {confirmDelete === promotion.id && (
                      <div className="border-t border-border-default pt-4">
                        <p className="mb-3 text-sm text-text-secondary">{t('confirmDelete')}</p>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => act(promotion, 'DELETE')}>
                            {t('deleteConfirm')}
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(null)}>
                            {t('cancel')}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </Container>
    </main>
  );
}
