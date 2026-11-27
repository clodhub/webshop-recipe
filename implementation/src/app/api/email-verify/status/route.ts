import { NextResponse, type NextRequest } from 'next/server';
import { emailVerificationOffered, isVerified } from '@/features/email-verification';

// Whether this browser has confirmed the address: the purchase page asks while the buyer opens the link in another tab.
export async function GET(request: NextRequest) {
  if (!emailVerificationOffered) return NextResponse.json({ verified: false }, { status: 404 });
  const verified = await isVerified(request.headers.get('cookie'), request.nextUrl.searchParams.get('email'));
  return NextResponse.json({ verified }, { headers: { 'Cache-Control': 'no-store' } });
}
