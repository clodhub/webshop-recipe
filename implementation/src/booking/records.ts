import type { Context, TransactionalState } from './state.ts';
import { failure } from './state.ts';
import { local, portable } from './values.ts';

export const BOOKING_RECORDS = 'booking-records';
type Doc = Record<string, any> & { _id: string };
type Index = { key: Record<string, 1 | -1>; unique?: boolean; sparse?: boolean };

function matches(doc: Doc, filter: Record<string, any>): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$or') return value.some((part: Record<string, any>) => matches(doc, part));
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('$in' in value) return value.$in.includes(doc[key]);
      if ('$lte' in value) return doc[key] <= value.$lte;
      if ('$exists' in value) return Object.hasOwn(doc, key) === value.$exists;
      throw new TypeError('Unsupported booking filter');
    }
    return doc[key] instanceof Date && value instanceof Date ? doc[key].getTime() === value.getTime() : doc[key] === value;
  });
}

export function bookingRecords(store: TransactionalState, context: Context, currency: string) {
  function collection(name: string) {
    if (!['reservations', 'reservationLocks'].includes(name)) throw new RangeError('Not a recipe booking collection');
    async function read() {
      const state = await store.read(context, BOOKING_RECORDS);
      return local(state?.collections?.[name]?.rows ?? []) as Doc[];
    }
    async function change(operation: string, payload: unknown, work: (rows: Doc[], indexes: Index[]) => unknown) {
      return store.change(context, BOOKING_RECORDS, operation, crypto.randomUUID(), portable(payload, currency), current => {
        const state = current ?? { format: 1, collections: {} };
        const entry = state.collections[name] ??= { rows: [], indexes: [] };
        const rows = local(entry.rows) as Doc[];
        const result = work(rows, entry.indexes);
        for (const index of entry.indexes.filter((index: Index) => index.unique)) {
          const seen = new Set();
          for (const row of rows) {
            const keys = Object.keys(index.key);
            if (index.sparse && keys.some(key => row[key] === undefined)) continue;
            const value = JSON.stringify(keys.map(key => row[key]));
            if (seen.has(value)) failure('duplicate-key', 'Duplicate booking value');
            seen.add(value);
          }
        }
        entry.rows = portable(rows, currency);
        return { state, result: portable(result, currency) };
      }).then(result => local(result));
    }
    return {
      async find(filter: Record<string, unknown>) { return (await read()).filter(row => matches(row, filter)); },
      async findOne(filter: Record<string, unknown>, _options?: unknown) { return (await read()).find(row => matches(row, filter)) ?? null; },
      insertOne(doc: Record<string, unknown>) {
        const row = { ...doc, _id: typeof doc._id === 'string' ? doc._id : crypto.randomUUID() } as Doc;
        return change('insert', { name, row }, rows => {
          if (rows.some(item => item._id === row._id)) failure('duplicate-key', 'Booking already exists');
          rows.push(row);
          return { insertedId: row._id };
        });
      },
      updateOne(filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $unset?: Record<string, unknown> }) {
        return change('update', { name, filter, update }, rows => {
          const row = rows.find(row => matches(row, filter));
          if (row) { Object.assign(row, update.$set); for (const key of Object.keys(update.$unset ?? {})) delete row[key]; }
          return { matchedCount: row ? 1 : 0 };
        });
      },
      findOneAndUpdate(filter: Record<string, unknown>, update: { $set?: Record<string, unknown>; $unset?: Record<string, unknown> },
        options: { returnDocument?: 'before' | 'after' } = {}) {
        return change('claim', { name, filter, update }, rows => {
          const row = rows.find(row => matches(row, filter));
          if (!row) return null;
          const before = structuredClone(row);
          Object.assign(row, update.$set);
          for (const key of Object.keys(update.$unset ?? {})) delete row[key];
          return options.returnDocument === 'before' ? before : row;
        });
      },
      deleteOne(filter: Record<string, unknown>) {
        return change('delete', { name, filter }, rows => {
          const index = rows.findIndex(row => matches(row, filter));
          if (index >= 0) rows.splice(index, 1);
          return { deletedCount: index >= 0 ? 1 : 0 };
        });
      },
      createIndexes(indexes: Index[]) {
        return change('indexes', { name, indexes }, (_rows, saved) => { saved.splice(0, saved.length, ...indexes); return null; });
      },
    };
  }
  return { collection };
}
