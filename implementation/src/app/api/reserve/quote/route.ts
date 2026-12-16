import { NextResponse, type NextRequest } from 'next/server';
import { bookingOffered, quoteBooking } from '@/features/booking';
import { settings } from '@/config';

// The booking page's summary before sending: the lines' prices, the call-out fee, the gift card's value, deposit and balance.
export async function POST(request: NextRequest) {
  if (!settings.booking || !bookingOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = await request.json().catch(() => null);
  try {
    const quote = await quoteBooking(body);
    if (!quote.ok) return NextResponse.json({ error: quote.code, code: quote.code }, { status: quote.status });
    return NextResponse.json(quote, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Booking summary failed:', error);
    return NextResponse.json({ error: 'FAILED', code: 'FAILED' }, { status: 500 });
  }
}
