// Stand-in for payments when the shop takes no bookings and sells no gift cards or promotions: nothing is paid online.
export type CheckoutSummary = {
  id: string;
  paid: boolean;
  amountTotal: { amountMinor: number; currency: string };
  status: 'pending' | 'paid' | 'cancelled' | 'failed' | 'expired';
  currency: string;
  metadata: Record<string, string>;
  paymentReference: string | null;
  customerEmail: string | null;
};
export type SheetPayment = { id: string; clientSecret: string; customer: string; ephemeralKey: string };

export const paymentsOffered = false;

// The id of a payment made with the simulated payments, which begins cs_sim_ (a checkout) or pi_sim_ (an app's sheet): what was
// paid that way was paid while the site was simulated, when anyone could pay with the simulated page.
export const simulatedReference = (value: unknown): boolean => typeof value === 'string' && /^(cs|pi)_sim_/.test(value);

export function payments(): never {
  throw new Error('This shop takes no payments');
}

export function paymentSetup(): { mode: 'live' | 'simulated'; sheet: boolean; publishableKey: string | null } {
  return { mode: 'simulated', sheet: false, publishableKey: null };
}

export function simulatedPayments(): { details(id: string): Promise<unknown | null>; complete(id: string): { paid: boolean } | null } | null {
  return null;
}

export async function simulatedCompletion(id: string): Promise<CheckoutSummary | null> {
  void id;
  return null;
}
