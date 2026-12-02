import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing.ts';

// The text of each part of the site is in its own file, messages/<language>/<area>.json; English fills any gap.
export const MESSAGE_AREAS = ['common', 'home', 'catalogue', 'pages', 'booking', 'gifts', 'promotions', 'members', 'admin', 'outbox', 'files', 'email'] as const;

type Messages = Record<string, Record<string, unknown>>;

async function area(language: string, name: string): Promise<Messages> {
  try {
    return (await import(`../../messages/${language}/${name}.json`)).default as Messages;
  } catch {
    return {};
  }
}

function merge(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] =
      value && typeof value === 'object' && !Array.isArray(value) && current && typeof current === 'object' && !Array.isArray(current)
        ? merge(current as Record<string, unknown>, value as Record<string, unknown>)
        : value;
  }
  return out;
}

export async function messagesFor(language: string): Promise<Messages> {
  let messages: Record<string, unknown> = {};
  for (const name of MESSAGE_AREAS) {
    const english = await area('en', name);
    messages = merge(messages, language === 'en' ? english : merge(english, await area(language, name)));
  }
  return messages as Messages;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return { locale, messages: await messagesFor(locale) };
});
