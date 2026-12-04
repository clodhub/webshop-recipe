import { postSimulation } from '@/api/v1/payments';
import { paymentsServices } from '../../../_services/payments';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postSimulation(request, paymentsServices('payment-simulate'));
}
