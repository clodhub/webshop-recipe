import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { simulatedOutbox } from '@/features/mail';

const noStore = { 'Cache-Control': 'no-store' };

// The emails the shop would have sent while it is not live, newest first, for the owner (and the end-to-end tests): each
// message whole, its attachments with their bytes' size and SHA-256 in place of the bytes.
export async function GET(request: NextRequest) {
  if (!(await allowed(request, 'admin'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });
  const messages = simulatedOutbox();
  if (!messages) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: noStore });
  return NextResponse.json(
    {
      messages: messages.map(({ to, subject, html, text, replyTo, attachments }) => ({
        to: [to].flat(), replyTo: replyTo ?? null, subject, html, text: text ?? null,
        attachments: (attachments ?? []).map(({ filename, contentType, contentId, content }) => {
          const bytes = Buffer.from(content, 'base64');
          return { filename, contentType, contentId: contentId ?? null, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
        }),
      })),
    },
    { headers: noStore },
  );
}
