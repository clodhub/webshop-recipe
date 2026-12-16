// The shop's catalogue (shop-catalogue): the query over the catalogues scripts/build-content.ts builds from content/catalogue/.
import { createCatalogueQuery, type Catalogue } from '../../components/shop-catalogue/web/index.ts';
import { defaultLocale } from './language.ts';

export function catalogueQuery(catalogues: Record<string, Catalogue>) {
  return createCatalogueQuery(catalogues, { fallbackLanguage: defaultLocale });
}

export type { Catalogue };
