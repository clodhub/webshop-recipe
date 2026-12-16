// Counts in fixed windows kept in the records store, so every server instance shares them. A request is counted before what
// it is limited for is done, so requests sent together cannot pass a limit between a check and its count. Keys are kept as
// digests: no address is stored.
import { createHash } from 'node:crypto';
import { records } from './records.ts';

export const LIMITS_COLLECTION = 'shopLimits';

type Counted = { _id: string; count: number; startedAt: Date; expiresAt: Date };
type Limits = {
  findOneAndUpdate(filter: Record<string, unknown>, update: { $inc: Record<string, number> }, options: { returnDocument: 'after' }): Promise<Counted | null>;
  updateOne(filter: Record<string, unknown>, update: { $set: Record<string, unknown> }, options: { upsert: boolean }): Promise<unknown>;
  createIndexes(indexes: Array<{ key: Record<string, 1 | -1>; expireAfterSeconds?: number }>): Promise<void>;
};
export type Window = { count: number; endsAt: Date };

const KEY = Symbol.for('shop.limits.indexed');
const isDuplicateKey = (error: unknown) => typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'duplicate-key';
const digest = (key: string) => createHash('sha256').update(key).digest('hex');

async function collection(): Promise<Limits> {
  const limits = (await records()).collection(LIMITS_COLLECTION) as unknown as Limits;
  const host = globalThis as unknown as Record<symbol, Promise<void> | undefined>;
  host[KEY] ??= limits.createIndexes([{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }]).catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  await host[KEY];
  return limits;
}

// One more for the key in its window of `seconds`, which starts with its first count: the count and when the window ends.
export async function count(key: string, seconds: number): Promise<Window> {
  const limits = await collection();
  const id = digest(key);
  const at = new Date();
  const live = { _id: id, expiresAt: { $gt: at } };
  const counted = await limits.findOneAndUpdate(live, { $inc: { count: 1 } }, { returnDocument: 'after' });
  if (counted) return { count: counted.count, endsAt: new Date(counted.expiresAt) };
  const fresh = { count: 1, startedAt: at, expiresAt: new Date(at.getTime() + seconds * 1000) };
  try {
    // Only an ended window is replaced: while another request opens this one, the insert meets its _id.
    await limits.updateOne({ _id: id, expiresAt: { $lte: at } }, { $set: fresh }, { upsert: true });
    return { count: 1, endsAt: fresh.expiresAt };
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const again = await limits.findOneAndUpdate(live, { $inc: { count: 1 } }, { returnDocument: 'after' });
    return again ? { count: again.count, endsAt: new Date(again.expiresAt) } : { count: 1, endsAt: fresh.expiresAt };
  }
}

// Takes back one count of the key, for a request that turned out not to be what the limit counts.
export async function uncount(key: string): Promise<void> {
  const limits = await collection();
  await limits.findOneAndUpdate({ _id: digest(key), expiresAt: { $gt: new Date() }, count: { $gt: 0 } }, { $inc: { count: -1 } }, { returnDocument: 'after' });
}

// The seconds to wait for a window that ends at `endsAt`; at least one.
export const secondsUntil = (endsAt: Date): number => Math.max(1, Math.ceil((endsAt.getTime() - Date.now()) / 1000));
