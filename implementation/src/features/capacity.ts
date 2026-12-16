import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createTransactionalState } from '../../components/state/server/index.mjs';
import { createCapacityReservations } from '../../components/capacity/server/index.mjs';
import { bookingCapacity, checkCapacityDeployment } from '../booking/capacity.ts';

const KEY = Symbol.for('shop.appointment-capacity');
const context = { organisationId: 'application', actorId: 'booking-service', permissions: ['*'] };
const resourceId = 'appointment-room';

export async function appointmentCapacity() {
  const host = globalThis as unknown as Record<symbol, ReturnType<typeof open> | undefined>;
  return host[KEY] ??= Promise.resolve().then(open).catch((error) => { host[KEY] = undefined; throw error; });
}

async function open() {
  checkCapacityDeployment(process.env);
  const directory = join(process.cwd(), 'data');
  mkdirSync(directory, { recursive: true });
  const store = createTransactionalState({ path: join(directory, 'capacity.sqlite') });
  const service = createCapacityReservations({ store });
  try {
    try { await service.getResource(context, resourceId); }
    catch (error) {
      if ((error as { code?: string }).code !== 'not_found') throw error;
      await service.defineResource(context, 'appointment-resource', { id: resourceId, kind: 'interval', capacity: 1 });
    }
  } catch (error) {
    await store.close();
    throw error;
  }
  return bookingCapacity(service, context, resourceId);
}
