import { NextResponse, type NextRequest } from 'next/server';
import { giftCardsOffered, validateGiftCard } from '@/features/gift-cards';

// Public: whether a card can pay for a booking and what it is worth, never who bought it or for whom. With
// ?language= the service's name is in that language.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (!giftCardsOffered) return NextResponse.json({ valid: false, reason: 'not_found' }, { status: 404 });
  if (!code || !code.trim()) return NextResponse.json({ valid: false, reason: 'not_found' }, { status: 400 });
  try {
    return NextResponse.json(await validateGiftCard(code, request.nextUrl.searchParams.get('language')), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Gift card check failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
