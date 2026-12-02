// The shop's files (the files slot): pictures and documents staff upload, served at /files/<name>. filesystem-objects keeps them
// in data/files/ on the owner's machine; s3-objects in an S3-compatible bucket on Netlify or Vercel, which only a live shop sends
// requests to: a simulated shop keeps them in the server's memory. One store per server process.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ObjectStorageError, createObjectStorage, type ObjectExport, type ObjectHead, type ObjectStorage } from '../../components/files/server/index.ts';
import { settings } from '../config.ts';

export const filesOffered = true;

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const UPLOADS_AN_HOUR = 30;
export const PAGE_SIZE = 20;
// The variables of an S3-compatible bucket, under the shop's own names: Netlify keeps the AWS_ names for its own functions, and
// Netlify and Vercel both put values of their own in them, so the shop never reads them.
export const STORAGE_VARIABLES = ['S3_BUCKET', 'S3_ENDPOINT', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;

const PREFIX = 'files/';
// <slug>-<six random characters>.<extension>
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}\.(?:png|jpg|webp|pdf)$/;
const RANDOM = 'abcdefghijklmnopqrstuvwxyz0123456789';
const KIND: Record<string, Kind> = {
  png: { contentType: 'image/png', extension: 'png' }, jpg: { contentType: 'image/jpeg', extension: 'jpg' },
  webp: { contentType: 'image/webp', extension: 'webp' }, pdf: { contentType: 'application/pdf', extension: 'pdf' },
};

type Kind = { contentType: string; extension: 'png' | 'jpg' | 'webp' | 'pdf' };
export type ShopFile = { name: string; path: string; contentType: string; size: number; digest: string; originalName: string; uploadedAt: string };
export type FileListing = { files: ShopFile[]; page: number; pages: number; total: number };
export type UploadResult = { ok: true; file: ShopFile } | { ok: false; code: 'TOO_LARGE' | 'UNSUPPORTED_TYPE' | 'NOT_CONFIGURED' };
export type FileBody = { contentType: string; size: number; digest: string; body: Uint8Array };
export type ImportResult = { ok: true; objects: number; bytes: number } | { ok: false; code: 'NOT_CONFIGURED' } | { ok: false; code: 'REFUSED'; refused: Array<{ line: number; reason: string }> };
export type { ObjectExport };

// The kind of a file told by its first bytes; null for anything else, SVG and HTML among them.
export function kindOf(bytes: Uint8Array): Kind | null {
  const starts = (...values: number[]) => values.every((value, at) => bytes[at] === value);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return KIND.png;
  if (starts(0xff, 0xd8, 0xff)) return KIND.jpg;
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes.length >= 12 && [0x57, 0x45, 0x42, 0x50].every((value, at) => bytes[8 + at] === value)) return KIND.webp;
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return KIND.pdf;
  return null;
}

type Opened = { store: ObjectStorage; problem: null } | { store: null; problem: string };
const KEY = Symbol.for('shop.files');
const HEADS = Symbol.for('shop.files.heads');
// The stores take different options and refuse any they do not know (INVALID_INPUT).
const create = createObjectStorage as unknown as (options: Record<string, unknown>) => ObjectStorage;

function serviceEnvironment(env: Record<string, string | undefined> = process.env): Record<string, string | undefined> {
  return { S3_BUCKET: env.S3_BUCKET, S3_ENDPOINT: env.S3_ENDPOINT, AWS_REGION: env.S3_REGION, AWS_ACCESS_KEY_ID: env.S3_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.S3_SECRET_ACCESS_KEY };
}

function open(): Opened {
  try {
    // A store that keeps its objects in a folder takes the shop's own, beside the records file.
    return { store: create({ directory: join(process.cwd(), 'data', 'files') }), problem: null };
  } catch (error) {
    if (!(error instanceof ObjectStorageError && error.code === 'INVALID_INPUT')) throw error;
  }
  try {
    return { store: create({ simulate: !settings.live, env: serviceEnvironment() }), problem: null };
  } catch (error) {
    if (!(error instanceof ObjectStorageError && ['NOT_CONFIGURED', 'INVALID_INPUT'].includes(error.code))) throw error;
    return { store: null, problem: `${error.code}: ${error.message}` };
  }
}

function opened(): Opened {
  const host = globalThis as unknown as Record<symbol, Opened | undefined>;
  return (host[KEY] ??= open());
}

// Why the shop cannot keep files (a live shop's bucket variables missing or wrong); null when it can.
export function storageProblem(): string | null {
  return opened().problem;
}

// The heads of the files listed before, so a page of the list reads only the files it has not seen.
function heads(): Map<string, ObjectHead> {
  const host = globalThis as unknown as Record<symbol, Map<string, ObjectHead> | undefined>;
  return (host[HEADS] ??= new Map());
}

function view(head: ObjectHead): ShopFile {
  const name = head.key.slice(PREFIX.length);
  return { name, path: `/files/${name}`, contentType: head.contentType, size: head.size, digest: head.digest, originalName: head.metadata.name ?? name, uploadedAt: head.metadata.uploadedat ?? '' };
}

const isName = (name: unknown): name is string => typeof name === 'string' && NAME.test(name);

function slugOf(fileName: string): string {
  const slug = fileName.replace(/\.[^.]*$/, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48).replace(/-+$/, '');
  return slug || 'file';
}

function randomPart(): string {
  let out = '';
  while (out.length < 6) {
    for (const value of crypto.getRandomValues(new Uint8Array(8))) {
      // 252 is the largest multiple of 36 below 256: the letters and digits stay equally likely.
      if (value < 252 && out.length < 6) out += RANDOM[value % 36];
    }
  }
  return out;
}

// The name a person gave the file, kept as text: no control characters, and short enough for the store's 512 bytes of metadata.
function metadataFor(fileName: string, at: Date): Record<string, string> {
  const uploadedat = at.toISOString();
  let name = [...fileName.replace(/[\u0000-\u001f\u007f-\u009f]|\p{Surrogate}/gu, '').trim()].slice(0, 200).join('') || 'file';
  while (Buffer.byteLength(JSON.stringify({ name, uploadedat })) > 512) name = [...name].slice(0, -1).join('');
  return { name, uploadedat };
}

async function keys(store: ObjectStorage): Promise<string[]> {
  const found: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await store.list({ prefix: PREFIX, limit: 1000, ...(cursor ? { cursor } : {}) });
    found.push(...page.keys.filter((key) => isName(key.slice(PREFIX.length))));
    cursor = page.cursor ?? undefined;
  } while (cursor);
  return found;
}

// The shop's files, newest first, a page at a time; null when the shop cannot keep files.
export async function listFiles(page: number): Promise<FileListing | null> {
  const { store } = opened();
  if (!store) return null;
  const listed = await keys(store);
  const present = new Set(listed);
  const known = heads();
  for (const key of [...known.keys()]) if (!present.has(key)) known.delete(key);
  const unread = listed.filter((key) => !known.has(key));
  for (let at = 0; at < unread.length; at += 8) {
    await Promise.all(unread.slice(at, at + 8).map(async (key) => {
      const head = await store.head(key);
      if (head) known.set(key, head);
    }));
  }
  const files = listed.flatMap((key) => (known.has(key) ? [view(known.get(key) as ObjectHead)] : []))
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(files.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { files: files.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE), page: current, pages, total: files.length };
}

// Keeps an uploaded file under files/<slug of its name>-<six random characters>.<extension>, with the name it had and when it came.
export async function storeFile(bytes: Uint8Array, fileName: string, at: Date = new Date()): Promise<UploadResult> {
  const { store } = opened();
  if (!store) return { ok: false, code: 'NOT_CONFIGURED' };
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, code: 'TOO_LARGE' };
  const kind = kindOf(bytes);
  if (!kind) return { ok: false, code: 'UNSUPPORTED_TYPE' };
  const slug = slugOf(fileName);
  for (let attempt = 0; attempt < 8; attempt++) {
    const key = `${PREFIX}${slug}-${randomPart()}.${kind.extension}`;
    if (await store.head(key)) continue;
    const head = await store.put(key, bytes, { contentType: kind.contentType, metadata: metadataFor(fileName, at) });
    heads().set(key, head);
    return { ok: true, file: view(head) };
  }
  throw new Error('No free file name after eight tries');
}

// A file's bytes and how to serve them; null for a name the shop never gives, a file that is not there, or no store.
export async function readFile(name: string): Promise<FileBody | null> {
  const { store } = opened();
  if (!store || !isName(name)) return null;
  const found = await store.get(PREFIX + name);
  return found ? { contentType: found.contentType, size: found.size, digest: found.digest, body: found.body } : null;
}

export async function removeFile(name: string): Promise<'removed' | 'missing' | 'NOT_CONFIGURED'> {
  const { store } = opened();
  if (!store) return 'NOT_CONFIGURED';
  if (!isName(name) || !(await store.head(PREFIX + name))) return 'missing';
  await store.delete(PREFIX + name);
  heads().delete(PREFIX + name);
  return 'removed';
}

// Every object of the store as the class exports it (format 1, the bytes in base64), one at a time; null without a store.
export function exportFiles(): AsyncGenerator<ObjectExport> | null {
  const { store } = opened();
  return store ? store.exportObjects() : null;
}

// Why a record of an export is not one of the shop's files: a name the shop gives, bytes it accepts, and the size and digest of
// those bytes; null when it is.
function refusalOf(record: unknown): string | null {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return 'not an exported object';
  const { key, body, contentType, size, digest } = record as Partial<ObjectExport>;
  if (typeof key !== 'string' || !key.startsWith(PREFIX) || !isName(key.slice(PREFIX.length))) return 'not a name the shop gives its files';
  if (typeof body !== 'string') return 'no bytes';
  const bytes = Buffer.from(body, 'base64');
  if (bytes.byteLength > MAX_FILE_BYTES) return 'larger than 5 MB';
  const kind = kindOf(bytes);
  if (!kind || kind.contentType !== contentType || !key.endsWith(`.${kind.extension}`)) return 'not a PNG, JPEG, WebP or PDF file of its type';
  if (size !== bytes.byteLength || digest !== createHash('sha256').update(bytes).digest('hex')) return 'its size or digest does not match its bytes';
  return null;
}

// Imports exported records (the class's import, which checks each one again), once every record is one of the shop's files:
// nothing is imported when one is not.
export async function importFiles(records: unknown[]): Promise<ImportResult> {
  const { store } = opened();
  if (!store) return { ok: false, code: 'NOT_CONFIGURED' };
  const refused = records.flatMap((record, index) => {
    const reason = refusalOf(record);
    return reason ? [{ line: index + 1, reason }] : [];
  });
  if (refused.length) return { ok: false, code: 'REFUSED', refused };
  const counts = await store.importObjects(records as ObjectExport[]);
  for (const record of records as ObjectExport[]) heads().delete(record.key);
  return { ok: true, ...counts };
}
