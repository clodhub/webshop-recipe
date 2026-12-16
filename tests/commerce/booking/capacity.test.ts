import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTransactionalState } from '../../../implementation/components/state/server/index.mjs';
import { createCapacityReservations } from '../../../implementation/components/capacity/server/index.mjs';
import { bookingCapacity, checkCapacityDeployment } from '../../../implementation/src/booking/capacity.ts';
import { createReservations } from '../../../implementation/src/booking/index.ts';
import { unconfiguredPayments } from '../../../implementation/src/booking/no-payments.ts';
import { createDoubles, request, URLS } from './fixtures/doubles.ts';

const context = { organisationId: 'example', actorId: 'booking-service', permissions: ['*'] };

test('zero-deposit bookings do not require a payment provider', async () => {
  const fixture = createDoubles({ policy: { depositPercent: 0 } });
  const payments = unconfiguredPayments('EUR');
  const workflow = createReservations({ ...fixture.deps, payments } as never);
  assert.equal((await workflow.reserve(request(), URLS)).ok, true);
  assert.equal((await payments.createCheckout()).code, 'NOT_CONFIGURED');
  assert.equal((await payments.createSheetPayment()).code, 'NOT_CONFIGURED');
  assert.equal((await payments.refund()).code, 'NOT_CONFIGURED');
});

test('hosted workers cannot silently use separate local capacity files', () => {
  assert.throws(() => checkCapacityDeployment({ VERCEL: '1' }), /shared durable/);
  assert.throws(() => checkCapacityDeployment({ NETLIFY: 'true' }), /shared durable/);
  assert.doesNotThrow(() => checkCapacityDeployment({}));
});

test('independent booking workers cannot acquire the same appointment', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'booking-capacity-'));
  const path = join(directory, 'capacity.sqlite');
  const stores = [createTransactionalState({ path }), createTransactionalState({ path })];
  try {
    const fixtures = [createDoubles({ policy: { depositPercent: 0 } }), createDoubles({ policy: { depositPercent: 0 } })];
    const allocators = stores.map((store, index) => createCapacityReservations({ store, now: () => fixtures[index].now().toISOString() }));
    await allocators[0].defineResource(context, 'resource', { id: 'room', kind: 'interval', capacity: 1 });
    const workflows = fixtures.map((fixture, index) => createReservations({
      ...fixture.deps, capacity: bookingCapacity(allocators[index], context, 'room'),
    } as never));
    const results = await Promise.all(workflows.map(workflow => workflow.reserve(request(), URLS)));
    assert.equal(results.filter(result => result.ok).length, 1);
    assert.equal(results.filter(result => !result.ok && result.code === 'SLOT_TAKEN').length, 1);
    const allocations = await allocators[1].list(context);
    assert.equal(allocations.filter(allocation => allocation.status === 'confirmed').length, 1);
    const winner = results.findIndex(result => result.ok);
    const result = results[winner];
    assert.ok(result.ok && result.kind === 'confirmed');
    await workflows[winner].cancel(result.token);
    assert.equal((await allocators[0].get(context, allocations[0].id)).status, 'released');
    assert.equal((await workflows[1 - winner].reserve(request(), URLS)).ok, true);
  } finally {
    for (const store of stores) await store.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('capacity outage refuses booking before storing or requesting payment', async () => {
  const fixture = createDoubles();
  const workflow = createReservations({ ...fixture.deps, capacity: {
    ...fixture.deps.capacity, hold: async () => { throw Object.assign(new Error('Unavailable'), { code: 'unavailable' }); },
  } } as never);
  const saved = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await workflow.reserve(request(), URLS), { ok: false, code: 'CAPACITY_UNAVAILABLE', status: 500 });
  } finally { console.error = saved; }
  assert.equal((await fixture.store.collection('reservations').find({})).length, 0);
  assert.equal(fixture.payments.requests.length, 0);
});

test('a late native payment cannot confirm expired capacity', async () => {
  const fixture = createDoubles();
  const store = createTransactionalState({ path: ':memory:' });
  try {
    const service = createCapacityReservations({ store, now: () => fixture.now().toISOString() });
    await service.defineResource(context, 'resource', { id: 'room', kind: 'interval', capacity: 1 });
    const workflow = createReservations({ ...fixture.deps, capacity: bookingCapacity(service, context, 'room') } as never);
    const result = await workflow.reserve(request(), { kind: 'sheet', ephemeralKeyVersion: '2020-08-27' });
    assert.ok(result.ok && result.kind === 'sheet');
    fixture.advance(35);
    assert.deepEqual(await workflow.confirmPayment(fixture.payments.simulated.complete(result.sheet.id) as never),
      { outcome: 'cancelled', reason: 'slot_lost', refund: 'refunded' });
    assert.equal((await service.list(context))[0].status, 'released');
  } finally { await store.close(); }
});
