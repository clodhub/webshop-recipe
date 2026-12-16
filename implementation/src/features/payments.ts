// Payments through the payments slot (stripe-payments): simulated until the site goes live.
import { createPayments } from '../../components/payments/server/index.ts';
import { createNativePayments } from '../../components/native-payments/server/index.ts';
import { simulatedPayments as simulation } from '../payment-simulation/simulated.ts';
import { settings } from '../config.ts';
import { durableBookingState } from './booking-state.ts';

type Payments = ReturnType<typeof createPayments> & ReturnType<typeof createNativePayments> & {
  mode: 'live' | 'simulated';
  simulated: ReturnType<typeof simulation>['simulated'] | null;
};

export const paymentsOffered = true;

// The id of a payment made with the simulated payments, which begins cs_sim_ (a checkout) or pi_sim_ (an app's sheet): what was
// paid that way was paid while the site was simulated, when anyone could pay with the simulated page.
export const simulatedReference = (value: unknown): boolean => typeof value === 'string' && /^(cs|pi)_sim_/.test(value);
const KEY = Symbol.for('shop.payments');

export function payments(): Payments {
  const host = globalThis as unknown as Record<symbol, Payments | undefined>;
  return (host[KEY] ??= settings.live
    ? { ...createPayments(), ...createNativePayments(), mode: 'live', simulated: null }
    : simulation({
      currency: createPayments().currency,
      durable: durableBookingState,
      now: () => new Date(),
      checkoutUrl: (id: string) => `${settings.siteAddress}/simulated-checkout?id=${encodeURIComponent(id)}`,
    }));
}

export type CheckoutSummary = NonNullable<Awaited<ReturnType<Payments['checkout']>>>;
// What an app's payment sheet needs, beside the shop's publishable key.
export type SheetPayment = { id: string; clientSecret: string; customer: string; ephemeralKey: string };

// How the shop takes payments, for GET /api/v1/shop: an app may pay with its sheet while the site is simulated, and on a live
// site once the publishable key is set.
export function paymentSetup(): { mode: 'live' | 'simulated'; sheet: boolean; publishableKey: string | null } {
  const client = payments();
  return { mode: client.mode, sheet: client.mode === 'simulated' || client.publishableKey !== null && typeof client.payment === 'function',
    publishableKey: client.publishableKey };
}

// The simulated payments while the site is not live; null when it is.
export function simulatedPayments(): Payments['simulated'] | null {
  const client = payments();
  return client.mode === 'simulated' ? client.simulated : null;
}

// A simulated payment (a checkout or an app's sheet payment) completed and signed as the provider's event, then read back as
// the webhook reads it; null when it was not paid.
export async function simulatedCompletion(id: string): Promise<CheckoutSummary | null> {
  const client = payments();
  if (!client.simulated) return null;
  const summary = await client.simulated.complete(id);
  if (!summary?.paid) return null;
  const event = await client.simulated.signedEvent(summary);
  const verified = await client.verifyEvent(event.body, event.signature);
  return verified.ok ? client.completedCheckout(verified.event) : null;
}
