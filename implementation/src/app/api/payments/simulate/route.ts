import { NextResponse, type NextRequest } from 'next/server';
import { settings } from '@/config';
import { payments, paymentsOffered } from '@/features/payments';
import { POST as webhook } from '../webhook/route';

// The simulated payment page's buttons. Paying signs the event the provider would send and hands it to the webhook route,
// so a simulated payment takes the same path as a real one. Refused once the site is live.
export async function POST(request: NextRequest) {
  if (!paymentsOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const client = payments();
  if (client.mode !== 'simulated' || !client.simulated) return NextResponse.json({ error: 'NOT_SIMULATED' }, { status: 404 });
  const { id, action } = (await request.json().catch(() => ({}))) as { id?: unknown; action?: unknown };
  if (typeof id !== 'string') return NextResponse.json({ error: 'MISSING_ID' }, { status: 400 });
  const details = await client.simulated.details(id);
  if (!details) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  // An app's sheet payment has no pages to return to; the shop's home stands in for them.
  const home = `${settings.siteAddress}/`;
  if (action !== 'pay') return NextResponse.json({ redirect: details.cancelUrl ?? home });
  const summary = await client.simulated.complete(id);
  if (!summary?.paid) return NextResponse.json({ error: 'EXPIRED', redirect: details.cancelUrl ?? home }, { status: 410 });
  const event = await client.simulated.signedEvent(summary);
  const delivered = await webhook(
    new Request(new URL('/api/payments/webhook', request.url), { method: 'POST', headers: { [client.signatureHeader]: event.signature }, body: event.body }) as NextRequest,
  );
  if (!delivered.ok) return NextResponse.json({ error: 'WEBHOOK_FAILED' }, { status: 500 });
  return NextResponse.json({ redirect: details.successUrl ?? home });
}
