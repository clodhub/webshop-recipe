import { getShop } from '@/api/v1/shop';
import { shopServices } from '../_services/shop';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getShop(request, shopServices('shop-get'));
}
