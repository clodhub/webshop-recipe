// The services of the booking routes (reservations).
import { settings } from '@/config';
import { catalogue, postalAddress, shop } from '@/content';
import { availability, book, bookingOffered, cancelBooking, quoteBooking, shopInstant, storedBooking } from '@/features/booking';
import { paymentSetup } from '@/features/payments';
import { bookingCalendar } from '@/features/hours';
import { languageFor, pathPrefix } from '@/features/language';
import type { ReservationsServices } from '@/api/v1/reservations';
import { errorTexts, language, money } from './common';

const site = settings.siteAddress;

const bookingOn = () => settings.booking && bookingOffered;

export function reservationsServices(operation: string): ReservationsServices {
  return {
    offered: bookingOn(), live: settings.live, timeZone: bookingCalendar.timeZone, availability, instant: shopInstant, quote: quoteBooking,
    // A sheet only while the shop offers it (GET /shop's payment.sheet); otherwise the provider's page.
    book: (input, sheet, request, token) => book(input, request, { sheet: paymentSetup().sheet ? sheet : null, verificationToken: token }),
    find: storedBooking, cancel: cancelBooking,
    itemName: (slug, asked, stored) => catalogue.item(slug, languageFor(asked))?.title ?? stored,
    shop: { name: shop.name, address: postalAddress(), position: shop.geo ?? null, host: new URL(site).hostname },
    links: {
      cancelPage: (asked, token) => `${site}${pathPrefix(languageFor(asked))}/reservations/cancel?token=${encodeURIComponent(token)}`,
      calendar: (id, token) => `${site}/api/v1/bookings/${encodeURIComponent(id)}/calendar.ics?token=${encodeURIComponent(token)}`,
    },
    money, language, messages: errorTexts(operation),
  };
}
