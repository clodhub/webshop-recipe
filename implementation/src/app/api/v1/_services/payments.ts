// The services of the simulated payment route (payments).
import { dispatchCheckout } from '@/features/checkouts';
import { paymentsOffered, simulatedCompletion, simulatedPayments } from '@/features/payments';
import type { PaymentsServices } from '@/api/v1/payments';
import { errorTexts, language } from './common';

export function paymentsServices(operation: string): PaymentsServices {
  return {
    simulated: () => (paymentsOffered ? simulatedPayments() : null),
    async deliver(id) {
      const summary = await simulatedCompletion(id);
      if (!summary) return false;
      console.log('Simulated payment handled:', summary.metadata.kind, summary.id, await dispatchCheckout(summary));
      return true;
    },
    language, messages: errorTexts(operation),
  };
}
