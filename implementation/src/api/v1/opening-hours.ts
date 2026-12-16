// The opening hours routes of the shop API (com.clodhub/opening-hours-http): the bookable days of a month, from the
// opening hours alone, and the opening hours in force.
import type { BookableDays, CalendarDay, DayStatus, ErrorCode, ScheduleSet } from '../opening-hours.ts';
import { guarded, iso, json, query, readBody, refuser, requestedLanguage, staffOnly, text, type Authorize, type Messages } from './http.ts';

type Window = { open: string; close: string };
type Schedule = { id: string; hours: Record<string, readonly Window[]>; byAppointmentDays?: readonly number[] };

export type OpeningHoursServices = {
  // Bookings are taken, so the days a booking may take mean something.
  offered: boolean;
  timeZone: string;
  active(): Promise<{ schedule: Schedule; updatedAt: Date | null }>;
  // Today on the shop's clock, plus the days ahead a booking must be made.
  earliestDate(): string;
  set(id: string): Promise<{ ok: true; id: string; updatedAt: Date } | { ok: false; code: string }>;
  authorize: Authorize;
  language(requested: string | null): string;
  messages: Messages;
};

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const minutesOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const pad = (value: number) => String(value).padStart(2, '0');

// GET /availability/days?month=YYYY-MM&minutes=
export async function getBookableDays(request: Request, services: OpeningHoursServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const month = MONTH.exec(query(request, 'month') ?? '');
  if (!month) return refuse(400, 'INVALID_MONTH');
  const asked = query(request, 'minutes');
  const minutes = asked === null || asked === '' ? null : /^\d{1,4}$/.test(asked) ? Number(asked) : NaN;
  if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440)) return refuse(400, 'INVALID_DURATION');
  return guarded('Bookable days', refuse, async () => {
    const { schedule } = await services.active();
    const earliest = services.earliestDate();
    const year = Number(month[1]);
    const index = Number(month[2]);
    const length = new Date(Date.UTC(year, index, 0)).getUTCDate();
    const days: CalendarDay[] = [];
    for (let day = 1; day <= length; day++) {
      const date = `${month[1]}-${month[2]}-${pad(day)}`;
      const weekday = new Date(Date.UTC(year, index - 1, day)).getUTCDay();
      const windows = schedule.hours[String(weekday)] ?? [];
      let status: DayStatus = 'bookable';
      if (date < earliest) status = 'too_soon';
      else if (windows.length === 0) status = schedule.byAppointmentDays?.includes(weekday) ? 'by_appointment' : 'closed';
      else if (minutes !== null && !windows.some((window) => minutesOf(window.close) - minutesOf(window.open) >= minutes)) status = 'too_short';
      days.push({ date, status });
    }
    const answer: BookableDays = { month: `${month[1]}-${month[2]}`, minutes, timeZone: services.timeZone, schedule: schedule.id, earliestDate: earliest, days };
    return json(answer);
  });
}

// PUT /staff/schedule {schedule}: the admin chooses the opening hours in force.
export async function putSchedule(request: Request, services: OpeningHoursServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  const denied = await staffOnly(request, services.authorize, 'admin', refuse);
  if (denied) return denied;
  const id = text(body?.schedule);
  if (!id) return refuse(400, 'MISSING_FIELDS');
  return guarded('Schedule switch', refuse, async () => {
    const result = await services.set(id);
    if (!result.ok) return result.code === 'UNKNOWN_SCHEDULE' ? refuse(400, 'UNKNOWN_SCHEDULE') : refuse(500, 'FAILED');
    const answer: ScheduleSet = { schedule: result.id, updatedAt: iso(result.updatedAt) };
    return json(answer);
  });
}
