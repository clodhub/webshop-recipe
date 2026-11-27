// Stand-in for member prices when the design leaves out the member-pricing slot: no plans, no members, no member prices.
export type LocalText = Record<string, string>;
export type PriceSummary = {
  mode: 'discount' | 'custom' | 'mixed';
  discountPercent: number;
  allItems: boolean;
  scope: string[];
  lines: Array<{ name: string; minutes: number | null; price: string | null; discountPercent: number | null }>;
};
export type ItemPrice = { minutes: number; price: number; type?: 'discount' | 'fixed'; discountPercent?: number };
export type PricingRule = {
  mode: 'discount' | 'custom' | 'mixed';
  discountPercent: number;
  itemSlugs: string[];
  categorySlugs: string[];
  allItems: boolean;
  itemPricing?: Record<string, ItemPrice>;
};
export type Validity = { amount: number; unit: 'weeks' | 'months' | 'year' };
export type MemberStatus = 'active' | 'expired' | 'revoked';
export type AdminPlan = { id: string; title: LocalText; conditions: LocalText; rule: PricingRule; validity: Validity; active: boolean; memberCount: number; createdAt: string };
export type AdminMember = {
  code: string;
  planId: string;
  planTitle: LocalText | null;
  name: string;
  email: string;
  status: MemberStatus;
  language: string;
  rule: PricingRule;
  issuedAt: string;
  expiresAt: string;
};
export type MemberLimits = {
  minimumFixedPrice: number;
  maximumFixedPrice: number;
  fixedPriceStep: number;
  minimumMinutes: number;
  maximumMinutes: number;
  minutesStep: number;
  sessionMinutes: number;
};
export type SignUpState = 'pending_email' | 'pending_approval' | 'approved';
export type SignUpView = {
  state: SignUpState;
  name: string | null;
  email: string | null;
  expiresAt: string;
  plan: { title: string; conditions: string; summary: PriceSummary; validity: Validity } | null;
};
export type MemberValidation =
  | ({ valid: true; code: string; name: string; email: string; expiresAt: string; rule: PricingRule } & PricingRule)
  | { valid: false; reason: 'missing_code' | 'not_found' | 'revoked' | 'expired' };
export type PlanCode =
  | 'NOT_OFFERED' | 'NOT_FOUND' | 'INVALID_INPUT' | 'INVALID_TITLE' | 'INVALID_CONDITIONS' | 'INVALID_VALIDITY' | 'INVALID_MODE'
  | 'INVALID_DISCOUNT' | 'INVALID_SCOPE' | 'MISSING_ITEMS' | 'INVALID_ITEM_TYPE' | 'INVALID_MINUTES' | 'INVALID_PRICE' | 'MISSING_FIELDS';
export type PlanResult = { ok: true; plan: AdminPlan } | { ok: false; code: PlanCode };
export type MemberCode = 'NOT_OFFERED' | 'NOT_FOUND' | 'INACTIVE' | 'WRONG_STATE' | 'PLAN_NOT_FOUND' | 'INVALID_NAME' | 'INVALID_EMAIL' | 'EMAIL_FAILED';
// What callers of memberPricingService use (reservations prices bookings with these two), so they compile with this stand-in.
export type MemberPricingService = {
  activeRule(code: unknown): Promise<{ rule: PricingRule; voucher: { code: string; name: string; email: string } } | null>;
  resolveItemPrice(
    rule: PricingRule | null,
    slug: string,
    categorySlug: string,
    options: ReadonlyArray<{ minutes: number | null; price: number }>,
    minutes: number,
  ): { price: number; minutes: number } | null;
};

export const memberPricingOffered = false;

const off = { ok: false, code: 'NOT_OFFERED' } as const;

export async function memberPricingService(): Promise<MemberPricingService | null> {
  return null;
}

export function memberLimits(): MemberLimits {
  return { minimumFixedPrice: 500, maximumFixedPrice: 50000, fixedPriceStep: 500, minimumMinutes: 5, maximumMinutes: 180, minutesStep: 5, sessionMinutes: 15 };
}

export function priceSummary(rule: PricingRule, _language: string): PriceSummary {
  return { mode: rule.mode, discountPercent: rule.discountPercent, allItems: rule.allItems, scope: [], lines: [] };
}

export async function listPlans(): Promise<AdminPlan[]> {
  return [];
}

export async function savePlan(_planId: unknown, _body: unknown): Promise<PlanResult> {
  return off;
}

export async function removePlan(_planId: unknown): Promise<{ ok: true } | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' }> {
  return off;
}

export async function switchPlan(_planId: unknown, _active: unknown): Promise<PlanResult> {
  return off;
}

export async function openSignUp(_planId: unknown, _language: string): Promise<{ ok: true; sessionId: string; expiresAt: string; address: string } | { ok: false; code: MemberCode }> {
  return off;
}

export async function signUpView(_sessionId: unknown, _language: string): Promise<SignUpView | null> {
  return null;
}

export async function submitSignUp(_sessionId: unknown, _details: unknown): Promise<{ ok: true } | { ok: false; code: MemberCode }> {
  return off;
}

export async function approveSignUp(_sessionId: unknown): Promise<{ ok: true; code: string; name: string; email: string; emailSent: boolean } | { ok: false; code: MemberCode }> {
  return off;
}

export async function validateMemberCode(code: unknown): Promise<MemberValidation> {
  return { valid: false, reason: typeof code === 'string' && code.trim() ? 'not_found' : 'missing_code' };
}

export async function lookupMember(_code: unknown): Promise<AdminMember | null> {
  return null;
}

export async function membersOf(_email: unknown): Promise<AdminMember[]> {
  return [];
}

export async function planMembers(_planId: unknown): Promise<AdminMember[]> {
  return [];
}

export async function revokeMember(_code: unknown): Promise<{ ok: true; member: AdminMember } | { ok: false; code: MemberCode }> {
  return off;
}

export async function removeMember(_code: unknown): Promise<{ ok: true; email: string; emailSent: boolean } | { ok: false; code: MemberCode }> {
  return off;
}

export async function resendMember(_code: unknown, _email: unknown): Promise<{ ok: true; email: string } | { ok: false; code: MemberCode }> {
  return off;
}

export async function resendAllMembers(_planId: unknown): Promise<{ ok: true; sent: number; failed: number } | { ok: false; code: MemberCode }> {
  return off;
}
