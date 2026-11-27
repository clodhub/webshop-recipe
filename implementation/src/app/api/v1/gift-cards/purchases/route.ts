import { postPurchase } from '@/api/v1/gift-cards';
import { giftCardsServices } from '../../_services/gift-cards';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postPurchase(request, giftCardsServices('gift-card-purchase'));
}
