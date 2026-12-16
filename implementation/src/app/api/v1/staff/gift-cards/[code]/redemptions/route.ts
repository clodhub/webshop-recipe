import { postRedemption } from '@/api/v1/gift-cards';
import { giftCardsServices } from '../../../../_services/gift-cards';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postRedemption(request, giftCardsServices('staff-gift-card-redeem'));
}
