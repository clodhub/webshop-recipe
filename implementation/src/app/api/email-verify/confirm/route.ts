import { NextResponse, type NextRequest } from 'next/server';
import { confirmVerification, emailVerificationOffered } from '@/features/email-verification';

// Accepts the code from the email (from its link, or typed on the page) and sets the cookie that remembers the address.
export async function POST(request: NextRequest) {
  if (!emailVerificationOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { email?: unknown; code?: unknown };
  try {
    const result = await confirmVerification(body.email, body.code);
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: result.code === 'NOT_CONFIGURED' ? 503 : 400 });
    const response = NextResponse.json({ ok: true, email: result.email });
    response.headers.append('Set-Cookie', result.setCookie);
    return response;
  } catch (error) {
    console.error('Email confirmation failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
