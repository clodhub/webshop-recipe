// The shop's records store, opened once per server process (the records slot: memory-records or mongodb-records).
import { openRecords, type Records } from '../../components/records/server/index.ts';

const KEY = Symbol.for('shop.records');

export function records(): Promise<Records> {
  const host = globalThis as unknown as Record<symbol, Promise<Records> | undefined>;
  host[KEY] ??= openRecords().catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

export type { Records };
