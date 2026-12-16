import { getPurchase } from '@/api/v1/gift-cards';
import { giftCardsServices } from '../../../_services/gift-cards';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getPurchase(request, giftCardsServices('gift-card-purchase-get'));
}
