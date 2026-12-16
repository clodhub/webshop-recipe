import { getDeskCard } from '@/api/v1/gift-cards';
import { giftCardsServices } from '../../../_services/gift-cards';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getDeskCard(request, giftCardsServices('staff-gift-card-get'));
}
