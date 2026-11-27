// The services of the opening hours routes (opening-hours).
import { settings } from '@/config';
import { bookingOffered } from '@/features/booking';
import { activeSchedule, bookingCalendar, earliestBookingDate, setActiveSchedule } from '@/features/hours';
import type { OpeningHoursServices } from '@/api/v1/opening-hours';
import { authorize, errorTexts, language } from './common';

const bookingOn = () => settings.booking && bookingOffered;

export function openingHoursServices(operation: string): OpeningHoursServices {
  return {
    offered: bookingOn(), timeZone: bookingCalendar.timeZone, active: activeSchedule, earliestDate: earliestBookingDate, set: setActiveSchedule,
    authorize, language, messages: errorTexts(operation),
  };
}
