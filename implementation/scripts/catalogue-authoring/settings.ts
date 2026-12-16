export type CatalogueSettings = { fileLanguage: string };
export const DEFAULT_SETTINGS: CatalogueSettings = { fileLanguage: 'en' };

export function settingsFrom(raw: { fileLanguage?: unknown }): CatalogueSettings {
  const fileLanguage = raw.fileLanguage ?? DEFAULT_SETTINGS.fileLanguage;
  if (typeof fileLanguage !== 'string' || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(fileLanguage)) throw new RangeError('fileLanguage is a lower-case language tag');
  return { fileLanguage };
}

export const installedSettings = (): CatalogueSettings => ({ ...DEFAULT_SETTINGS });
