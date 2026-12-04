import { NextResponse, type NextRequest } from 'next/server';
import { clientOf, emailVerificationOffered, sendVerification } from '@/features/email-verification';

// Emails a confirmation code to the address a buyer or a customer booking gave, with a link to the gift card page for a buyer;
// limited per address and per client.
export async function POST(request: NextRequest) {
  if (!emailVerificationOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; language?: unknown; purpose?: unknown };
  try {
    const result = await sendVerification(body.email, body.language, clientOf(request), { booking: body.purpose === 'booking' });
    if (result.ok) return NextResponse.json({ ok: true });
    if (result.code === 'TOO_MANY_REQUESTS') {
      return NextResponse.json({ error: result.code, retryAfter: result.retryAfter }, { status: 429, headers: { 'Retry-After': String(result.retryAfter ?? 60) } });
    }
    return NextResponse.json({ error: result.code }, { status: result.code === 'NOT_SENT' ? 500 : result.code === 'NOT_CONFIGURED' ? 503 : 400 });
  } catch (error) {
    console.error('Verification email failed:', error);
    return NextResponse.json({ error: 'NOT_SENT' }, { status: 500 });
  }
}
