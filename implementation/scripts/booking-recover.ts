import { settings } from '../src/config.ts';

const secret = process.env.BOOKING_RECOVERY_SECRET ?? process.env.CRON_SECRET;
if (!secret || secret.length < 32) throw new Error('Booking recovery secret is required');
const response = await fetch(new URL('/api/internal/booking-recovery', settings.siteAddress), {
  method: 'POST', headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(55000),
});
if (!response.ok) throw new Error(`Booking recovery refused: ${response.status}`);
console.log(await response.text());
