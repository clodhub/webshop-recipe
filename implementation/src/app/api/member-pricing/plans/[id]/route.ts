import type { NextRequest } from 'next/server';
import { removePlan, savePlan, switchPlan } from '@/features/member-pricing';
import { failed, guarded, json, readBody, refused } from '../../respond';

type Context = { params: Promise<{ id: string }> };

// Changes the fields given; members already approved keep the prices they were given.
export async function PUT(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { id } = await params;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await savePlan(id, body);
    return result.ok ? json(result.plan) : failed(result.code);
  });
}

// Switches the plan on or off: {"active": true | false}. Only an active plan opens sign-ups.
export async function PATCH(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { id } = await params;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await switchPlan(id, body.active);
    return result.ok ? json(result.plan) : failed(result.code);
  });
}

// Its members keep their prices until their codes expire or are revoked.
export async function DELETE(request: NextRequest, { params }: Context) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const { id } = await params;
  return guarded(async () => {
    const result = await removePlan(id);
    return result.ok ? json({ ok: true }) : failed(result.code);
  });
}
