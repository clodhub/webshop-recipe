import { calendarFeed } from '@/features/calendar';
import { settings } from '@/config';

const DAY = 86_400_000;

// GET /api/calendar/<token>.ics: the bookings calendar for the owner's calendar application, from 60 days back to 400 ahead.
// Only with the calendar component that keeps its own events and the token in CALENDAR_FEED_TOKEN; otherwise not found.
export async function GET(_request: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed } = await params;
  const token = feed.endsWith('.ics') ? feed.slice(0, -'.ics'.length) : '';
  const now = Date.now();
  const text = settings.booking && token ? await calendarFeed(token, new Date(now - 60 * DAY), new Date(now + 400 * DAY)).catch(() => null) : null;
  if (text === null) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  return new Response(text, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300' } });
}
