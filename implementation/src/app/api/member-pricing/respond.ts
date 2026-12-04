// Answers shared by the member price routes: each failure code with the status the source used for it.
import { NextResponse } from 'next/server';
import { settings } from '@/config';
import { allowed, type Role } from '@/features/access';
import { memberPricingOffered } from '@/features/member-pricing';

const STATUS: Record<string, number> = {
  NOT_OFFERED: 404,
  NOT_FOUND: 404,
  PLAN_NOT_FOUND: 404,
  EMAIL_FAILED: 500,
};

export const noStore = { 'Cache-Control': 'no-store' };

export function failed(code: string): NextResponse {
  return NextResponse.json({ error: code }, { status: STATUS[code] ?? 400, headers: noStore });
}

export const offered = () => memberPricingOffered && settings.memberPricing;
export const notFound = () => failed('NOT_FOUND');

// Null when the request may go on; otherwise the answer to give.
export async function refused(request: Request, role: Role | null): Promise<NextResponse | null> {
  if (!offered()) return notFound();
  if (role && !(await allowed(request, role))) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });
  return null;
}

export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

export const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: noStore });

// The records store being out of reach is the only failure that throws.
export async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error('Member price request failed:', error);
    return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503, headers: noStore });
  }
}
