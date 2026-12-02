import type { NextRequest } from 'next/server';
import { filesOffered, readFile } from '@/features/files';

// Netlify and Vercel refuse a buffered response above about 4.5 MB, not a streamed one.
const CHUNK_BYTES = 1024 * 1024;

// A file staff uploaded, at /files/<name>, for pages to show: the type it was stored with, never sniffed, and as a sandboxed
// document, so a file cannot run as part of the shop. Browsers keep it a day; its digest is its ETag.
export async function GET(request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const found = filesOffered ? await readFile((await params).name) : null;
  if (!found) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
  const etag = `"${found.digest}"`;
  const headers = {
    'Content-Type': found.contentType, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox',
    'Cache-Control': 'public, max-age=86400', ETag: etag,
  };
  const asked = request.headers.get('if-none-match')?.split(',').map((tag) => tag.trim().replace(/^W\//, '')) ?? [];
  if (asked.includes(etag) || asked.includes('*')) return new Response(null, { status: 304, headers });
  let at = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (at >= found.body.length) return controller.close();
      controller.enqueue(found.body.slice(at, at + CHUNK_BYTES));
      at += CHUNK_BYTES;
    },
  });
  return new Response(body, { headers });
}
