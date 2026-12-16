import { getCalendarFile } from '@/api/v1/reservations';
import { reservationsServices } from '../../../_services/reservations';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getCalendarFile(request, reservationsServices('booking-calendar'));
}
