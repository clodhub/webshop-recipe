import { NextResponse, type NextRequest } from 'next/server';
import { signIn } from '@/features/access';

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as { role?: unknown; pin?: unknown };
  const role = body.role === 'staff' ? 'staff' : 'admin';
  try {
    const result = await signIn(role, body.pin, request);
    if (!result.ok) {
      if (result.code === 'TOO_MANY_ATTEMPTS') {
        return NextResponse.json({ error: result.code, retryAfter: result.retryAfter }, { status: 429, headers: { 'Retry-After': String(result.retryAfter) } });
      }
      return NextResponse.json({ error: result.code }, { status: result.status });
    }
    const response = NextResponse.json({ role });
    response.headers.append('Set-Cookie', result.setCookie);
    response.headers.append('Set-Cookie', result.deviceCookie);
    return response;
  } catch (error) {
    console.error('Staff sign-in failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
