// The shop's calendar (the calendar slot: records-calendar keeps the events in the records store, google-calendar in a
// Google calendar). Calendar names come from the environment; an outside calendar service is simulated until the site is live.
import { timingSafeEqual } from 'node:crypto';
import { createCalendar } from '../../components/calendar/server/index.ts';
import { settings } from '../config.ts';
import { records } from './records.ts';

type Calendar = ReturnType<typeof createCalendar>;

export const calendarOffered = true;
const KEY = Symbol.for('shop.calendar');
// The secret part of the calendar's address: at least 32 characters, such as the output of openssl rand -hex 32.
const FEED_TOKEN_LENGTH = 32;

// A CALENDAR_FEED_TOKEN too short to keep, for the check at start (instrumentation.ts).
export function calendarProblems(env: Record<string, string | undefined> = process.env): string[] {
  const value = env.CALENDAR_FEED_TOKEN ?? '';
  return value !== '' && value.length < FEED_TOKEN_LENGTH ? [`CALENDAR_FEED_TOKEN holds ${value.length} characters; it needs at least ${FEED_TOKEN_LENGTH}`] : [];
}

function names(text: string | undefined): string[] {
  return (text ?? '').split(/[\s,]+/).filter(Boolean);
}

// CALENDAR_BOOKINGS (default "bookings") takes the bookings at the shop, CALENDAR_HOME_VISITS the home visits (the
// bookings calendar when unset), and CALENDAR_BUSY lists every calendar whose events block a booking (both by default).
export function calendarNames(env: Record<string, string | undefined> = process.env): { bookings: string; travel?: string; busy: string[] } {
  const bookings = names(env.CALENDAR_BOOKINGS)[0] ?? 'bookings';
  const travel = names(env.CALENDAR_HOME_VISITS)[0];
  const busy = names(env.CALENDAR_BUSY);
  return { bookings, ...(travel ? { travel } : {}), busy: busy.length ? busy : [...new Set([bookings, ...(travel ? [travel] : [])])] };
}

async function open(): Promise<Calendar> {
  const store = await records();
  const calendar = createCalendar({ records: store });
  if (settings.live || calendar.kind === 'records') return calendar;
  return createCalendar({ simulate: true });
}

export function calendar(): Promise<Calendar> {
  const host = globalThis as unknown as Record<symbol, Promise<Calendar> | undefined>;
  host[KEY] ??= open().catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// The bookings calendar as iCalendar text for the owner's calendar application: only when the implementation keeps the
// events itself (records-calendar) and the token is CALENDAR_FEED_TOKEN; null otherwise.
export async function calendarFeed(token: string, from: Date, to: Date): Promise<string | null> {
  const expected = process.env.CALENDAR_FEED_TOKEN ?? '';
  if (expected.length < FEED_TOKEN_LENGTH || !sameSecret(token, expected)) return null;
  const client = (await calendar()) as Calendar & { ics?: (calendar: string, from: string, to: string) => Promise<string | null> };
  if (typeof client.ics !== 'function') return null;
  return client.ics(calendarNames().bookings, from.toISOString(), to.toISOString());
}
