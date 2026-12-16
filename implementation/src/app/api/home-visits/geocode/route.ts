import { NextResponse, type NextRequest } from 'next/server';
import { geocodeAddress, homeVisitTerms, homeVisitsOffered } from '@/features/home-visits';
import { settings } from '@/config';

// Lookups go through this route so one server process keeps the whole site within the geocoding service's limit (one
// request a second for the public OpenStreetMap service); a few waiting at once is the most it lets queue.
const MAXIMUM_WAITING = 3;
let waiting = 0;

// The map point of the address the customer typed ({street, city, postalCode}); {point: null} when it is not found.
export async function POST(request: NextRequest) {
  if (!settings.homeVisits || !homeVisitsOffered || !homeVisitTerms()) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  if (waiting >= MAXIMUM_WAITING) return NextResponse.json({ error: 'BUSY' }, { status: 429, headers: { 'Retry-After': '2' } });
  const body = await request.json().catch(() => null);
  waiting++;
  try {
    const result = await geocodeAddress(body);
    if (!result.ok) return NextResponse.json({ error: result.code }, { status: result.code === 'NOT_CONFIGURED' ? 503 : 400 });
    return NextResponse.json({ point: result.point });
  } finally {
    waiting--;
  }
}
