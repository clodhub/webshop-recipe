import { NextResponse, type NextRequest } from 'next/server';
import { availability, bookingOffered, scheduleInfo } from '@/features/booking';
import { settings } from '@/config';

const fresh = { headers: { 'Cache-Control': 'no-store' } };

// ?info=schedule: the schedule in force. ?date=YYYY-MM-DD&minutes=N[&travel=1]: the free start times of a day for a
// booking of that length (travel for a home visit).
export async function GET(request: NextRequest) {
  if (!settings.booking || !bookingOffered) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const params = request.nextUrl.searchParams;
  try {
    if (params.get('info') === 'schedule') return NextResponse.json(await scheduleInfo(), fresh);
    const result = await availability({ date: params.get('date'), minutes: params.get('minutes'), travel: params.get('travel') === '1' });
    if (!result.ok) return NextResponse.json({ error: result.code, code: result.code }, { status: result.status });
    return NextResponse.json({ date: result.date, minutes: result.minutes, slots: result.slots }, fresh);
  } catch (error) {
    console.error('Availability failed:', error);
    return NextResponse.json({ error: 'FAILED', code: 'FAILED' }, { status: 500 });
  }
}
