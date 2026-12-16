// Member prices in the browser: the rules the server charges with (member-pricing's web entry), so a page shows the same price.
import {
  discountPercentFor as percentFor, isEligible as eligible, isFixedPrice as fixed, resolveItemPrice as resolve, type PricingRule as Rule,
} from '../../components/member-pricing/web/index.ts';

export type PricingRule = Rule;
export type PriceOption = { minutes: number | null; price: number };

export const memberPricesOffered = true;

// The price of one service at the requested length for a member with this rule (null: everyone else), or null when it is
// not sold at that length.
export function resolveItemPrice(rule: PricingRule | null, slug: string, categorySlug: string, options: readonly PriceOption[], minutes: number): { price: number; minutes: number } | null {
  return resolve(rule, slug, categorySlug, options, minutes);
}

export function isFixedPrice(rule: PricingRule | null, slug: string): boolean {
  return fixed(rule, slug);
}

export function discountPercentFor(rule: PricingRule | null, slug: string, categorySlug: string): number | null {
  return percentFor(rule, slug, categorySlug);
}

// Whether the member's rule gives this service a member price; every service for everyone else.
export function isEligible(rule: PricingRule | null, slug: string, categorySlug: string): boolean {
  return eligible(rule, slug, categorySlug);
}
