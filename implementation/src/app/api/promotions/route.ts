import { NextResponse, type NextRequest } from 'next/server';
import { settings } from '@/config';
import { allowed } from '@/features/access';
import { languageFor } from '@/features/language';
import { activePromotions, allPromotions, createPromotion, promotionsOffered } from '@/features/promotions';
import { failed, guarded, noStore, notFound, readBody, unauthorized } from './respond';

// The active promotions with their covered services and pack prices; every promotion for the owner (?all=true).
export async function GET(request: NextRequest) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  const query = request.nextUrl.searchParams;
  return guarded(async () => {
    if (query.get('all') === 'true') {
      if (!(await allowed(request, 'admin'))) return unauthorized();
      return NextResponse.json({ promotions: await allPromotions() }, { headers: noStore });
    }
    return NextResponse.json({ promotions: await activePromotions(languageFor(query.get('language'))) }, { headers: noStore });
  });
}

// A new promotion, switched off until its start or until the owner switches it on.
export async function POST(request: NextRequest) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  if (!(await allowed(request, 'admin'))) return unauthorized();
  const body = await readBody(request);
  return guarded(async () => {
    const result = await createPromotion(body);
    return result.ok ? NextResponse.json(result.promotion, { status: 201, headers: noStore }) : failed(result.code);
  });
}
