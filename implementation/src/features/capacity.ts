import { createCapacityReservations } from '../../components/capacity/server/index.mjs';
import { bookingCapacity } from '../booking/capacity.ts';
import { durableBookingState } from './booking-state.ts';

const KEY = Symbol.for('shop.appointment-capacity');
const resourceId = 'appointment-room';

export async function appointmentCapacity() {
  const host = globalThis as unknown as Record<symbol, ReturnType<typeof open> | undefined>;
  return host[KEY] ??= Promise.resolve().then(open).catch((error) => { host[KEY] = undefined; throw error; });
}

async function open() {
  const { store, context } = await durableBookingState();
  const service = createCapacityReservations({ store });
  try { await service.getResource(context, resourceId); }
  catch (error) {
    if ((error as { code?: string }).code !== 'not_found') throw error;
    await service.defineResource(context, 'appointment-resource', { id: resourceId, kind: 'interval', capacity: 1 });
  }
  return bookingCapacity(service, context, resourceId);
}
