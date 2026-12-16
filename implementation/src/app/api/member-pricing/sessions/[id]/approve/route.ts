import type { NextRequest } from 'next/server';
import { approveSignUp } from '@/features/member-pricing';
import { failed, guarded, json, refused } from '../../../respond';

type Context = { params: Promise<{ id: string }> };

// Staff approve a sign-up: the member's code is issued and emailed.
export async function POST(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { id } = await params;
  return guarded(async () => {
    const result = await approveSignUp(id);
    return result.ok ? json(result) : failed(result.code);
  });
}
