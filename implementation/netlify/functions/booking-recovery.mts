export default async function bookingRecovery() {
  const secret = process.env.BOOKING_RECOVERY_SECRET;
  const preview = process.env.BOOKING_PREVIEW === '1' || ['deploy-preview', 'branch-deploy'].includes(process.env.CONTEXT ?? '');
  const address = preview ? process.env.DEPLOY_URL : process.env.URL;
  if (!secret || secret.length < 32 || !address) throw new Error('Booking recovery environment is incomplete');
  const response = await fetch(new URL('/api/internal/booking-recovery', address), {
    method: 'POST', headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`Booking recovery refused: ${response.status}`);
}

export const config = { schedule: '*/5 * * * *' };
