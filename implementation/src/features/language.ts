// The site's languages: the translations component's `languages` setting, with the application's default language.
import { languages as installedLanguages, parseLanguages, selectLanguage } from '../../components/translations/web/index.ts';
import { settings } from '../config.ts';

// Languages the storefront has text for (messages/<language>/).
export const KNOWN_LANGUAGES = ['en', 'es', 'fr', 'de'] as const;

const unrendered = /^\{\{[A-Za-z][A-Za-z0-9_.-]*\}\}$/.test(installedLanguages);
export const locales: string[] = parseLanguages(unrendered ? KNOWN_LANGUAGES.join(' ') : installedLanguages, [...KNOWN_LANGUAGES]);
export const defaultLocale: string = locales.includes(settings.defaultLanguage) ? settings.defaultLanguage : locales[0];

// The language to use for someone who asked for `requested` (an email recipient, a stored booking).
export function languageFor(requested: string | null | undefined): string {
  return selectLanguage(requested ?? defaultLocale, locales, defaultLocale);
}

// "/" for the default language, "/<language>" for the others: the site's "as-needed" prefix.
export function pathPrefix(language: string): string {
  return language === defaultLocale ? '' : `/${language}`;
}

// Text that the shop writes in several languages (content files): the language asked for, else the default, else any.
export function localised(text: Record<string, string> | undefined | null, language: string): string {
  if (!text) return '';
  return text[language] ?? text[defaultLocale] ?? Object.values(text)[0] ?? '';
}
