import type { NextRequest } from 'next/server';
import { resendMember } from '@/features/member-pricing';
import { failed, guarded, json, readBody, refused } from '../../../respond';

type Context = { params: Promise<{ code: string }> };

// Sends the member their code again: {"email"}, a new address or the one they gave.
export async function POST(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { code } = await params;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await resendMember(code, body.email);
    return result.ok ? json(result) : failed(result.code);
  });
}
