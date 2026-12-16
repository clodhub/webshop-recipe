import { timingSafeEqual } from 'node:crypto';
import { recoverBookings } from '@/features/booking';
import { recoverGiftPurchases } from '@/features/gift-cards';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function recover(request: Request) {
  const secret = process.env.BOOKING_RECOVERY_SECRET ?? process.env.CRON_SECRET;
  const authorization = request.headers.get('Authorization') ?? '';
  const expected = `Bearer ${secret ?? ''}`;
  if (!secret || secret.length < 32) return Response.json({ error: 'NOT_CONFIGURED' }, { status: 503 });
  if (Buffer.byteLength(authorization) !== Buffer.byteLength(expected)
    || !timingSafeEqual(Buffer.from(authorization), Buffer.from(expected))) return Response.json({ error: 'UNAUTHORISED' }, { status: 401 });
  try {
    const [bookings, gifts] = await Promise.all([recoverBookings(), recoverGiftPurchases()]);
    return Response.json({ ...bookings, gifts }, { headers: { 'Cache-Control': 'no-store' } });
  }
  catch { return Response.json({ error: 'RECOVERY_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}

export const GET = recover;
export const POST = recover;
