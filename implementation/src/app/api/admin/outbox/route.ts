import { NextResponse, type NextRequest } from 'next/server';
import { allowed } from '@/features/access';
import { simulatedOutbox } from '@/features/mail';

const noStore = { 'Cache-Control': 'no-store' };

// The emails the shop would have sent while it is not live, newest first, for the owner (and the end-to-end tests).
export async function GET(request: NextRequest) {
  if (!(await allowed(request, 'admin'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });
  const messages = simulatedOutbox();
  if (!messages) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: noStore });
  return NextResponse.json(
    { messages: messages.map(({ to, subject, html, text }) => ({ to: [to].flat(), subject, html, text: text ?? null })) },
    { headers: noStore },
  );
}
