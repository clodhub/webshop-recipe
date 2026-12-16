import { NextResponse, type NextRequest } from 'next/server';
import { bookingOffered, reserve } from '@/features/booking';
import { settings } from '@/config';

// The booking form: confirmed at once when nothing is due now ({confirmed: true}), else the payment page for the deposit
// ({url}). A filled honeypot answers with the home page and stores nothing. Each refusal has its code and status; too many
// bookings from one client also say when to try again (retryAfter, in seconds, and Retry-After).
export async function POST(request: NextRequest) {
  if (!settings.booking || !bookingOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return NextResponse.json({ error: 'MISSING_FIELDS', code: 'MISSING_FIELDS' }, { status: 400 });
  try {
    const result = await reserve(body, request);
    if (!result.ok) {
      const wait = result.retryAfter === undefined ? {} : { retryAfter: result.retryAfter };
      return NextResponse.json({ error: result.code, code: result.code, ...wait }, { status: result.status, headers: result.retryAfter === undefined ? {} : { 'Retry-After': String(result.retryAfter) } });
    }
    if (result.kind === 'ignored') return NextResponse.json({ url: result.path });
    if (result.kind === 'confirmed') return NextResponse.json({ confirmed: true });
    return NextResponse.json({ url: result.url });
  } catch (error) {
    console.error('Booking failed:', error);
    return NextResponse.json({ error: 'FAILED', code: 'FAILED' }, { status: 500 });
  }
}
