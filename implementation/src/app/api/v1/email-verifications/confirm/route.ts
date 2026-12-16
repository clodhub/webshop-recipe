import { postConfirmation } from '@/api/v1/email-verification';
import { emailVerificationServices } from '../../_services/email-verification';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postConfirmation(request, emailVerificationServices('verification-confirm'));
}
