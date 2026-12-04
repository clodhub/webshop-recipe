// The shop's files end to end, against a running copy of the shop:
//   SHOP_URL=http://localhost:3104 ADMIN_PIN=... STAFF_PIN=... node --test tests/files.e2e.test.ts
// Staff upload a PNG, a JPEG, a WebP picture and a PDF, told by their first bytes, and /files/<name> serves each with its stored
// type, nosniff, a sandbox policy, a day's caching and its digest as ETag. Every refusal: no session, a staff cookie from another
// site, the staff's session where the admin's is needed, a file over the shop's limit (5 MB on the owner's machine, 4 MB on
// Netlify or Vercel, as the shop says it runs, GET /api/files/import) or a body without its length, SVG, HTML and any other
// type, no file, the 31st upload of a session in an hour, names the shop never gives, import records that are not the shop's
// files, and on Netlify or Vercel an import too large for their requests, which npm run files:import refuses before importing
// anything. The round trip runs the shop's own scripts (npm run files:export and files:import): export, delete, import, and the
// same bytes and metadata come back. With the shop on this machine, files:import --direct imports into its store (data/files/ on
// the owner's machine), and refuses a simulated shop on Netlify or Vercel, whose files are in its server's memory. FILES_EXPORT names a file for a round trip between two stores: without the file the test
// uploads its files and exports the shop's files into it; with it, it imports the file into the shop it runs against and checks
// every record's bytes and metadata there (the substitution of the files slot runs the two between the stores). A shop without
// the files slot answers 404 and the file is skipped; without the PINs the tests that sign in are.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { clientsOf } from './e2e-shop.ts';

const SHOP = (process.env.SHOP_URL ?? '').replace(/\/+$/, '');
const clients = clientsOf('files');
const ADMIN_PIN = process.env.ADMIN_PIN ?? '';
const STAFF_PIN = process.env.STAFF_PIN ?? '';
const FILES_EXPORT = process.env.FILES_EXPORT ?? '';
const APP = fileURLToPath(new URL('..', import.meta.url));
const RUN = randomBytes(3).toString('hex');
const MB = 1024 * 1024;
// An upload: 5 MB on the owner's machine; on Netlify and Vercel 4 MB, so the request stays below their limit of about 4.5 MB.
const OWN_MACHINE_UPLOAD = 5 * MB;
const HOSTED_UPLOAD = 4 * MB;
const HOST_REQUEST_LIMIT = 4_500_000;
// A file whose export record is larger than a hosted shop's import request.
const LARGE_IMPORT = 3_300_000;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}\.(png|jpg|webp|pdf)$/;

type Json = Record<string, any>;
type Answer = { status: number; json: Json; text: string; headers: Headers; bytes: Uint8Array };
type Record_ = { format: 1; key: string; size: number; digest: string; contentType: string; metadata: Record<string, string>; body: string };

const offered = SHOP ? (await fetch(`${SHOP}/api/files`)).status !== 404 : false;
const reachable = !SHOP ? 'SHOP_URL is not set' : !offered ? 'the shop keeps no files' : false;
const ready = reachable || (!ADMIN_PIN || !STAFF_PIN ? 'ADMIN_PIN and STAFF_PIN are not set' : false);

// Small real files of each kind, and what the shop must refuse.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', 'base64');
const WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
const KINDS = [
  { file: `round trip ${RUN}.png`, bytes: PNG, type: 'image/png' }, { file: `round trip ${RUN}.jpg`, bytes: JPEG, type: 'image/jpeg' },
  { file: `round trip ${RUN}.webp`, bytes: WEBP, type: 'image/webp' }, { file: `round trip ${RUN}.pdf`, bytes: PDF, type: 'application/pdf' },
];
const REFUSED_TYPES = [
  { file: 'drawing.svg', type: 'image/svg+xml', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') },
  { file: 'page.html', type: 'text/html', bytes: Buffer.from('<!doctype html><html><body><script>alert(1)</script></body></html>') },
  { file: 'drawing.png', type: 'image/png', bytes: Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>') },
  { file: 'animation.gif', type: 'image/gif', bytes: Buffer.from('R0lGODlhAQABAAAAACw=', 'base64') },
  { file: 'notes.txt', type: 'text/plain', bytes: Buffer.from('Just some text.') },
];

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

async function call(path: string, init: { method?: string; body?: BodyInit; bearer?: string; cookie?: string; headers?: Record<string, string> } = {}): Promise<Answer> {
  const headers: Record<string, string> = { ...clients.headers(clients.next()), ...init.headers };
  if (init.bearer) headers.authorization = `Bearer ${init.bearer}`;
  if (init.cookie) headers.cookie = init.cookie;
  const response = await fetch(`${SHOP}${path}`, { method: init.method ?? 'GET', headers, body: init.body, redirect: 'manual' });
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = Buffer.from(bytes).toString('utf8');
  let json: Json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status, json, text, headers: response.headers, bytes };
}

const used = new Set<string>();

// A session of the role from the shop API's sign-in, never one handed out before: a token names the second it was made.
async function session(role: 'admin' | 'staff'): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const answer = await call('/api/v1/staff/sessions', { method: 'POST', body: JSON.stringify({ role, pin: role === 'admin' ? ADMIN_PIN : STAFF_PIN }), headers: { 'content-type': 'application/json' } });
    assert.equal(answer.status, 201, answer.text);
    if (!used.has(answer.json.token)) {
      used.add(answer.json.token);
      return answer.json.token;
    }
    await new Promise((resolve) => setTimeout(resolve, 1100));
  }
  throw new Error('no new session');
}

// A browser's staff cookie, from the website's sign-in.
async function staffCookie(): Promise<string> {
  const answer = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ role: 'staff', pin: STAFF_PIN }), headers: { 'content-type': 'application/json' } });
  assert.equal(answer.status, 200, answer.text);
  return answer.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
}

function form(name: string, bytes: Uint8Array, type: string): FormData {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(bytes)], { type }), name);
  return body;
}

const upload = (credentials: { bearer?: string; cookie?: string; headers?: Record<string, string> }, name: string, bytes: Uint8Array, type: string) =>
  call('/api/files', { method: 'POST', body: form(name, bytes, type), ...credentials });

async function uploaded(bearer: string, name: string, bytes: Uint8Array, type: string): Promise<Json> {
  const answer = await upload({ bearer }, name, bytes, type);
  assert.equal(answer.status, 201, `${name}: ${answer.text}`);
  return answer.json.file;
}

async function listing(bearer: string, page = 1): Promise<Json> {
  const answer = await call(`/api/files?page=${page}`, { bearer });
  assert.equal(answer.status, 200, answer.text);
  return answer.json;
}

async function everyFile(bearer: string): Promise<Json[]> {
  const first = await listing(bearer);
  const rest = await Promise.all(Array.from({ length: first.pages - 1 }, (_, index) => listing(bearer, index + 2)));
  return [first, ...rest].flatMap((page) => page.files);
}

const run = promisify(execFile);

// One of the shop's own scripts, as the owner runs it from the shop's folder.
async function script(name: string, ...args: string[]): Promise<string> {
  const { stdout } = await run(process.execPath, [join(APP, 'scripts', name), ...args], { cwd: APP, env: { ...process.env, SHOP_URL: SHOP, ADMIN_PIN } });
  return stdout.trim();
}

// A run of one of the shop's scripts that it must refuse: what it says.
async function refusedBy(name: string, ...args: string[]): Promise<string> {
  try {
    await run(process.execPath, [join(APP, 'scripts', name), ...args], { cwd: APP, env: { ...process.env, SHOP_URL: SHOP, ADMIN_PIN } });
  } catch (error) {
    const failed = error as { code?: number; stderr?: string };
    assert.equal(failed.code, 1, String(failed.stderr));
    return String(failed.stderr).trim();
  }
  throw new Error(`${name} ${args.join(' ')} did not refuse`);
}

// An export's record of a PNG file of `size` bytes, under a name the shop gives.
function pngRecord(name: string, size: number): Record_ {
  const bytes = Buffer.concat([PNG, Buffer.alloc(size - PNG.length)]);
  return { format: 1, key: `files/${name}`, size: bytes.length, digest: sha256(bytes), contentType: 'image/png',
    metadata: { name: `${name.slice(0, -11)}.png`, uploadedat: new Date().toISOString() }, body: bytes.toString('base64') };
}

const records = (file: string): Record_[] => readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
const temporary = () => mkdtempSync(join(tmpdir(), 'shop-files-'));

// What the shop serves at /files/<name> for a record of an export, and what its staff list says of it.
async function servedAsExported(record: Record_, files: Json[]): Promise<void> {
  const name = record.key.slice('files/'.length);
  const served = await call(`/files/${name}`);
  assert.equal(served.status, 200, `${name}: ${served.text}`);
  assert.equal(sha256(served.bytes), record.digest, `${name}: the bytes`);
  assert.equal(served.bytes.length, record.size, `${name}: the size`);
  assert.equal(served.headers.get('content-type'), record.contentType, `${name}: the type`);
  const listed = files.find((file) => file.name === name);
  assert.ok(listed, `${name} is in the staff list`);
  assert.deepEqual({ originalName: listed.originalName, uploadedAt: listed.uploadedAt, digest: listed.digest },
    { originalName: record.metadata.name, uploadedAt: record.metadata.uploadedat, digest: record.digest }, `${name}: the metadata`);
}

// What the shop says of its host: on Netlify or Vercel it takes smaller requests (GET /api/files/import, the admin's).
const host = ready ? null : ((await call('/api/files/import', { bearer: await session('admin') })).json as { hosted?: boolean; maximumRequestBytes?: number });
const hosted = host?.hosted === true;
const onOwnMachine = ready || (hosted ? 'the shop runs on Netlify or Vercel' : false);
const onHost = ready || (!hosted ? "the shop runs on the owner's machine" : false);
const isLive = SHOP && offered ? ((await (await fetch(`${SHOP}/api/v1/shop`)).json()) as { live?: boolean }).live === true : false;
// --direct works in the shop's own folder, where these tests run when the shop runs on this machine.
const local = ready || (!/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(SHOP) ? 'the shop runs on another machine' : false);

test('a shop without the files slot answers no files route, and /files/<name> is not found', { skip: !SHOP ? 'SHOP_URL is not set' : offered ? 'the shop keeps files' : false }, async () => {
  for (const [method, path] of [['GET', '/api/files'], ['POST', '/api/files'], ['DELETE', '/api/files/example-a1b2c3.png'], ['GET', '/api/files/export'], ['GET', '/api/files/import'], ['POST', '/api/files/import']]) {
    assert.equal((await call(path, { method })).status, 404, `${method} ${path}`);
  }
  assert.equal((await call('/files/example-a1b2c3.png')).status, 404);
});

test('staff upload a PNG, a JPEG, a WebP picture and a PDF, and the shop serves each as it was stored', { skip: ready }, async () => {
  const staff = await session('staff');
  for (const kind of KINDS) {
    const file = await uploaded(staff, kind.file, kind.bytes, kind.type);
    assert.match(file.name, NAME, kind.file);
    assert.match(file.name, new RegExp(`^round-trip-${RUN}-[a-z0-9]{6}\\.${kind.file.split('.')[1]}$`), `${kind.file}: files/<slug>-<six characters>.<extension>`);
    assert.deepEqual({ path: file.path, contentType: file.contentType, size: file.size, digest: file.digest, originalName: file.originalName },
      { path: `/files/${file.name}`, contentType: kind.type, size: kind.bytes.length, digest: sha256(kind.bytes), originalName: kind.file });
    assert.ok(Math.abs(Date.parse(file.uploadedAt) - Date.now()) < 120_000, file.uploadedAt);
    const served = await call(file.path);
    assert.equal(served.status, 200, served.text);
    assert.deepEqual(Buffer.from(served.bytes), kind.bytes);
    for (const [header, value] of [['content-type', kind.type], ['x-content-type-options', 'nosniff'], ['content-security-policy', 'sandbox'],
      ['cache-control', 'public, max-age=86400'], ['etag', `"${sha256(kind.bytes)}"`]]) {
      assert.equal(served.headers.get(header), value, `${file.name}: ${header}`);
    }
    const again = await call(file.path, { headers: { 'if-none-match': `"${sha256(kind.bytes)}"` } });
    assert.equal(again.status, 304, 'the same ETag: not modified');
    assert.equal(again.bytes.length, 0);
    assert.equal((await call(`/api/files/${file.name}`, { method: 'DELETE', bearer: staff })).status, 204);
  }
});

test('the staff list shows the newest file first, a page at a time', { skip: ready }, async () => {
  const staff = await session('staff');
  const older = await uploaded(staff, `older ${RUN}.png`, PNG, 'image/png');
  await new Promise((resolve) => setTimeout(resolve, 20));
  const newer = await uploaded(staff, `newer ${RUN}.pdf`, PDF, 'application/pdf');
  const first = await listing(staff);
  assert.equal(first.page, 1);
  assert.ok(first.files.length <= 20 && first.files.length >= 2);
  assert.equal(first.files[0].name, newer.name, 'the newest first');
  const files = await everyFile(staff);
  assert.equal(files.length, first.total);
  assert.equal(new Set(files.map((file) => file.name)).size, files.length, 'no file on two pages');
  assert.deepEqual([...files].sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || a.name.localeCompare(b.name)).map((file) => file.name), files.map((file) => file.name));
  assert.ok(files.findIndex((file) => file.name === newer.name) < files.findIndex((file) => file.name === older.name));
  for (const file of [older, newer]) assert.equal((await call(`/api/files/${file.name}`, { method: 'DELETE', bearer: staff })).status, 204);
});

test('every files route refuses a request without a session, and the admin routes the staff session', { skip: reachable }, async () => {
  const refused = (answer: Answer, what: string) => {
    assert.equal(answer.status, 401, `${what}: ${answer.status} ${answer.text}`);
    assert.equal(answer.json.error, 'UNAUTHORIZED', what);
  };
  refused(await call('/api/files'), 'GET /api/files');
  refused(await upload({}, 'a.png', PNG, 'image/png'), 'POST /api/files');
  refused(await call('/api/files/example-a1b2c3.png', { method: 'DELETE' }), 'DELETE /api/files/<name>');
  refused(await call('/api/files/export'), 'GET /api/files/export');
  refused(await call('/api/files/import'), 'GET /api/files/import');
  refused(await call('/api/files/import', { method: 'POST', body: '' }), 'POST /api/files/import');
  if (ready) return;
  const staff = await session('staff');
  refused(await call('/api/files/export', { bearer: staff }), 'the export with the staff session');
  refused(await call('/api/files/import', { bearer: staff }), 'the import\'s limit with the staff session');
  refused(await call('/api/files/import', { method: 'POST', body: '', bearer: staff }), 'the import with the staff session');
  refused(await call('/api/files', { bearer: `${Math.floor(Date.now() / 1000) + 3600}.${'A'.repeat(43)}` }), 'a forged session');
});

test("a staff cookie sent from another site's page changes nothing", { skip: ready }, async () => {
  const cookie = await staffCookie();
  const staff = await session('staff');
  const kept = await uploaded(staff, `kept ${RUN}.png`, PNG, 'image/png');
  for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'https://elsewhere.example' }]) {
    const what = JSON.stringify(headers);
    assert.equal((await upload({ cookie, headers }, 'a.png', PNG, 'image/png')).status, 401, `an upload ${what}`);
    assert.equal((await call(`/api/files/${kept.name}`, { method: 'DELETE', cookie, headers })).status, 401, `a deletion ${what}`);
  }
  assert.equal((await call(kept.path)).status, 200, 'the file is still there');
  const own = await upload({ cookie, headers: { 'sec-fetch-site': 'same-origin', origin: SHOP } }, `own page ${RUN}.png`, PNG, 'image/png');
  assert.equal(own.status, 201, `from the shop's own page: ${own.text}`);
  for (const name of [kept.name, own.json.file.name]) assert.equal((await call(`/api/files/${name}`, { method: 'DELETE', cookie, headers: { 'sec-fetch-site': 'same-origin' } })).status, 204);
});

// An upload of `limit` bytes is taken, and one of a byte more refused with the limit in the answer, as is a larger one.
async function uploadLimit(limit: number): Promise<void> {
  const staff = await session('staff');
  const over = Buffer.concat([PNG, Buffer.alloc(limit + 1 - PNG.length)]);
  const large = await upload({ bearer: staff }, 'large.png', over, 'image/png');
  assert.deepEqual([large.status, large.json.error, large.json.maximumBytes], [413, 'TOO_LARGE', limit], large.text);
  const far = await upload({ bearer: staff }, 'larger.png', Buffer.concat([over, Buffer.alloc(limit)]), 'image/png');
  assert.deepEqual([far.status, far.json.error, far.json.maximumBytes], [413, 'TOO_LARGE', limit], far.text);
  const exact = await upload({ bearer: staff }, `exact ${RUN}.png`, Buffer.concat([PNG, Buffer.alloc(limit - PNG.length)]), 'image/png');
  assert.equal(exact.status, 201, `${limit} bytes exactly: ${exact.text}`);
  assert.equal((await call(`/api/files/${exact.json.file.name}`, { method: 'DELETE', bearer: staff })).status, 204);
}

test("on the owner's machine an upload holds at most 5 MB", { skip: onOwnMachine }, () => uploadLimit(OWN_MACHINE_UPLOAD));

test('on Netlify or Vercel an upload holds at most 4 MB, so its request, the form around the file included, stays below their limit of about 4.5 MB', { skip: onHost }, async () => {
  const largest = await new Request(`${SHOP}/api/files`, { method: 'POST', body: form('largest-upload.png', Buffer.alloc(HOSTED_UPLOAD), 'image/png') }).arrayBuffer();
  assert.ok(largest.byteLength < HOST_REQUEST_LIMIT, `the largest upload's request holds ${largest.byteLength} bytes`);
  await uploadLimit(HOSTED_UPLOAD);
});

test('uploads without their length, or without a file, are refused', { skip: ready }, async () => {
  const staff = await session('staff');
  const streamed = await fetch(`${SHOP}/api/files`, {
    method: 'POST', headers: { authorization: `Bearer ${staff}`, 'content-type': 'multipart/form-data; boundary=x' },
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('--x--\r\n')); controller.close(); } }), duplex: 'half',
  } as RequestInit);
  assert.equal(streamed.status, 411, 'a body without its length');
  const empty = new FormData();
  empty.append('note', 'no file');
  const none = await call('/api/files', { method: 'POST', body: empty, bearer: staff });
  assert.deepEqual([none.status, none.json.error], [400, 'MISSING_FILE'], none.text);
});

test('SVG, HTML and every type but PNG, JPEG, WebP and PDF are refused by their first bytes, whatever their name and type say', { skip: ready }, async () => {
  const staff = await session('staff');
  for (const kind of REFUSED_TYPES) {
    const answer = await upload({ bearer: staff }, kind.file, kind.bytes, kind.type);
    assert.deepEqual([answer.status, answer.json.error], [415, 'UNSUPPORTED_TYPE'], `${kind.file}: ${answer.text}`);
  }
});

test('a session uploads at most 30 files an hour, refused uploads not counted, and another session still uploads', { skip: ready }, async () => {
  const staff = await session('staff');
  const names: string[] = [];
  assert.equal((await upload({ bearer: staff }, 'drawing.svg', REFUSED_TYPES[0].bytes, 'image/svg+xml')).status, 415);
  for (let count = 1; count <= 30; count++) names.push((await uploaded(staff, `limit ${RUN} ${count}.png`, PNG, 'image/png')).name);
  const over = await upload({ bearer: staff }, `limit ${RUN} 31.png`, PNG, 'image/png');
  assert.deepEqual([over.status, over.json.error], [429, 'TOO_MANY_UPLOADS'], over.text);
  const wait = Number(over.headers.get('retry-after'));
  assert.ok(wait > 0 && wait <= 3600 && over.json.retryAfter === wait, `Retry-After ${over.headers.get('retry-after')}`);
  // The same session with its end written with a leading zero, which staff-access also takes, is the same session.
  const [ends, signature] = staff.split('.');
  assert.equal((await upload({ bearer: `0${ends}.${signature}` }, `limit ${RUN} 32.png`, PNG, 'image/png')).status, 429, 'the session written with a leading zero');
  const other = await session('staff');
  const fresh = await uploaded(other, `limit ${RUN} other.png`, PNG, 'image/png');
  for (const name of [...names, fresh.name]) assert.equal((await call(`/api/files/${name}`, { method: 'DELETE', bearer: other })).status, 204);
});

test('names the shop never gives, and files that are not there, are not found', { skip: ready }, async () => {
  const staff = await session('staff');
  for (const path of ['/files/example-a1b2c3.png', '/files/..%2F..%2Fpackage.json', '/files/Example-A1B2C3.png', '/files/example-a1b2c3.svg', '/files/example.png']) {
    assert.equal((await call(path)).status, 404, path);
  }
  const gone = await uploaded(staff, `gone ${RUN}.webp`, WEBP, 'image/webp');
  assert.equal((await call(`/api/files/${gone.name}`, { method: 'DELETE', bearer: staff })).status, 204);
  assert.equal((await call(gone.path)).status, 404, 'a deleted file');
  const again = await call(`/api/files/${gone.name}`, { method: 'DELETE', bearer: staff });
  assert.deepEqual([again.status, again.json.error], [404, 'NOT_FOUND'], 'deleted twice');
});

test('an import of records that are not the shop\'s files is refused whole', { skip: ready }, async () => {
  const admin = await session('admin');
  const good: Record_ = { format: 1, key: `files/refused-import-${RUN}-a1b2c3.png`, size: PNG.length, digest: sha256(PNG), contentType: 'image/png',
    metadata: { name: 'refused.png', uploadedat: new Date().toISOString() }, body: PNG.toString('base64') };
  const svg = REFUSED_TYPES[0].bytes;
  const bad: Array<[string, Record_]> = [
    ['another key', { ...good, key: 'other/refused-a1b2c3.png' }],
    ['an SVG under a picture name', { ...good, size: svg.length, digest: sha256(svg), body: svg.toString('base64') }],
    ['another type than its bytes', { ...good, contentType: 'image/jpeg' }],
    ['a digest of other bytes', { ...good, digest: sha256(JPEG) }],
  ];
  for (const [what, record] of bad) {
    const answer = await call('/api/files/import', { method: 'POST', bearer: admin, body: `${JSON.stringify(good)}\n${JSON.stringify(record)}\n` });
    assert.deepEqual([answer.status, answer.json.error, answer.json.refused?.[0]?.line], [400, 'REFUSED', 2], `${what}: ${answer.text}`);
    assert.equal((await call(`/files/${good.key.slice('files/'.length)}`)).status, 404, `${what}: nothing of the request is imported`);
  }
  const text = await call('/api/files/import', { method: 'POST', bearer: admin, body: 'not json\n' });
  assert.deepEqual([text.status, text.json.error], [400, 'REFUSED']);
});

test('on Netlify or Vercel an import request above 4 MB is refused, and npm run files:import refuses an export with a larger record before importing anything, pointing to --direct', { skip: onHost }, async () => {
  assert.deepEqual(host, { hosted: true, maximumRequestBytes: HOSTED_UPLOAD });
  const admin = await session('admin');
  const over = await call('/api/files/import', { method: 'POST', bearer: admin, body: 'x'.repeat(HOSTED_UPLOAD + 1) });
  assert.deepEqual([over.status, over.json.error, over.json.maximumRequestBytes], [413, 'TOO_LARGE_FOR_HOST', HOSTED_UPLOAD], over.text);
  const small = pngRecord(`small-import-${RUN}-a1b2c3.png`, PNG.length);
  const large = pngRecord(`large-import-${RUN}-d4e5f6.png`, LARGE_IMPORT);
  assert.ok(JSON.stringify(large).length + 1 > HOSTED_UPLOAD && JSON.stringify(large).length < HOST_REQUEST_LIMIT, 'the large record fits Netlify and Vercel, not the shop');
  const folder = temporary();
  try {
    const exported = join(folder, 'large.ndjson');
    writeFileSync(exported, `${JSON.stringify(small)}\n${JSON.stringify(large)}\n`);
    const said = await refusedBy('files-import.ts', exported);
    assert.match(said, /runs on Netlify or Vercel, which refuse a request above about 4\.5 MB/, said);
    assert.match(said, new RegExp(`line 2: ${large.key}`), said);
    assert.doesNotMatch(said, /line 1:/, said);
    assert.ok(said.includes(`npm run files:import -- --direct ${exported}`), said);
    for (const item of [small, large]) assert.equal((await call(`/files/${item.key.slice('files/'.length)}`)).status, 404, `${item.key}: nothing is imported`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("on the owner's machine npm run files:import takes, through the shop, a record larger than a hosted shop's import request", { skip: onOwnMachine }, async () => {
  assert.deepEqual(host, { hosted: false, maximumRequestBytes: 32 * MB });
  const large = pngRecord(`large-import-${RUN}-g7h8k9.png`, LARGE_IMPORT);
  const folder = temporary();
  try {
    const exported = join(folder, 'large.ndjson');
    writeFileSync(exported, `${JSON.stringify(large)}\n`);
    assert.equal(await script('files-import.ts', exported), `files: 1 imported into ${SHOP} (${large.size} bytes)`);
    const staff = await session('staff');
    await servedAsExported(large, await everyFile(staff));
    assert.equal((await call(`/api/files/${large.key.slice('files/'.length)}`, { method: 'DELETE', bearer: staff })).status, 204);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("npm run files:import -- --direct, in the folder of a shop on the owner's machine, imports into its store without the shop", { skip: local || (hosted ? 'the shop runs on Netlify or Vercel' : false) }, async () => {
  const direct = pngRecord(`direct-import-${RUN}-m2n3p4.png`, 200_000);
  const folder = temporary();
  try {
    const exported = join(folder, 'direct.ndjson');
    writeFileSync(exported, `${JSON.stringify(direct)}\n`);
    assert.equal(await script('files-import.ts', '--direct', exported), `files: 1 imported into the shop's store (${direct.size} bytes)`);
    const staff = await session('staff');
    await servedAsExported(direct, await everyFile(staff));
    assert.equal((await call(`/api/files/${direct.key.slice('files/'.length)}`, { method: 'DELETE', bearer: staff })).status, 204);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("npm run files:import -- --direct refuses a simulated shop on Netlify or Vercel, whose files are in its server's memory", { skip: local || (!hosted ? "the shop runs on the owner's machine" : isLive ? "the shop is live: its bucket is not tried here" : false) }, async () => {
  const folder = temporary();
  try {
    const exported = join(folder, 'direct.ndjson');
    writeFileSync(exported, `${JSON.stringify(pngRecord(`direct-import-${RUN}-q5r6s7.png`, PNG.length))}\n`);
    assert.match(await refusedBy('files-import.ts', '--direct', exported), /simulated: its files are kept in the memory of its running server/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the round trip of the shop\'s scripts: export, delete, import, and the same bytes and metadata come back', { skip: ready || (FILES_EXPORT ? 'FILES_EXPORT runs the round trip between two stores' : false) }, async () => {
  const staff = await session('staff');
  const sent = [];
  for (const kind of KINDS) sent.push(await uploaded(staff, kind.file, kind.bytes, kind.type));
  const folder = temporary();
  try {
    const exported = join(folder, 'files.ndjson');
    assert.match(await script('files-export.ts', exported), /^files: \d+ exported from /);
    const ours = records(exported).filter((record) => sent.some((file) => record.key === `files/${file.name}`));
    assert.equal(ours.length, KINDS.length, 'the export has every uploaded file');
    for (const record of ours) assert.deepEqual(Object.keys(record).sort(), ['body', 'contentType', 'digest', 'format', 'key', 'metadata', 'size']);
    for (const file of sent) assert.equal((await call(`/api/files/${file.name}`, { method: 'DELETE', bearer: staff })).status, 204);
    for (const file of sent) assert.equal((await call(file.path)).status, 404, `${file.name} is deleted`);
    const part = join(folder, 'ours.ndjson');
    writeFileSync(part, ours.map((record) => JSON.stringify(record)).join('\n') + '\n');
    assert.equal(await script('files-import.ts', part), `files: ${KINDS.length} imported into ${SHOP} (${KINDS.reduce((sum, kind) => sum + kind.bytes.length, 0)} bytes)`);
    const files = await everyFile(staff);
    for (const record of ours) await servedAsExported(record, files);
    const again = join(folder, 'again.ndjson');
    await script('files-export.ts', again);
    assert.deepEqual(records(again).filter((record) => ours.some((item) => item.key === record.key)).sort((a, b) => a.key.localeCompare(b.key)),
      [...ours].sort((a, b) => a.key.localeCompare(b.key)), 'a second export has the same records');
    for (const file of sent) assert.equal((await call(`/api/files/${file.name}`, { method: 'DELETE', bearer: staff })).status, 204);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('the round trip between two stores, first half: the shop exports its files, with this run\'s, into FILES_EXPORT', { skip: ready || (!FILES_EXPORT ? 'FILES_EXPORT is not set' : existsSync(FILES_EXPORT) ? 'FILES_EXPORT exists: the second half runs' : false) }, async () => {
  const staff = await session('staff');
  const sent = [];
  for (const kind of KINDS) sent.push(await uploaded(staff, kind.file, kind.bytes, kind.type));
  assert.match(await script('files-export.ts', FILES_EXPORT), /^files: \d+ exported from /);
  const exported = records(FILES_EXPORT);
  for (const file of sent) assert.ok(exported.some((record) => record.key === `files/${file.name}`), `${file.name} is exported`);
  const files = await everyFile(staff);
  for (const record of exported) await servedAsExported(record, files);
});

test('the round trip between two stores, second half: FILES_EXPORT imported into this shop serves the same bytes and metadata', { skip: ready || (!FILES_EXPORT ? 'FILES_EXPORT is not set' : !existsSync(FILES_EXPORT) ? 'FILES_EXPORT does not exist yet: the first half runs' : false) }, async () => {
  const exported = records(FILES_EXPORT);
  assert.ok(exported.length >= KINDS.length, 'the export holds the first half\'s files');
  assert.equal(await script('files-import.ts', FILES_EXPORT), `files: ${exported.length} imported into ${SHOP} (${exported.reduce((sum, record) => sum + record.size, 0)} bytes)`);
  const files = await everyFile(await session('staff'));
  for (const record of exported) await servedAsExported(record, files);
  const folder = temporary();
  try {
    const again = join(folder, 'again.ndjson');
    await script('files-export.ts', again);
    const sorted = (items: Record_[]) => [...items].sort((a, b) => a.key.localeCompare(b.key));
    assert.deepEqual(sorted(records(again).filter((record) => exported.some((item) => item.key === record.key))), sorted(exported), 'this store exports the same records');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
