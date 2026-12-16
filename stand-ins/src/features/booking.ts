// Stand-in for the booking feature when the design leaves out the reservations slot: no bookings, nothing to confirm.
type CheckoutSummary = { id: string; metadata: Record<string, string> };

export type ScheduleInfoView = {
  id: string; hours: Record<string, Array<{ open: string; close: string }>>; closedDays: number[]; byAppointmentDays: number[]; updatedAt: string | null;
};
export type BookingDatesView = { timeZone: string; earliestDate: string; firstDate: string; closedDays: number[]; byAppointmentDays: number[] };
export type AvailabilityView = { ok: true; date: string; minutes: number; slots: Array<{ start: string; end: string }> } | { ok: false; status: number; code: string };
export type ReserveView = { ok: true; kind: 'ignored'; path: string } | { ok: true; kind: 'confirmed' } | { ok: true; kind: 'checkout'; url: string } | { ok: false; status: number; code: string; retryAfter?: number };
export type CancelPreviewView = {
  items: Array<{ itemName: string; minutes: number }>; date: string; time: string; timeZone: string; startsAt: string; minutes: number; clientName: string;
  status: string; by: 'customer' | 'owner'; refundEligible: boolean; giftCardForfeited: boolean; freeCancellationDeadline: string; language: string;
  deposit: number | null; currency: string; giftCardCode: string | null; homeVisit: boolean;
};
export type CancelView = { ok: true; refund: 'none' | 'refunded' | 'not_eligible' | 'failed'; by: 'customer' | 'owner'; cardConsumed: boolean } | { ok: false; status: number; code: string };
export type StatusView = { status: string; cancelReason?: string };
export type QuoteLine = { itemSlug: string; itemName: string; minutes: number; price: number; listPrice: number; available: boolean };
export type QuoteView =
  | {
      ok: true; lines: QuoteLine[]; minutes: number; calloutFee: number; total: number; deposit: number; balance: number; depositPercent: number;
      member: 'none' | 'applied' | 'invalid'; giftCard: { status: 'none' | 'applied' | 'invalid' | 'not_applicable'; value: number };
      homeVisit: { status: 'none' | 'inside' | 'outside' | 'unavailable'; distanceKm: number | null }; freeCancellationDeadline: string | null;
    }
  | { ok: false; status: number; code: string };

export type PaymentView =
  | { kind: 'checkout'; id: string; url: string }
  | { kind: 'sheet'; id: string; clientSecret: string; customer: string; ephemeralKey: string };
export type BookView =
  | { ok: true; id: string; token: string; status: 'awaiting_payment' | 'confirmed'; payment: PaymentView | null }
  | { ok: false; status: number; code: string; retryAfter?: number };
export type StoredBookingView = {
  id: string; token: string; status: 'awaiting_payment' | 'expired' | 'confirmed' | 'cancelled' | 'completed'; language: string;
  date: string; time: string; timeZone: string; startsAt: Date; endsAt: Date; minutes: number;
  items: Array<{ itemSlug: string; itemName: string; categorySlug: string; minutes: number; price: number }>;
  currency: string; total: number; calloutFee: number; deposit: number; balance: number; depositPaid: boolean;
  homeVisit: { address: { street: string; city: string; postalCode: string; notes: string; lat: number; lng: number }; distanceKm: number; travelMinutes: number } | null;
  memberCode: string | null; giftCardCode: string | null; giftCardValue: number;
  freeCancellationDeadline: Date; refundOnCancel: boolean; paymentExpiresAt: Date | null; createdAt: Date;
  cancelledAt: Date | null; cancelledBy: 'customer' | 'owner' | 'shop' | null; cancelReason: 'too_late' | 'slot_lost' | 'business' | 'checkout_failed' | null;
  refundStatus: 'pending' | 'refunded' | 'not_eligible' | 'failed' | null;
};

export const bookingOffered = false;
export async function recoverBookings(_limit = 50) { return { attemptedRequests: 0, attemptedBookings: 0 }; }

export async function scheduleInfo(): Promise<ScheduleInfoView> {
  return { id: '', hours: {}, closedDays: [0, 1, 2, 3, 4, 5, 6], byAppointmentDays: [], updatedAt: null };
}

export async function bookingDates(): Promise<BookingDatesView> {
  return { timeZone: 'UTC', earliestDate: '1970-01-01', firstDate: '1970-01-01', closedDays: [0, 1, 2, 3, 4, 5, 6], byAppointmentDays: [] };
}

export async function availability(query: { date: unknown; minutes: unknown; travel: boolean }): Promise<AvailabilityView> {
  void query;
  return { ok: false, status: 404, code: 'NOT_FOUND' };
}

export async function reserve(input: unknown, request: Request): Promise<ReserveView> {
  void input;
  void request;
  return { ok: false, status: 404, code: 'NOT_FOUND' };
}

export async function confirmBookingPayment(summary: CheckoutSummary): Promise<string> {
  console.log('Payment for a booking received, but this site takes no bookings:', summary.id);
  return 'ignored';
}

export async function cancelPreview(token: unknown): Promise<CancelPreviewView | null> {
  void token;
  return null;
}

export async function cancelBooking(token: unknown): Promise<CancelView> {
  void token;
  return { ok: false, status: 404, code: 'NOT_FOUND' };
}

export async function bookingStatus(checkoutId: unknown): Promise<StatusView | null> {
  void checkoutId;
  return null;
}

export async function quoteBooking(input: unknown): Promise<QuoteView> {
  void input;
  return { ok: false, status: 404, code: 'NOT_FOUND' };
}

export function shopInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00Z`);
}

export async function book(input: unknown, request: Request, options: { sheet?: string | null; verificationToken?: string | null } = {}): Promise<BookView> {
  void input;
  void request;
  void options;
  return { ok: false, status: 404, code: 'NOT_FOUND' };
}

export async function storedBooking(id: string, token: string): Promise<StoredBookingView | null> {
  void id;
  void token;
  return null;
}

export async function bookingsOf(email: string, endsAfter: Date): Promise<StoredBookingView[]> {
  void email;
  void endsAfter;
  return [];
}
