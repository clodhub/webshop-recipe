import { NextResponse, type NextRequest } from 'next/server';
import { bookingOffered, bookingStatus } from '@/features/booking';
import { settings } from '@/config';

const CHECKOUT_ID = /^[A-Za-z0-9_-]{1,255}$/;

// For the success page while it waits: the status of the booking a checkout paid for.
export async function GET(request: NextRequest) {
  if (!settings.booking || !bookingOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const checkout = request.nextUrl.searchParams.get('checkout') ?? '';
  if (!CHECKOUT_ID.test(checkout)) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  try {
    const status = await bookingStatus(checkout);
    if (!status) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    return NextResponse.json({ status: status.status, ...(status.cancelReason ? { cancelReason: status.cancelReason } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Booking status failed:', error);
    return NextResponse.json({ error: 'FAILED' }, { status: 500 });
  }
}
