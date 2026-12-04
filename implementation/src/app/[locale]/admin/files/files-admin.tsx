'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Button, Card, Notice, labelClass } from '@/ui/primitives';

type ShopFile = { name: string; path: string; contentType: string; size: number; originalName: string; uploadedAt: string };
type Listing = { files: ShopFile[]; page: number; pages: number; total: number };

const ERRORS = ['MISSING_FILE', 'TOO_LARGE', 'UNSUPPORTED_TYPE', 'TOO_MANY_UPLOADS', 'NOT_CONFIGURED', 'NOT_FOUND', 'UNAUTHORIZED'];
// The errors that are the chosen file's: the file field is marked invalid while one is shown.
const FILE_ERRORS = ['MISSING_FILE', 'TOO_LARGE', 'UNSUPPORTED_TYPE'];
const ACCEPTED = 'image/png,image/jpeg,image/webp,application/pdf';

// The limit of an upload is the host's: 4 MB on Netlify and Vercel, which refuse larger requests, 5 MB on the owner's machine.
export function FilesAdmin({ maximumBytes, hosted, timeZone }: { maximumBytes: number; hosted: boolean; timeZone: string }) {
  const t = useTranslations('Files');
  const locale = useLocale();
  const chooser = useRef<HTMLInputElement>(null);
  const [listing, setListing] = useState<Listing | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileRefused, setFileRefused] = useState(false);
  const [done, setDone] = useState('');
  const megabytes = Math.round(maximumBytes / (1024 * 1024));

  const fail = useCallback((code: unknown, retryAfter?: unknown) => {
    const known = typeof code === 'string' && ERRORS.includes(code);
    setFileRefused(typeof code === 'string' && FILE_ERRORS.includes(code));
    setError(known ? t(`errors.${code}`, { minutes: Math.max(1, Math.ceil(Number(retryAfter ?? 60) / 60)), megabytes }) : t('errors.FAILED'));
  }, [t, megabytes]);

  const load = useCallback(async (wanted: number) => {
    const response = await fetch(`/api/files?page=${wanted}`, { cache: 'no-store' }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as Listing & { error?: string };
    if (!response?.ok) return fail(body?.error);
    setListing(body);
    setPage(body.page);
  }, [fail]);

  useEffect(() => {
    void load(1);
  }, [load]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setFileRefused(false);
    setDone('');
    const file = chooser.current?.files?.[0];
    if (!file) return fail('MISSING_FILE');
    if (file.size > maximumBytes) return fail('TOO_LARGE');
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    const response = await fetch('/api/files', { method: 'POST', body: form }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as { file?: ShopFile; error?: string; retryAfter?: number };
    setBusy(false);
    if (!response?.ok || !body.file) return fail(body?.error, body?.retryAfter);
    if (chooser.current) chooser.current.value = '';
    setDone(t('uploaded', { name: body.file.originalName }));
    await load(1);
  }

  async function remove(file: ShopFile) {
    if (!window.confirm(t('deleteConfirm', { name: file.originalName }))) return;
    setError('');
    setFileRefused(false);
    setDone('');
    setBusy(true);
    const response = await fetch(`/api/files/${encodeURIComponent(file.name)}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return fail(((await response?.json().catch(() => ({}))) as { error?: string })?.error);
    setDone(t('deleted', { name: file.originalName }));
    await load(page);
  }

  const size = (bytes: number) =>
    bytes >= 1024 * 1024
      ? new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(bytes / (1024 * 1024))
      : new Intl.NumberFormat(locale, { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0 }).format(Math.max(1, Math.round(bytes / 1024)));
  const when = (iso: string) => (iso ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(iso)) : '');

  return (
    <div className="space-y-8">
      <Card>
        <form onSubmit={upload} className="space-y-4">
          <label className="block">
            <span className={labelClass}>{t('choose')}</span>
            <input ref={chooser} type="file" name="file" accept={ACCEPTED} onChange={() => setFileRefused(false)}
              aria-invalid={fileRefused || undefined} aria-describedby={fileRefused && error ? 'files-error' : undefined}
              className="block w-full text-sm text-text-muted file:mr-4 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-text-muted file:bg-surface-raised file:px-4 file:py-2 file:text-sm file:font-medium file:text-text-secondary aria-[invalid=true]:file:border-status-error" />
          </label>
          <p className="text-xs text-text-muted">{t(hosted ? 'acceptedHosted' : 'accepted', { megabytes })}</p>
          <Button type="submit" disabled={busy}>{busy ? t('working') : t('upload')}</Button>
        </form>
      </Card>
      {error && <Notice tone="error" id="files-error">{error}</Notice>}
      {done && <Notice tone="success">{done}</Notice>}
      {listing && listing.files.length === 0 && <p className="text-text-muted">{t('empty')}</p>}
      {listing && listing.files.length > 0 && (
        <ul className="space-y-3">
          {listing.files.map((file) => (
            <li key={file.name}>
              <Card padding="sm" className="flex flex-wrap items-center gap-4">
                {file.contentType.startsWith('image/') ? (
                  <img src={file.path} alt="" loading="lazy" className="h-16 w-16 rounded-md bg-surface-raised object-cover" />
                ) : (
                  <span className="flex h-16 w-16 items-center justify-center rounded-md bg-surface-raised text-xs font-medium text-text-muted">PDF</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-text-secondary">{file.originalName}</p>
                  <p className="text-xs text-text-muted">{t('details', { size: size(file.size), when: when(file.uploadedAt) })}</p>
                  <p className="mt-1 text-sm">
                    <span className="text-text-muted">{t('address')} </span>
                    <a href={file.path} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-action-primary underline">{file.path}</a>
                  </p>
                </div>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void remove(file)}>{t('delete')}</Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {listing && listing.pages > 1 && (
        <nav className="flex items-center justify-between gap-4" aria-label={t('pages')}>
          <Button type="button" variant="secondary" size="sm" disabled={busy || page <= 1} onClick={() => void load(page - 1)}>{t('previous')}</Button>
          <span className="text-sm text-text-muted">{t('pageOf', { page, pages: listing.pages })}</span>
          <Button type="button" variant="secondary" size="sm" disabled={busy || page >= listing.pages} onClick={() => void load(page + 1)}>{t('next')}</Button>
        </nav>
      )}
    </div>
  );
}
