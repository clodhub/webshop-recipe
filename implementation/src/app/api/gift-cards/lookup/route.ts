import { NextResponse, type NextRequest } from 'next/server';
import { giftCardsOffered, lookupGiftCard } from '@/features/gift-cards';
import { allowed } from '@/features/access';

// The staff desk's look-up of a card by the code the customer shows (typed, or from the QR code's link).
export async function GET(request: NextRequest) {
  if (!giftCardsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (!(await allowed(request, 'staff'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const code = request.nextUrl.searchParams.get('code');
  if (!code || !code.trim()) return NextResponse.json({ error: 'MISSING_CODE' }, { status: 400 });
  try {
    const result = await lookupGiftCard(code, request.nextUrl.searchParams.get('language'));
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: 404 });
    return NextResponse.json({ card: result.card }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Gift card lookup failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
