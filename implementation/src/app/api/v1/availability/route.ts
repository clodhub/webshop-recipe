import { getAvailability } from '@/api/v1/reservations';
import { reservationsServices } from '../_services/reservations';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getAvailability(request, reservationsServices('availability-get'));
}
