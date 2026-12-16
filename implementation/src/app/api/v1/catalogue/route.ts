import { getCatalogue } from '@/api/v1/shop-catalogue';
import { catalogueServices } from '../_services/catalogue';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getCatalogue(request, catalogueServices('catalogue-get'));
}
