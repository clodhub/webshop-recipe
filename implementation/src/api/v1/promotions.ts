// The promotions route of the shop API (com.clodhub/promotions-http): the promotions on now, each pack priced per service
// and length.
import type { ErrorCode, Promotions } from '../promotions.ts';
import { guarded, json, refuser, requestedLanguage, type Messages, type MoneyOf } from './http.ts';

type Listing = {
  id: string; title: string; conditions: string; packSize: number; discountPercent: number; image: string | null;
  items: ReadonlyArray<{ slug: string; categorySlug: string; name: string; options: ReadonlyArray<{ label: string; minutes: number; single: number; pack: number }> }>;
};

export type PromotionsServices = {
  offered: boolean;
  // The active promotions, newest first, with each covered option's price for the pack's sessions bought singly and as the pack.
  active(language: string): Promise<readonly Listing[]>;
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

// GET /promotions?language=
export async function getPromotions(request: Request, services: PromotionsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Promotions', refuse, async () => {
    const money = (amount: number) => services.money(amount, language);
    const answer: Promotions = {
      promotions: (await services.active(language)).map((promotion) => ({
        id: promotion.id, title: promotion.title, conditions: promotion.conditions, packSize: promotion.packSize,
        discountPercent: promotion.discountPercent, image: promotion.image,
        items: promotion.items.map((item) => ({
          itemSlug: item.slug, categorySlug: item.categorySlug, name: item.name,
          options: item.options.map((option) => ({ label: option.label, minutes: option.minutes, single: money(option.single), pack: money(option.pack) })),
        })),
      })),
    };
    return json(answer);
  });
}
