import { NextResponse, type NextRequest } from 'next/server';
import { checkoutGift, giftCardsOffered } from '@/features/gift-cards';
import { emailVerificationOffered, isVerified } from '@/features/email-verification';
import { languageFor } from '@/features/language';

// The status of each refusal, as the source answered it: 404 for a promotion that is missing or off, 500 when the
// payment could not start, 400 for anything wrong in the form.
const STATUS: Record<string, number> = { NOT_OFFERED: 404, NOT_FOUND: 404, INACTIVE: 404, CHECKOUT_FAILED: 500,
  CHECKOUT_PENDING: 500, INVALID_REQUEST_KEY: 400, REQUEST_CONFLICT: 409 };

// Starts the payment of a gift card or a promotion's pack; the buyer goes to the returned address.
export async function POST(request: NextRequest) {
  if (!giftCardsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'MISSING_FIELDS' }, { status: 400 });
  if (emailVerificationOffered && !(await isVerified(request.headers.get('cookie'), body.senderEmail))) {
    return NextResponse.json({ error: 'EMAIL_NOT_VERIFIED' }, { status: 403 });
  }
  try {
    const result = await checkoutGift(body, languageFor(typeof body.language === 'string' ? body.language : null),
      { requestKey: request.headers.get('Idempotency-Key') });
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: STATUS[result.code] ?? 400 });
    if (result.payment.kind !== 'checkout') throw new Error('a sheet payment came back for a checkout');
    return NextResponse.json({ url: result.payment.url });
  } catch (error) {
    console.error('Gift card checkout failed:', error);
    return NextResponse.json({ error: 'CHECKOUT_FAILED' }, { status: 500 });
  }
}
