import { getBooking } from '@/api/v1/reservations';
import { reservationsServices } from '../../_services/reservations';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getBooking(request, reservationsServices('booking-get'));
}
