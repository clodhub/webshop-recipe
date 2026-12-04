import { NextResponse, type NextRequest } from 'next/server';
import { settings } from '@/config';
import { languageFor } from '@/features/language';
import { featuredPromotions, promotionsOffered } from '@/features/promotions';
import { guarded, noStore, notFound } from '../respond';

// The newest active promotions, as the home page shows them.
export async function GET(request: NextRequest) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  const language = languageFor(request.nextUrl.searchParams.get('language'));
  return guarded(async () => NextResponse.json({ promotions: await featuredPromotions(language) }, { headers: noStore }));
}
