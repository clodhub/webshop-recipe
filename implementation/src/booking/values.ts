import { addMoney, moneyValue, scaleMoney, validateMoney } from '../../components/money-values/server/index.ts';
export { moneyValue, validateMoney };

export type MoneyValue = { amountMinor: number; currency: string };
export function stableJson(value: any): string {
  if (value === undefined) throw new TypeError('Undefined is not a JSON value');
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
}
const amounts = new Set(['total', 'deposit', 'balance', 'calloutFee', 'giftCardValue', 'price', 'listPrice', 'amountTotal', 'amount', 'settledAmount']);
const instants = new Set(['startsAt', 'endsAt', 'createdAt', 'paidAt', 'cancelledAt', 'refundedAt', 'expiresAt', 'startedAt', 'paymentStartedAt', 'paymentExpiresAt']);

export function instant(value: Date | string): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new RangeError('Invalid instant');
  const canonical = parsed.toISOString();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(canonical)) throw new RangeError('Instant is outside the canonical range');
  if (typeof value === 'string' && value !== canonical) throw new RangeError('An instant must be canonical');
  return canonical;
}

export function sumMoney(amounts: number[], currency: string): number {
  return amounts.reduce((sum, amount) => addMoney(sum, moneyValue(amount, currency)), moneyValue(0, currency)).amountMinor;
}

export function depositAmounts(total: number, credit: number, percent: number, currency: string) {
  const payable = Math.max(0, sumMoney([total, -credit], currency));
  const deposit = scaleMoney(moneyValue(payable, currency), percent, 100).amountMinor;
  return { deposit, balance: sumMoney([payable, -deposit], currency) };
}

export function portable(value: unknown, currency: string, key = ''): any {
  if (value === undefined) throw new TypeError('Undefined is not a portable value');
  if (value instanceof Date) return instant(value);
  if (typeof value === 'number' && amounts.has(key)) return moneyValue(value, currency);
  if (Array.isArray(value)) return value.map(item => portable(item, currency));
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    const scope = typeof object.currency === 'string' ? object.currency : currency;
    return Object.fromEntries(Object.entries(object).filter(([name, item]) => item !== undefined
      && !['clientSecret', 'ephemeralKey', 'client_secret', 'ephemeral_key'].includes(name))
      .map(([name, item]) => [name, portable(item, scope, name)]));
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError('Invalid portable number');
  return value;
}

export function local(value: any, key = '', currency?: string): any {
  if (['paymentRequest', 'paymentSummary', 'refundRequest', 'payment', 'summary', 'calendarIntent'].includes(key)) return structuredClone(value);
  if (value && typeof value === 'object' && amounts.has(key) && Object.hasOwn(value, 'amountMinor')) {
    const money = validateMoney(value);
    if (currency && money.currency !== currency) throw new RangeError('Stored money currencies do not match');
    return money.amountMinor;
  }
  if (typeof value === 'string' && instants.has(key)) return new Date(instant(value));
  if (Array.isArray(value)) return value.map(item => local(item, '', currency));
  if (value && typeof value === 'object') {
    const scope = typeof value.currency === 'string' ? value.currency : currency;
    return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, local(item, name, scope)]));
  }
  return value;
}
