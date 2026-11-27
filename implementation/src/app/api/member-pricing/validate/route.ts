import type { NextRequest } from 'next/server';
import { validateMemberCode } from '@/features/member-pricing';
import { guarded, json, offered } from '../respond';

// What the reserve page asks before it shows member prices (?code=), from anyone who holds the code. Valid: the code's expiry
// and rule (also as top-level fields, so the answer itself is a rule for the price functions), never the member's name or
// email address. Otherwise {valid: false, reason}: missing_code (400), not_found, revoked or expired.
export async function GET(request: NextRequest) {
  if (!offered()) return json({ valid: false, reason: 'not_found' }, 404);
  const code = request.nextUrl.searchParams.get('code');
  if (!code || !code.trim()) return json({ valid: false, reason: 'missing_code' }, 400);
  return guarded(async () => json(await validateMemberCode(code)));
}
