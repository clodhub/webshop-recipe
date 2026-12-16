import { createHash } from 'node:crypto';
import type { Context, TransactionalState } from './state.ts';
import { failure } from './state.ts';
import { local, portable } from './values.ts';
import type { PaymentChoice, Reservation, ReserveResult, StoredReserveResult } from './types.ts';

export const BOOKING_REQUESTS = 'booking-requests';
export type BookingCommand = {
  requestKey: string; startedAt: Date; bookingId: string; cancelToken: string; ownerCancelToken: string;
  payload: { input: Record<string, unknown>; payment: PaymentChoice };
  plan: Reservation | null; result: StoredReserveResult | null;
};
const canonical = (value: any): string => JSON.stringify(value && typeof value === 'object'
  ? Array.isArray(value) ? value.map(item => JSON.parse(canonical(item)))
    : Object.fromEntries(Object.keys(value).sort().map(key => [key, JSON.parse(canonical(value[key]))])) : value);

export function bookingJournal(store: TransactionalState, context: Context, currency: string) {
  const change = (operation: string, key: string, payload: unknown, action: (commands: any[]) => any) =>
    store.change(context, BOOKING_REQUESTS, operation, key, portable(payload, currency), current => {
      const state = current ?? { format: 1, commands: [] };
      return { state, result: action(state.commands) };
    }).then(result => local(result));
  return {
    async has(requestKey: unknown): Promise<boolean> {
      if (typeof requestKey !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(requestKey)) return false;
      const state = await store.read(context, BOOKING_REQUESTS);
      return Boolean(state?.commands.some((row: any) => row.requestKey === requestKey));
    },
    async begin(requestKey: unknown, payload: BookingCommand['payload']): Promise<BookingCommand> {
      if (typeof requestKey !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(requestKey)) failure('invalid_input', 'A stable booking request key is required');
      const body = portable(payload, currency);
      if (Buffer.byteLength(JSON.stringify(body)) > 32768) failure('invalid_input', 'Booking request is too large');
      const fingerprint = createHash('sha256').update(canonical(body)).digest('hex');
      await change('begin', requestKey as string, body, commands => {
        const previous = commands.find(row => row.requestKey === requestKey);
        if (previous) {
          if (previous.fingerprint !== fingerprint) failure('conflict', 'Booking request key was reused with different fields');
          return previous;
        }
        const command = { requestKey, fingerprint, startedAt: new Date().toISOString(), bookingId: crypto.randomUUID(),
          cancelToken: crypto.randomUUID(), ownerCancelToken: crypto.randomUUID(), payload: body, plan: null, result: null };
        commands.push(command);
        return command;
      });
      const state = await store.read(context, BOOKING_REQUESTS);
      return local(state.commands.find((row: any) => row.requestKey === requestKey));
    },
    async prepare(command: BookingCommand, plan: Reservation): Promise<Reservation> {
      return change('prepare', command.requestKey, { bookingId: command.bookingId }, commands => {
        const row = commands.find(row => row.requestKey === command.requestKey);
        row.plan ??= portable(plan, currency);
        return row.plan;
      });
    },
    async complete(command: BookingCommand, result: ReserveResult): Promise<StoredReserveResult> {
      return change('complete', command.requestKey, { bookingId: command.bookingId }, commands => {
        const row = commands.find(row => row.requestKey === command.requestKey);
        row.result ??= portable(result, currency);
        return row.result;
      });
    },
    async pending(limit = 50): Promise<BookingCommand[]> {
      const state = await store.read(context, BOOKING_REQUESTS);
      return local((state?.commands ?? []).filter((row: any) => row.result === null).slice(0, limit));
    },
    async acquire(command: BookingCommand, owner: string): Promise<boolean> {
      const at = new Date();
      return change('acquire', crypto.randomUUID(), { requestKey: command.requestKey, owner }, commands => {
        const row = commands.find(row => row.requestKey === command.requestKey);
        if (row.lease && row.lease.expiresAt > at.toISOString()) return false;
        row.lease = { owner, expiresAt: new Date(at.getTime() + 120000).toISOString() };
        return true;
      });
    },
    async release(command: BookingCommand, owner: string): Promise<void> {
      await change('release', crypto.randomUUID(), { requestKey: command.requestKey, owner }, commands => {
        const row = commands.find(row => row.requestKey === command.requestKey);
        if (row.lease?.owner === owner) row.lease = null;
        return null;
      });
    },
  };
}
