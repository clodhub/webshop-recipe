// What every mounted shop API route gives its handler: the asked language, money in the shop's currency, the texts of
// refusals, and staff access by bearer token or cookie.
import { createTranslator } from 'next-intl';
import { messagesFor } from '@/i18n/request';
import { requestRole } from '@/features/access';
import { languageFor } from '@/features/language';
import { currency, price } from '@/features/money';
import type { Access, Messages, Money, Role, Values } from '@/api/v1/http';
import { textKey } from './error-texts';

type Tree = Record<string, unknown>;

export const language = (requested: string | null): string => languageFor(requested);

export const money = (amount: number, asked: string): Money => {
  if (!Number.isSafeInteger(amount)) throw new RangeError('Money requires exact minor units');
  return { value: { amountMinor: amount, currency }, amount, currency, text: price(amount, languageFor(asked)) };
};

export async function authorize(request: Request, role: Role): Promise<Access> {
  const held = await requestRole(request);
  if (held === null) return 'unauthorized';
  return role === 'admin' && held !== 'admin' ? 'forbidden' : 'allowed';
}

async function apiTexts(chosen: string): Promise<Tree> {
  try {
    return (await import(`../../../../../messages/${chosen}/api.json`)).default as Tree;
  } catch {
    return {};
  }
}

function merged(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] = value && typeof value === 'object' && current && typeof current === 'object' ? merged(current as Tree, value as Tree) : value;
  }
  return out;
}

// The website's texts and the shop API's own, English filling any gap; kept for the life of the server process.
const cache = new Map<string, Promise<Tree>>();
function textsIn(chosen: string): Promise<Tree> {
  let found = cache.get(chosen);
  if (!found) {
    found = (async () => merged(merged(await messagesFor(chosen), await apiTexts('en')), chosen === 'en' ? {} : await apiTexts(chosen)))();
    found.catch(() => cache.delete(chosen));
    cache.set(chosen, found);
  }
  return found;
}

const has = (tree: Tree, key: string) => typeof key.split('.').reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Tree)[part] : undefined), tree) === 'string';

// The refusal texts of one operation of the shop API.
export function errorTexts(operation: string): Messages {
  return async (code: string, asked: string, values?: Values) => {
    const chosen = languageFor(asked);
    const messages = await textsIn(chosen);
    const wanted = textKey(operation, code);
    const key = wanted && has(messages, wanted) ? wanted : 'GiftCards.errors.FAILED';
    const t = createTranslator({ locale: chosen, messages: messages as never });
    return (t as unknown as (key: string, values?: Values) => string)(key, values);
  };
}
