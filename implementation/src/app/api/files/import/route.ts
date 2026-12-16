import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { MAX_IMPORT_REQUEST_BYTES, filesOffered, importFiles } from '@/features/files';
import { onHostingProvider } from '@/features/host';

const noStore = { 'Cache-Control': 'no-store' };

const answer = (body: Record<string, unknown>, status: number) => NextResponse.json(body, { status, headers: noStore });

// The largest import request the shop takes, which `npm run files:import` reads before sending anything: on Netlify and Vercel
// below their request limit, so an export with a larger record goes into the store directly instead (`--direct`).
export async function GET(request: NextRequest) {
  if (!filesOffered) return answer({ error: 'NOT_FOUND' }, 404);
  if (!(await allowed(request, 'admin'))) return answer({ error: 'UNAUTHORIZED' }, 401);
  return answer({ hosted: onHostingProvider, maximumRequestBytes: MAX_IMPORT_REQUEST_BYTES }, 200);
}

// Records of an export (one JSON record a line, as GET /api/files/export writes them) into the shop's store, for the admin and
// `npm run files:import`: each must be one of the shop's files, and the class's import checks its size and digest. A refused
// record imports nothing of the request.
export async function POST(request: NextRequest) {
  if (!filesOffered) return answer({ error: 'NOT_FOUND' }, 404);
  if (!(await allowed(request, 'admin'))) return answer({ error: 'UNAUTHORIZED' }, 401);
  const length = Number(request.headers.get('content-length') ?? Number.NaN);
  if (!Number.isFinite(length)) return answer({ error: 'LENGTH_REQUIRED' }, 411);
  if (length > MAX_IMPORT_REQUEST_BYTES) {
    return answer(onHostingProvider ? { error: 'TOO_LARGE_FOR_HOST', maximumRequestBytes: MAX_IMPORT_REQUEST_BYTES } : { error: 'TOO_LARGE' }, 413);
  }
  const lines = (await request.text()).split('\n').filter((line) => line.trim() !== '');
  const records: unknown[] = [];
  for (const [index, line] of lines.entries()) {
    try {
      records.push(JSON.parse(line));
    } catch {
      return answer({ error: 'REFUSED', refused: [{ line: index + 1, reason: 'not JSON' }] }, 400);
    }
  }
  try {
    const result = await importFiles(records);
    if (result.ok) return answer({ objects: result.objects, bytes: result.bytes }, 200);
    return result.code === 'REFUSED' ? answer({ error: 'REFUSED', refused: result.refused }, 400) : answer({ error: result.code }, 503);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'INVALID_INPUT') return answer({ error: 'REFUSED', refused: [{ line: 0, reason: error.message }] }, 400);
    throw error;
  }
}
