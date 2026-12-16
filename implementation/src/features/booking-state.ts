import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createTransactionalState } from '../../components/state/server/index.mjs';
import type { Context, TransactionalState } from '../booking/state.ts';
import { bookingRecords } from '../booking/records.ts';
import { bookingJournal } from '../booking/journal.ts';
import { checkCapacityDeployment } from '../booking/capacity.ts';
import { settings } from '../config.ts';
import { currency } from './money.ts';
import { onHostingProvider } from './host.ts';
import { isPreviewDeployment } from '../deployment.ts';

const KEY = Symbol.for('shop.booking-state');

function identifier(value: string | undefined, name: string): string {
  const text = value?.trim() ?? '';
  if (!text || text.length > 100 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(text)) {
    throw new Error(`${name} must identify this installation in 1 to 100 characters`);
  }
  return text;
}

function installationScope(hosted: boolean, postgres: boolean): string {
  const organisation = identifier(process.env.BOOKING_ORGANISATION_ID || (!hosted && !postgres ? 'application' : undefined),
    'BOOKING_ORGANISATION_ID');
  const preview = isPreviewDeployment();
  if (!hosted && !postgres && !preview && !process.env.BOOKING_INSTALLATION_ID) return organisation;
  const name = preview ? 'BOOKING_PREVIEW_INSTALLATION_ID' : 'BOOKING_INSTALLATION_ID';
  const installation = identifier(process.env[name], name);
  const deployment = preview ? process.env.DEPLOY_ID ?? process.env.VERCEL_URL ?? '' : '';
  const scope = JSON.stringify([organisation, installation, preview ? 'preview' : 'installation', deployment]);
  return 'booking-' + createHash('sha256').update(scope).digest('hex');
}

function verifiedPostgresAddress(value: string): string {
  let address: URL;
  try { address = new URL(value); }
  catch { throw new Error('CLOD_POSTGRES_URL must be a PostgreSQL connection address'); }
  if (!['postgres:', 'postgresql:'].includes(address.protocol) || !address.hostname
    || address.searchParams.has('host') || address.searchParams.has('hostaddr') || address.searchParams.has('ssl')) {
    throw new Error('PostgreSQL requires a network address and sslmode=verify-full');
  }
  if (address.searchParams.getAll('sslmode').some(mode => mode !== 'verify-full')
    || process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0'
    || process.env.PGSSLMODE && process.env.PGSSLMODE !== 'verify-full') {
    throw new Error('PostgreSQL encryption and certificate verification cannot be disabled');
  }
  address.searchParams.set('sslmode', 'verify-full');
  return address.toString();
}

export function durableBookingState() {
  const host = globalThis as unknown as Record<symbol, ReturnType<typeof open> | undefined>;
  return host[KEY] ??= open().catch(error => { host[KEY] = undefined; throw error; });
}

async function open() {
  const hosted = onHostingProvider || Boolean(process.env.VERCEL || process.env.NETLIFY) || isPreviewDeployment();
  checkCapacityDeployment(process.env, hosted);
  const driver = hosted ? 'postgres' : settings.bookingState;
  if (driver === 'postgres' && !process.env.CLOD_POSTGRES_URL) throw new Error('CLOD_POSTGRES_URL is required for booking');
  const organisationId = installationScope(hosted, driver === 'postgres');
  const context: Context = { organisationId, actorId: 'booking-service', permissions: ['*'] };
  const directory = join(process.cwd(), 'data');
  if (driver === 'sqlite') mkdirSync(directory, { recursive: true });
  let store: TransactionalState;
  if (driver === 'postgres') {
    store = await createTransactionalState({ connectionString: verifiedPostgresAddress(process.env.CLOD_POSTGRES_URL!) }) as TransactionalState;
  } else store = await createTransactionalState({ path: join(directory, 'capacity.sqlite') }) as TransactionalState;
  try {
    await store.change(context, 'booking-configuration', 'initialise', 'application', { currency }, current => ({
      state: current ?? { format: 1, currency }, result: { currency },
    }));
  } catch (error) { await store.close(); throw error; }
  return { store, context, records: bookingRecords(store, context, currency), journal: bookingJournal(store, context, currency),
    async close() { await store.close(); } };
}
