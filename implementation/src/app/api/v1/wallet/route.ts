import { postWallet } from '@/api/v1/shop';
import { shopServices } from '../_services/shop';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postWallet(request, shopServices('wallet-import'));
}
