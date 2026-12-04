import type { NextRequest } from 'next/server';
import { listPlans, planMembers, savePlan } from '@/features/member-pricing';
import { failed, guarded, json, readBody, refused } from '../respond';

// Every plan, newest first, with its members.
export async function GET(request: NextRequest) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  return guarded(async () => {
    const plans = await listPlans();
    return json({ plans: await Promise.all(plans.map(async (plan) => ({ ...plan, members: await planMembers(plan.id) }))) });
  });
}

// A new plan, switched off.
export async function POST(request: NextRequest) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await savePlan(null, body);
    return result.ok ? json(result.plan, 201) : failed(result.code);
  });
}
