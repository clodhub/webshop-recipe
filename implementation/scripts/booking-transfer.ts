import { readFileSync, writeFileSync } from 'node:fs';
import { durableBookingState } from '../src/features/booking-state.ts';
import { records } from '../src/features/records.ts';
import { currency } from '../src/features/money.ts';

if (process.env.BOOKING_MAINTENANCE !== '1') throw new Error('Pause all booking writers and schedulers with BOOKING_MAINTENANCE=1 before transfer');
const [action, file] = process.argv.slice(2);
const namespaces = ['capacity', 'booking-records', 'booking-requests', 'simulated-payments'];
function refuseNativeSecrets(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [key, item] of Object.entries(value)) {
    if (['clientSecret', 'ephemeralKey', 'client_secret', 'ephemeral_key'].includes(key)) {
      throw new Error('Booking transfers cannot contain native payment secrets');
    }
    refuseNativeSecrets(item);
  }
}
const state = await durableBookingState();
try {
  if (action === 'export' && file) {
    const snapshots = await Promise.all(namespaces.map(namespace => state.store.exportAll(state.context, namespace)));
    for (const snapshot of snapshots) refuseNativeSecrets(JSON.parse(snapshot));
    writeFileSync(file, JSON.stringify({ format: 1, organisationId: state.context.organisationId, currency, requiresQuiescence: true, snapshots }), { mode: 0o600, flag: 'wx' });
  } else if (action === 'import' && file) {
    const document = JSON.parse(readFileSync(file, 'utf8'));
    for (const snapshot of document.snapshots ?? []) refuseNativeSecrets(JSON.parse(snapshot));
    if (document.format !== 1 || document.organisationId !== state.context.organisationId || document.currency !== currency
      || document.snapshots?.length !== namespaces.length) {
      throw new Error('The transfer must contain all booking namespaces for this organisation');
    }
    for (const [index, namespace] of namespaces.entries()) await state.store.importAll(state.context, namespace, document.snapshots[index]);
  } else if (action === 'import-legacy-records') {
    const legacy = await (await records()).collection('reservations').find({});
    for (const row of legacy) {
      if (row.status === 'awaiting_payment') throw new Error('Resolve every legacy pending payment before migration');
    }
    const target = state.records.collection('reservations');
    for (const row of legacy) {
      if (await target.findOne({ _id: row._id })) continue;
      await target.insertOne(row);
    }
  } else throw new Error('Use booking-transfer.ts export FILE, import FILE or import-legacy-records');
} finally { await state.close(); }
