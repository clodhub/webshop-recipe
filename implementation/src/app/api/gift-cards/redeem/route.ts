import { NextResponse, type NextRequest } from 'next/server';
import { giftCardsOffered, redeemGiftCard } from '@/features/gift-cards';
import { allowed } from '@/features/access';

const STATUS: Record<string, number> = { NOT_FOUND: 404, REDEEMED: 409, EXPIRED: 410 };

// Staff use one session of the card when the customer comes in; the last session uses the card up.
export async function POST(request: NextRequest) {
  if (!giftCardsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (!(await allowed(request, 'staff'))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { code?: unknown };
  if (typeof body.code !== 'string' || !body.code.trim()) return NextResponse.json({ error: 'MISSING_CODE' }, { status: 400 });
  try {
    const result = await redeemGiftCard(body.code);
    if (!result.ok) {
      const { ok: _ok, code, ...details } = result;
      return NextResponse.json({ error: code, ...details }, { status: STATUS[code] ?? 400 });
    }
    return NextResponse.json({ sessionsUsed: result.sessionsUsed, sessionsTotal: result.sessionsTotal, fullyRedeemed: result.fullyRedeemed });
  } catch (error) {
    console.error('Gift card redemption failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
