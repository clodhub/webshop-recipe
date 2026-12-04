import { getBookableDays } from '@/api/v1/opening-hours';
import { openingHoursServices } from '../../_services/opening-hours';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getBookableDays(request, openingHoursServices('availability-days'));
}
