import { NextResponse, type NextRequest } from 'next/server';
import { allowed, requestRole, sessionOf } from '@/features/access';
import { MAX_FILE_BYTES, UPLOADS_AN_HOUR, filesOffered, listFiles, storeFile } from '@/features/files';
import { count, secondsUntil, uncount } from '@/features/limits';

const noStore = { 'Cache-Control': 'no-store' };
// What a multipart body adds around a file of the largest size.
const FORM_ALLOWANCE = 64 * 1024;
const STATUS = { TOO_LARGE: 413, UNSUPPORTED_TYPE: 415, NOT_CONFIGURED: 503 } as const;

const refuse = (error: string, status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  NextResponse.json({ error, ...extra }, { status, headers: { ...noStore, ...headers } });

// The shop's files, newest first, a page at a time (?page=N), for staff.
export async function GET(request: NextRequest) {
  if (!filesOffered) return refuse('NOT_FOUND', 404);
  if (!(await allowed(request, 'staff'))) return refuse('UNAUTHORIZED', 401);
  const listed = await listFiles(Number(request.nextUrl.searchParams.get('page') ?? '1'));
  return listed ? NextResponse.json(listed, { headers: noStore }) : refuse('NOT_CONFIGURED', 503);
}

// One file from the staff page, in the form field `file`: a PNG, JPEG, WebP or PDF, told by its first bytes, of at most 5 MB on
// the owner's machine and 4 MB on Netlify or Vercel. A session uploads at most 30 files an hour; a refused upload does not count.
export async function POST(request: NextRequest) {
  if (!filesOffered) return refuse('NOT_FOUND', 404);
  const role = await requestRole(request);
  const session = role ? sessionOf(request, role) : null;
  if (!role || !session) return refuse('UNAUTHORIZED', 401);
  const length = Number(request.headers.get('content-length') ?? Number.NaN);
  if (!Number.isFinite(length)) return refuse('LENGTH_REQUIRED', 411);
  const tooLarge = () => refuse('TOO_LARGE', 413, { maximumBytes: MAX_FILE_BYTES });
  if (length > MAX_FILE_BYTES + FORM_ALLOWANCE) return tooLarge();
  const limit = `files uploaded by a session\n${role}\n${session}`;
  const window = await count(limit, 60 * 60);
  if (window.count > UPLOADS_AN_HOUR) {
    await uncount(limit);
    const retryAfter = secondsUntil(window.endsAt);
    return refuse('TOO_MANY_UPLOADS', 429, { retryAfter }, { 'Retry-After': String(retryAfter) });
  }
  let kept = false;
  try {
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    if (!file || typeof file === 'string') return refuse('MISSING_FILE', 400);
    if (file.size > MAX_FILE_BYTES) return tooLarge();
    const result = await storeFile(new Uint8Array(await file.arrayBuffer()), file.name);
    if (!result.ok) return result.code === 'TOO_LARGE' ? tooLarge() : refuse(result.code, STATUS[result.code]);
    kept = true;
    return NextResponse.json({ file: result.file }, { status: 201, headers: noStore });
  } finally {
    if (!kept) await uncount(limit);
  }
}
