// Booking rules for the booking page in the browser: the basket and the booking policy (their web entries) and the
// opening-hours date functions, the same ones the server applies to the request.
import { restoreBasket, installedSettings as basketSettings } from '../../components/basket/web/index.ts';
import { depositAndBalance, installedSettings as policySettings } from '../../components/booking-policy/web/index.ts';
import { dayOfWeek, installedSettings as hoursSettings } from '../../components/opening-hours/web/index.ts';

export type BookingLine = { id: string; itemSlug: string; itemName: string; categorySlug: string; minutes: number; price: number };
export type BasketTotals = { count: number; minutes: number; price: number };
export type BookingBasket = {
  lines(): readonly BookingLine[];
  add(line: Omit<BookingLine, 'id'>): { ok: true; id: string } | { ok: false; code: string };
  remove(id: string): boolean;
  clear(): void;
  subscribe(listener: () => void): () => void;
  snapshot(): { lines: readonly BookingLine[]; totals: BasketTotals };
  serialise(): string;
};

export const bookingWebOffered = true;

export const bookingTerms = {
  ...policySettings(),
  ...basketSettings(),
  leadDays: hoursSettings().leadDays,
};

// A basket kept by the page; `saved` is what serialise() gave earlier (an unreadable text gives an empty basket).
export function openBasket(saved: string | null): BookingBasket {
  return restoreBasket(saved, { gapMinutes: bookingTerms.gapMinutes, maximumLines: bookingTerms.maximumLines });
}

export function depositFor(total: number, cardValue: number): { deposit: number; balance: number } {
  return depositAndBalance(total, cardValue, bookingTerms.depositPercent);
}

export { dayOfWeek };
