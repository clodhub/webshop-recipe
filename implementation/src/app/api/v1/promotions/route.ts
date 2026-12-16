import { getPromotions } from '@/api/v1/promotions';
import { promotionsServices } from '../_services/promotions';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getPromotions(request, promotionsServices('promotions-list'));
}
