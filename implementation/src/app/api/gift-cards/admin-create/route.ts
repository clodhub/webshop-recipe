import { NextResponse, type NextRequest } from 'next/server';
import { giftCardsOffered, issueFreeGift } from '@/features/gift-cards';
import { allowed } from '@/features/access';

// The admin's free gift: a card issued without payment and emailed like a bought one.
export async function POST(request: NextRequest) {
  if (!giftCardsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (!(await allowed(request, 'admin'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
  try {
    const result = await issueFreeGift(body);
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: result.code === 'NOT_OFFERED' ? 404 : 400 });
    return NextResponse.json({ code: result.code });
  } catch (error) {
    console.error('Free gift card failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
