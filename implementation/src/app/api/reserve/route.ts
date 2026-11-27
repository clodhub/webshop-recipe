import { NextResponse, type NextRequest } from 'next/server';
import { bookingOffered, reserve } from '@/features/booking';
import { settings } from '@/config';

// The booking form: confirmed at once when nothing is due now ({confirmed: true}), else the payment page for the deposit
// ({url}). A filled honeypot answers with the home page and stores nothing. Each refusal has its code and status.
export async function POST(request: NextRequest) {
  if (!settings.booking || !bookingOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return NextResponse.json({ error: 'MISSING_FIELDS', code: 'MISSING_FIELDS' }, { status: 400 });
  try {
    const result = await reserve(body);
    if (!result.ok) return NextResponse.json({ error: result.code, code: result.code }, { status: result.status });
    if (result.kind === 'ignored') return NextResponse.json({ url: result.path });
    if (result.kind === 'confirmed') return NextResponse.json({ confirmed: true });
    return NextResponse.json({ url: result.url });
  } catch (error) {
    console.error('Booking failed:', error);
    return NextResponse.json({ error: 'FAILED', code: 'FAILED' }, { status: 500 });
  }
}
