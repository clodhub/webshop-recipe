// Stand-in for the browser's booking rules when the design leaves out the basket or the booking policy (the site takes no
// bookings, so the booking page is not shown): an empty basket and no deposit.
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

export const bookingWebOffered = false;

export const bookingTerms = {
  depositPercent: 0, freeCancellationHours: 0, holdMinutes: 40, checkoutMinutes: 35, minimumMinutes: 15, maximumMinutes: 360,
  gapMinutes: 0, maximumLines: 0, leadDays: 1,
};

const empty = { lines: [] as readonly BookingLine[], totals: { count: 0, minutes: 0, price: 0 } };

export function openBasket(saved: string | null): BookingBasket {
  void saved;
  return {
    lines: () => empty.lines,
    add: () => ({ ok: false, code: 'BASKET_FULL' }),
    remove: () => false,
    clear: () => undefined,
    subscribe: () => () => undefined,
    snapshot: () => empty,
    serialise: () => '[]',
  };
}

export function depositFor(total: number, cardValue: number): { deposit: number; balance: number } {
  return { deposit: 0, balance: Math.max(0, total - cardValue) };
}

export function dayOfWeek(date: string): number {
  void date;
  return 0;
}
