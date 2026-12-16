// The services of the catalogue route (shop-catalogue).
import { settings } from '@/config';
import { catalogue } from '@/content';
import { giftCardChoices, giftCardsOffered } from '@/features/gift-cards';
import { homeVisitTerms } from '@/features/home-visits';
import { currency } from '@/features/money';
import type { ShopCatalogueServices } from '@/api/v1/shop-catalogue';
import { errorTexts, language, money } from './common';

const site = settings.siteAddress;

const address = (path: string | null | undefined) => (path ? new URL(path, `${site}/`).toString() : null);

export function catalogueServices(operation: string): ShopCatalogueServices {
  return {
    categories: (asked) => catalogue.categories(asked),
    category: (slug, asked) => catalogue.category(slug, asked),
    currency,
    offers(asked) {
      const terms = settings.booking ? homeVisitTerms() : null;
      const gifts = settings.giftCards && giftCardsOffered ? giftCardChoices(asked).items.map((item) => item.slug) : [];
      return { atHome: new Set(terms?.eligibleSlugs ?? []), asGift: new Set(gifts) };
    },
    address, money, language, messages: errorTexts(operation),
  };
}
