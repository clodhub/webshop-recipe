import { NextResponse, type NextRequest } from 'next/server';
import { bookingOffered, cancelBooking, cancelPreview } from '@/features/booking';
import { settings } from '@/config';

const offered = () => settings.booking && bookingOffered;

// What a cancellation link shows: the booking, who holds the link, and what cancelling now refunds.
export async function GET(request: NextRequest) {
  if (!offered()) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const token = request.nextUrl.searchParams.get('token');
  if (!token) return NextResponse.json({ error: 'MISSING_TOKEN' }, { status: 400 });
  try {
    const preview = await cancelPreview(token);
    if (!preview) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    return NextResponse.json(preview, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Cancellation preview failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}

// Cancels the booking of a customer's or owner's link ({token}), once.
export async function POST(request: NextRequest) {
  if (!offered()) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  try {
    const result = await cancelBooking(token);
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: result.status });
    return NextResponse.json({ success: true, refund: result.refund, by: result.by, cardConsumed: result.cardConsumed });
  } catch (error) {
    console.error('Cancellation failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
