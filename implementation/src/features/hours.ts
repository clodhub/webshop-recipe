// Opening hours from content/shop.json, with the schedule the owner has switched to (kept in the records store).
import { createActiveSchedule, describeHours, earliestBookableDate, installedSettings, openingHoursSpecification, scheduleFor } from '../../components/opening-hours/server/index.ts';
import { shop, type Schedule } from '../content/index.ts';
import { records } from './records.ts';

export const bookingCalendar = shop.hours;

export async function activeSchedule(): Promise<{ schedule: Schedule; updatedAt: Date | null }> {
  try {
    return await createActiveSchedule({ records: await records(), calendar: bookingCalendar }).get();
  } catch (error) {
    console.error('Active schedule unavailable; using the default schedule:', error);
    return { schedule: scheduleFor(bookingCalendar, null), updatedAt: null };
  }
}

export async function setActiveSchedule(id: string) {
  return createActiveSchedule({ records: await records(), calendar: bookingCalendar }).set(id);
}

export function hoursText(schedule: Schedule, language: string, labels: { byAppointment: string; closed: string }): string {
  return describeHours(schedule, { language, byAppointment: labels.byAppointment, closed: labels.closed });
}

export function schemaHours(schedule: Schedule): string[] {
  return openingHoursSpecification(schedule.hours);
}

// The first date a booking may take: today on the shop's clock plus the days ahead a booking must be made.
export function earliestBookingDate(): string {
  return earliestBookableDate(bookingCalendar.timeZone, installedSettings().leadDays);
}
