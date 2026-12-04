// The member routes of the shop API (com.clodhub/member-pricing-http): a member code and the prices it gives, for its holder
// and for the staff desk.
import type { ErrorCode, Member, MemberPlan, MemberPrice, StaffMember } from '../member-pricing.ts';
import { guarded, iso, json, pathParameters, refuser, requestedLanguage, staffOnly, type Authorize, type Messages, type MoneyOf } from './http.ts';

type LocalText = Record<string, string>;
type Rule = {
  mode: 'discount' | 'custom' | 'mixed'; discountPercent: number; itemSlugs: readonly string[]; categorySlugs: readonly string[]; allItems: boolean;
  itemPricing?: Record<string, { minutes: number; price: number; type?: 'discount' | 'fixed'; discountPercent?: number }>;
};
// A member as the shop's desk sees it.
export type StoredMember = {
  code: string; planId: string; planTitle: LocalText | null; name: string; email: string; status: 'active' | 'expired' | 'revoked'; language: string;
  rule: Rule; issuedAt: string; expiresAt: string;
};

export type MemberPricingServices = {
  offered: boolean;
  lookup(code: string): Promise<StoredMember | null>;
  itemName(itemSlug: string, language: string): string;
  categoryName(categorySlug: string, language: string): string;
  // Text the shop wrote in several languages, in the language asked for.
  localised(text: LocalText | null, language: string): string;
  authorize: Authorize;
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

function planOf(member: StoredMember, services: MemberPricingServices, language: string): MemberPlan {
  const { rule } = member;
  const prices: MemberPrice[] = Object.entries(rule.itemPricing ?? {}).map(([itemSlug, entry]) =>
    entry.type === 'discount'
      ? { kind: 'discount', itemSlug, name: services.itemName(itemSlug, language), discountPercent: entry.discountPercent ?? 0 }
      : { kind: 'fixed', itemSlug, name: services.itemName(itemSlug, language), minutes: entry.minutes, price: services.money(entry.price, language) });
  return {
    title: member.planTitle ? services.localised(member.planTitle, language) : null, mode: rule.mode,
    discountPercent: rule.mode === 'custom' ? 0 : rule.discountPercent ?? 0, allItems: rule.allItems,
    categories: rule.allItems ? [] : rule.categorySlugs.map((slug) => services.categoryName(slug, language)),
    items: rule.allItems ? [] : rule.itemSlugs.map((slug) => services.itemName(slug, language)), prices,
  };
}

// A member code as GET /members/{code} answers it, to anyone who holds the code: never the member's name or email address. The
// wallet keeps the same answer.
export const memberView = (member: StoredMember, services: MemberPricingServices, language: string): Member => ({
  code: member.code, status: member.status, expiresAt: iso(member.expiresAt), plan: planOf(member, services, language),
});

async function found(request: Request, services: MemberPricingServices, template: string): Promise<StoredMember | null> {
  const code = (pathParameters(request, template)?.code ?? '').trim();
  return code && code.length <= 64 ? services.lookup(code) : null;
}

// GET /members/{code}: the member code as its holder sees it.
export async function getMember(request: Request, services: MemberPricingServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  return guarded('Member lookup', refuse, async () => {
    const member = await found(request, services, '/members/{code}');
    return member ? json(memberView(member, services, language)) : refuse(404, 'NOT_FOUND');
  });
}

// GET /staff/members/{code}
export async function getDeskMember(request: Request, services: MemberPricingServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const denied = await staffOnly(request, services.authorize, 'staff', refuse);
  if (denied) return denied;
  return guarded('Member desk lookup', refuse, async () => {
    const member = await found(request, services, '/staff/members/{code}');
    if (!member) return refuse(404, 'NOT_FOUND');
    const { code, status, expiresAt, plan } = memberView(member, services, language);
    const answer: StaffMember = { code, status, name: member.name, expiresAt, plan, email: member.email, language: member.language, planId: member.planId, issuedAt: iso(member.issuedAt) };
    return json(answer);
  });
}
