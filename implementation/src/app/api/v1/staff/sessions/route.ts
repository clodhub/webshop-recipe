import { postSession } from '@/api/v1/staff-access';
import { staffAccessServices } from '../../_services/staff-access';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return postSession(request, staffAccessServices('staff-session-create'));
}
