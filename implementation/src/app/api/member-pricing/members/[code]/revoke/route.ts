import type { NextRequest } from 'next/server';
import { revokeMember } from '@/features/member-pricing';
import { failed, guarded, json, refused } from '../../../respond';

type Context = { params: Promise<{ code: string }> };

// The code stops giving member prices at once.
export async function POST(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { code } = await params;
  return guarded(async () => {
    const result = await revokeMember(code);
    return result.ok ? json(result.member) : failed(result.code);
  });
}
