import { postCancel } from '@/api/v1/reservations';
import { reservationsServices } from '../../../_services/reservations';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postCancel(request, reservationsServices('booking-cancel'));
}
