// The catalogue route of the shop API (com.clodhub/shop-catalogue-http): categories, items, their options and prices.
import type { Catalogue, CatalogueItem, ErrorCode } from '../shop-catalogue.ts';
import { guarded, refuser, requestedLanguage, tagged, type Messages, type MoneyOf } from './http.ts';

type Option = { label: string; minutes: number | null; price: number };
type Item = {
  slug: string; categorySlug: string; title: string; description: string; options: readonly Option[]; benefits: readonly string[];
  whatToExpect: string | null; recommendedFor: readonly string[]; aftercare: readonly string[]; icon: string | null; image: string | null;
};

export type ShopCatalogueServices = {
  categories(language: string): ReadonlyArray<{ slug: string; name: string; image: string | null; minPrice: number | null }>;
  category(slug: string, language: string): { items: readonly Item[] } | null;
  currency: string;
  // The items the shop also does at the customer's home, and those a gift card can be bought for.
  offers(language: string): { atHome: ReadonlySet<string>; asGift: ReadonlySet<string> };
  // An image's full address.
  address(path: string | null): string | null;
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

// GET /catalogue?language=, with an ETag.
export async function getCatalogue(request: Request, services: ShopCatalogueServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  return guarded('Catalogue', refuse, async () => {
    const money = (amount: number) => services.money(amount, language);
    const { atHome, asGift } = services.offers(language);
    const item = (entry: Item): CatalogueItem => ({
      slug: entry.slug, categorySlug: entry.categorySlug, title: entry.title, description: entry.description,
      options: entry.options.map((option) => ({ label: option.label, minutes: option.minutes, price: money(option.price) })),
      sections: { benefits: [...entry.benefits], whatToExpect: entry.whatToExpect, recommendedFor: [...entry.recommendedFor], aftercare: [...entry.aftercare] },
      icon: entry.icon, image: services.address(entry.image), atHome: atHome.has(entry.slug), asGift: asGift.has(entry.slug),
    });
    const answer: Catalogue = {
      language, currency: services.currency,
      categories: services.categories(language).map((summary) => ({
        slug: summary.slug, name: summary.name, image: services.address(summary.image),
        minPrice: summary.minPrice === null ? null : money(summary.minPrice),
        items: (services.category(summary.slug, language)?.items ?? []).map(item),
      })),
    };
    return tagged(request, answer);
  });
}
