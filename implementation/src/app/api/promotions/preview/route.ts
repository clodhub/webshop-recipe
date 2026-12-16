import { NextResponse, type NextRequest } from 'next/server';
import { settings } from '@/config';
import { allowed } from '@/features/access';
import { languageFor } from '@/features/language';
import { previewPack, promotionsOffered } from '@/features/promotions';
import { noStore, notFound, readBody, unauthorized } from '../respond';

// The owner's form, priced before it is saved: how many services it covers and the packs of the first one.
export async function POST(request: NextRequest) {
  if (!promotionsOffered || !settings.promotions) return notFound();
  if (!(await allowed(request, 'admin'))) return unauthorized();
  const body = await readBody(request);
  return NextResponse.json({ preview: previewPack(body, languageFor(request.nextUrl.searchParams.get('language'))) }, { headers: noStore });
}
