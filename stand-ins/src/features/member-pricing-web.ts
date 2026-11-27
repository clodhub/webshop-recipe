// Stand-in for member prices in the browser when the design leaves out the member-pricing slot: catalogue prices unchanged.
export type PricingRule = {
  mode: 'discount' | 'custom' | 'mixed';
  discountPercent: number;
  itemSlugs: string[];
  categorySlugs: string[];
  allItems: boolean;
  itemPricing?: Record<string, { minutes: number; price: number; type?: 'discount' | 'fixed'; discountPercent?: number }>;
};
export type PriceOption = { minutes: number | null; price: number };

export const memberPricesOffered = false;

export function resolveItemPrice(_rule: PricingRule | null, _slug: string, _categorySlug: string, options: readonly PriceOption[], minutes: number): { price: number; minutes: number } | null {
  const option = options.find((entry) => entry.minutes !== null && entry.minutes === minutes);
  return option ? { price: option.price, minutes } : null;
}

export function isFixedPrice(_rule: PricingRule | null, _slug: string): boolean {
  return false;
}

export function discountPercentFor(_rule: PricingRule | null, _slug: string, _categorySlug: string): number | null {
  return null;
}

export function isEligible(_rule: PricingRule | null, _slug: string, _categorySlug: string): boolean {
  return true;
}
