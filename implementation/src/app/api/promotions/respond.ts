// Answers shared by the promotion routes: each failure code with the status the source used for it.
import { NextResponse } from 'next/server';

const STATUS: Record<string, number> = {
  NOT_OFFERED: 404,
  NOT_FOUND: 404,
  INACTIVE: 404,
  NOT_COVERED: 404,
  MISSING_FIELDS: 400,
  IMAGE_TOO_LARGE: 400,
  IMAGE_TYPE: 400,
  INVALID_DATES: 400,
};

export const noStore = { 'Cache-Control': 'no-store' };

export function failed(code: string): NextResponse {
  return NextResponse.json({ error: code }, { status: STATUS[code] ?? 400, headers: noStore });
}

export const notFound = () => failed('NOT_FOUND');
export const unauthorized = () => NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401, headers: noStore });

export async function readBody(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

// The records store being out of reach is the only failure that throws.
export async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error('Promotions request failed:', error);
    return NextResponse.json({ error: 'UNAVAILABLE' }, { status: 503, headers: noStore });
  }
}
