import { NextResponse, type NextRequest } from 'next/server';
import { payments, paymentsOffered } from '@/features/payments';
import { dispatchCheckout } from '@/features/checkouts';

// The payment provider's events. Only signed events are read; a completed checkout goes to what was bought.
export async function POST(request: NextRequest) {
  if (!paymentsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = await request.text();
  const client = payments();
  const verified = await client.verifyEvent(body, request.headers.get(client.signatureHeader));
  if (!verified.ok) {
    console.error('Payment event refused:', verified.code);
    return NextResponse.json({ error: verified.code }, { status: verified.code === 'NOT_CONFIGURED' ? 500 : 400 });
  }
  const summary = client.completedCheckout(verified.event);
  if (summary) {
    try {
      const outcome = await dispatchCheckout(summary);
      console.log('Payment event handled:', summary.metadata.kind, summary.id, outcome);
    } catch (error) {
      console.error('Payment event failed:', summary.id, error);
      return NextResponse.json({ error: 'FAILED' }, { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}
