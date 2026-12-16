import { getMember } from '@/api/v1/member-pricing';
import { memberPricingServices } from '../../_services/member-pricing';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return getMember(request, memberPricingServices('member-get'));
}
