import type { NextRequest } from 'next/server';
import { resendAllMembers } from '@/features/member-pricing';
import { failed, guarded, json, refused } from '../../../respond';

type Context = { params: Promise<{ id: string }> };

// Sends every active member of the plan their code again.
export async function POST(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { id } = await params;
  return guarded(async () => {
    const result = await resendAllMembers(id);
    return result.ok ? json(result) : failed(result.code);
  });
}
