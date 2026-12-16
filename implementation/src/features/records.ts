// The shop's records store, opened once per server process (the records slot: memory-records or mongodb-records).
import { installedSettings, openRecords, type Records } from '../../components/records/server/index.ts';
import { isPreviewDeployment, previewRecordsConfiguration } from '../deployment.ts';

const KEY = Symbol.for('shop.records');

function options() {
  if (!isPreviewDeployment()) return undefined;
  const configured: Record<string, unknown> = { ...installedSettings() };
  if (typeof configured.uriVariable !== 'string' || typeof configured.database !== 'string') {
    throw new Error('Previews require the shared MongoDB records provider');
  }
  const preview = previewRecordsConfiguration(configured.database, process.env[configured.uriVariable]);
  return { env: { [configured.uriVariable]: preview.uri }, settings: { database: preview.database } };
}

export function recordsProblems(): string[] {
  try { options(); return []; }
  catch (error) { return [error instanceof Error ? error.message : 'Preview records configuration is invalid']; }
}

export function records(): Promise<Records> {
  const host = globalThis as unknown as Record<symbol, Promise<Records> | undefined>;
  host[KEY] ??= openRecords(options()).catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

export type { Records };
