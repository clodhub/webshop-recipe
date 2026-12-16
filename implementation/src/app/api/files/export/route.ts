import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { exportFiles, filesOffered } from '@/features/files';

const noStore = { 'Cache-Control': 'no-store' };

// Every file the shop keeps, as the object storage class exports it: one JSON record a line (format, key, size, digest,
// contentType, metadata and the bytes in base64), read from the store one at a time. For the admin and `npm run files:export`.
export async function GET(request: NextRequest) {
  if (!filesOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: noStore });
  if (!(await allowed(request, 'admin'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });
  const records = exportFiles();
  if (!records) return NextResponse.json({ error: 'NOT_CONFIGURED' }, { status: 503, headers: noStore });
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await records.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
    },
    async cancel() {
      await records.return(undefined);
    },
  });
  return new Response(stream, { headers: { ...noStore, 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
}
