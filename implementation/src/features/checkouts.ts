// A completed payment, sent to what was bought: a booking deposit (reservations) or a gift card (gift-cards). Each feature
// module is the component's adapter, or its stand-in when the design leaves the component out.
import type { CheckoutSummary } from './payments.ts';
import { confirmBookingPayment } from './booking.ts';
import { fulfilGiftPurchase } from './gift-cards.ts';

export async function dispatchCheckout(summary: CheckoutSummary): Promise<string> {
  switch (summary.metadata.kind) {
    case 'reservation':
      return confirmBookingPayment(summary);
    case 'gift':
      return fulfilGiftPurchase(summary);
    default:
      console.log('Payment ignored: unknown kind', summary.metadata.kind, summary.id);
      return 'ignored';
  }
}
