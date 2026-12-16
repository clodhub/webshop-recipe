import type { NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { languageFor } from '@/features/language';
import { openSignUp } from '@/features/member-pricing';
import { failed, guarded, json, readBody, refused } from '../respond';

// Staff open a sign-up for an active plan: {"planId", "language"}. The answer has the sign-up page's address and a QR
// code of it, to show the person.
export async function POST(request: NextRequest) {
  const refusal = await refused(request, 'admin');
  if (refusal) return refusal;
  const body = await readBody(request);
  return guarded(async () => {
    const result = await openSignUp(body.planId, languageFor(typeof body.language === 'string' ? body.language : null));
    if (!result.ok) return failed(result.code);
    const qr = await QRCode.toDataURL(result.address, { width: 256, margin: 2 });
    return json({ sessionId: result.sessionId, address: result.address, expiresAt: result.expiresAt, qr }, 201);
  });
}
