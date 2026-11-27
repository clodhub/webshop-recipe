import { NextResponse, type NextRequest } from 'next/server';
import { settings } from '@/config';
import { allowed } from '@/features/access';
import { languageFor } from '@/features/language';
import { promotionListing, promotionOffer, promotionsOffered, removePromotion, switchPromotion, updatePromotion } from '@/features/promotions';
import { failed, guarded, noStore, notFound, readBody, unauthorized } from '../respond';

type Context = { params: Promise<{ id: string }> };

// One active promotion: with ?item=<slug>, the pack prices of that service for the promotion banner (404 when the
// promotion is missing, off or does not cover it); without, the promotion with every service it covers.
export async function GET(request: NextRequest, { params }: Context) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  const { id } = await params;
  const query = request.nextUrl.searchParams;
  const language = languageFor(query.get('language'));
  return guarded(async () => {
    const item = query.get('item');
    if (item !== null) {
      const result = await promotionOffer(id, item, language);
      return result.ok ? NextResponse.json(result.offer, { headers: noStore }) : failed(result.code);
    }
    const result = await promotionListing(id, language);
    return result.ok ? NextResponse.json(result.promotion, { headers: noStore }) : failed(result.code);
  });
}

// Changes the fields given.
export async function PUT(request: NextRequest, { params }: Context) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  if (!(await allowed(request, 'admin'))) return unauthorized();
  const { id } = await params;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await updatePromotion(id, body);
    return result.ok ? NextResponse.json(result.promotion, { headers: noStore }) : failed(result.code);
  });
}

// Switches the promotion on or off: {"active": true | false}.
export async function PATCH(request: NextRequest, { params }: Context) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  if (!(await allowed(request, 'admin'))) return unauthorized();
  const { id } = await params;
  const body = (await readBody(request)) as { active?: unknown } | null;
  return guarded(async () => {
    const result = await switchPromotion(id, body?.active);
    return result.ok ? NextResponse.json(result.promotion, { headers: noStore }) : failed(result.code);
  });
}

export async function DELETE(request: NextRequest, { params }: Context) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  if (!(await allowed(request, 'admin'))) return unauthorized();
  const { id } = await params;
  return guarded(async () => {
    const result = await removePromotion(id);
    return result.ok ? NextResponse.json({ ok: true }, { headers: noStore }) : failed(result.code);
  });
}
