import { defineRouting } from 'next-intl/routing';
import { defaultLocale, locales } from '../features/language.ts';

export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: 'as-needed',
});
