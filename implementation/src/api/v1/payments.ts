// The payment route of the shop API (com.clodhub/payments-http): a simulated payment settled as a customer would settle it
// on the provider's page, while the site is not live. Paying takes the path of a real payment: the provider's signed
// event reaches what was bought.
import type { ErrorCode, SimulateResult } from '../payments.ts';
import { guarded, json, pathParameters, readBody, refuser, requestedLanguage, type Messages } from './http.ts';

export type SimulatedPayments = {
  details(id: string): Promise<unknown | null>;
  complete(id: string): { paid: boolean } | null;
};

export type PaymentsServices = {
  // The simulated payments, or null when the site is live or takes no payments.
  simulated(): SimulatedPayments | null;
  // Hands a paid payment to what was bought, through the provider's signed event; false when the event was not taken.
  deliver(id: string): Promise<boolean>;
  language(requested: string | null): string;
  messages: Messages;
};

// POST /payments/{id}/simulate {action: pay | cancel}
export async function postSimulation(request: Request, services: PaymentsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  const simulated = services.simulated();
  if (!simulated) return refuse(404, 'NOT_SIMULATED');
  const action = body?.action;
  if (action !== 'pay' && action !== 'cancel') return refuse(400, 'MISSING_FIELDS');
  const id = pathParameters(request, '/payments/{id}/simulate')?.id ?? '';
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(id)) return refuse(404, 'NOT_FOUND');
  return guarded('Simulated payment', refuse, async () => {
    if (!(await simulated.details(id))) return refuse(404, 'NOT_FOUND');
    if (action === 'cancel') return json({ id, status: 'cancelled' } satisfies SimulateResult);
    const summary = simulated.complete(id);
    if (!summary?.paid) return refuse(410, 'EXPIRED');
    if (!(await services.deliver(id))) return refuse(500, 'FAILED');
    return json({ id, status: 'paid' } satisfies SimulateResult);
  });
}
