import { postQuote } from '@/api/v1/reservations';
import { reservationsServices } from '../../_services/reservations';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postQuote(request, reservationsServices('booking-quote'));
}
