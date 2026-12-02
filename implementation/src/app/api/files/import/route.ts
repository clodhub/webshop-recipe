import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { filesOffered, importFiles } from '@/features/files';

const noStore = { 'Cache-Control': 'no-store' };
// A request carries a part of an export; `npm run files:import` sends it in parts of about 4 MB.
const MAX_BODY_BYTES = 32 * 1024 * 1024;

const answer = (body: Record<string, unknown>, status: number) => NextResponse.json(body, { status, headers: noStore });

// Records of an export (one JSON record a line, as GET /api/files/export writes them) into the shop's store, for the admin and
// `npm run files:import`: each must be one of the shop's files, and the class's import checks its size and digest. A refused
// record imports nothing of the request.
export async function POST(request: NextRequest) {
  if (!filesOffered) return answer({ error: 'NOT_FOUND' }, 404);
  if (!(await allowed(request, 'admin'))) return answer({ error: 'UNAUTHORIZED' }, 401);
  const length = Number(request.headers.get('content-length') ?? Number.NaN);
  if (!Number.isFinite(length)) return answer({ error: 'LENGTH_REQUIRED' }, 411);
  if (length > MAX_BODY_BYTES) return answer({ error: 'TOO_LARGE' }, 413);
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
