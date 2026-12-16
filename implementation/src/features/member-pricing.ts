// Member prices (the member-pricing slot): plans, sign-up by a shared link that staff approve, member codes, and their emails.
import { createMemberPricing, installedSettings } from '../../components/member-pricing/server/index.ts';
import { settings } from '../config.ts';
import { catalogue } from '../content/index.ts';
import { memberBusinessCopy, memberRemovalEmail, memberVoucherEmail, type EmailContent, type PriceSummary as Summary } from '../emails/member-pricing.ts';
import { voucherCodes } from './codes.ts';
import { defaultLocale, languageFor, localised, pathPrefix } from './language.ts';
import { businessAddress, sendMail } from './mail.ts';
import { price } from './money.ts';
import { records } from './records.ts';

export type LocalText = Record<string, string>;
export type PriceSummary = Summary;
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
  | ({ valid: true; code: string; expiresAt: string; rule: PricingRule } & PricingRule)
  | { valid: false; reason: 'missing_code' | 'not_found' | 'revoked' | 'expired' };
export type PlanCode =
  | 'NOT_OFFERED' | 'NOT_FOUND' | 'INVALID_INPUT' | 'INVALID_TITLE' | 'INVALID_CONDITIONS' | 'INVALID_VALIDITY' | 'INVALID_MODE'
  | 'INVALID_DISCOUNT' | 'INVALID_SCOPE' | 'MISSING_ITEMS' | 'INVALID_ITEM_TYPE' | 'INVALID_MINUTES' | 'INVALID_PRICE' | 'MISSING_FIELDS';
export type PlanResult = { ok: true; plan: AdminPlan } | { ok: false; code: PlanCode };
export type MemberCode = 'NOT_OFFERED' | 'NOT_FOUND' | 'INACTIVE' | 'WRONG_STATE' | 'PLAN_NOT_FOUND' | 'INVALID_NAME' | 'INVALID_EMAIL' | 'EMAIL_FAILED';

export const memberPricingOffered = true;

type Service = ReturnType<typeof createMemberPricing>;
export type MemberPricingService = Service;
type Plan = NonNullable<Awaited<ReturnType<Service['plan']>>>;
type Voucher = NonNullable<Awaited<ReturnType<Service['lookup']>>>;
const KEY = Symbol.for('shop.member-pricing');

function service(): Promise<Service> {
  const host = globalThis as unknown as Record<symbol, Promise<Service> | undefined>;
  host[KEY] ??= (async () => {
    const members = createMemberPricing({ records: await records(), codes: voucherCodes() });
    await members.ensureIndexes();
    return members;
  })().catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

// The service reservations prices bookings with; null when the shop has no member prices.
export async function memberPricingService(): Promise<MemberPricingService | null> {
  return settings.memberPricing ? service() : null;
}

const off = { ok: false, code: 'NOT_OFFERED' } as const;

export function memberLimits(): MemberLimits {
  return installedSettings();
}

function planView(plan: Plan, memberCount: number): AdminPlan {
  return {
    id: plan._id, title: plan.title, conditions: plan.conditions, rule: plan.rule, validity: plan.validity, active: plan.active, memberCount,
    createdAt: plan.createdAt.toISOString(),
  };
}

function memberView(voucher: Voucher, plan: Plan | null): AdminMember {
  return {
    code: voucher.code, planId: voucher.planId, planTitle: plan ? plan.title : null, name: voucher.name, email: voucher.email, status: voucher.status,
    language: voucher.language, rule: voucher.rule, issuedAt: voucher.issuedAt.toISOString(), expiresAt: voucher.expiresAt.toISOString(),
  };
}

// A rule in words and prices of one language.
export function priceSummary(rule: PricingRule, language: string): PriceSummary {
  const scope = rule.allItems
    ? []
    : [...rule.categorySlugs.map((slug) => catalogue.category(slug, language)?.name ?? slug), ...rule.itemSlugs.map((slug) => catalogue.item(slug, language)?.title ?? slug)];
  const lines = Object.entries(rule.itemPricing ?? {}).map(([slug, entry]) => {
    const discount = entry.type === 'discount';
    return {
      name: catalogue.item(slug, language)?.title ?? slug,
      minutes: discount ? null : entry.minutes,
      price: discount ? null : price(entry.price, language),
      discountPercent: discount ? entry.discountPercent ?? 0 : null,
    };
  });
  return { mode: rule.mode, discountPercent: rule.discountPercent, allItems: rule.allItems, scope, lines };
}

export async function listPlans(): Promise<AdminPlan[]> {
  if (!settings.memberPricing) return [];
  return (await (await service()).listPlans()).map((plan) => planView(plan, plan.memberCount));
}

export async function savePlan(planId: unknown, body: unknown): Promise<PlanResult> {
  if (!settings.memberPricing) return off;
  const members = await service();
  const result = planId === null ? await members.createPlan(body) : await members.updatePlan(planId, body);
  if (!result.ok) return { ok: false, code: result.code };
  return { ok: true, plan: planView(result.plan, (await members.vouchersOf(result.plan._id)).filter((voucher) => voucher.status !== 'revoked').length) };
}

export async function removePlan(planId: unknown): Promise<{ ok: true } | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' }> {
  if (!settings.memberPricing) return off;
  return (await service()).removePlan(planId);
}

export async function switchPlan(planId: unknown, active: unknown): Promise<PlanResult> {
  if (!settings.memberPricing) return off;
  const members = await service();
  const result = await members.setPlanActive(planId, active);
  if (!result.ok) return { ok: false, code: result.code };
  return { ok: true, plan: planView(result.plan, (await members.vouchersOf(result.plan._id)).filter((voucher) => voucher.status !== 'revoked').length) };
}

// Staff open a sign-up for an active plan; the address goes to the person, as a link or a QR code.
export async function openSignUp(planId: unknown, language: string): Promise<{ ok: true; sessionId: string; expiresAt: string; address: string } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const opened = await (await service()).openSession(planId);
  if (!opened.ok) return opened;
  const address = `${settings.siteAddress}${pathPrefix(languageFor(language))}/inscribe/${encodeURIComponent(opened.sessionId)}`;
  return { ok: true, sessionId: opened.sessionId, expiresAt: opened.expiresAt.toISOString(), address };
}

export async function signUpView(sessionId: unknown, language: string): Promise<SignUpView | null> {
  if (!settings.memberPricing) return null;
  const view = await (await service()).session(sessionId);
  if (!view) return null;
  return {
    state: view.state,
    name: view.name,
    email: view.email,
    expiresAt: view.expiresAt.toISOString(),
    plan: view.plan
      ? { title: localised(view.plan.title, language), conditions: localised(view.plan.conditions, language), summary: priceSummary(view.plan.rule, language), validity: view.plan.validity }
      : null,
  };
}

export async function submitSignUp(sessionId: unknown, details: unknown): Promise<{ ok: true } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  return (await service()).submitSession(sessionId, details);
}

function memberLinks(code: string, language: string) {
  return {
    bookingAddress: settings.booking ? `${settings.siteAddress}${pathPrefix(language)}/reserve?member=${encodeURIComponent(code)}` : null,
    lookupAddress: `${settings.siteAddress}/admin/member-pricing?code=${encodeURIComponent(code)}`,
  };
}

async function deliver(to: string, content: EmailContent, replyTo?: string): Promise<boolean> {
  return sendMail({ to, subject: content.subject, html: content.html, ...(content.attachments?.length ? { attachments: content.attachments } : {}), ...(replyTo ? { replyTo } : {}) });
}

// The member's code and prices in the member's language, and the business's copy when the shop has an address for it.
// Never throws: false when the member's email was not sent.
async function sendVoucher(voucher: Voucher, plan: Plan | null, resent: boolean): Promise<boolean> {
  try {
    const language = languageFor(voucher.language);
    const planTitle = plan ? localised(plan.title, language) : '';
    const summary = priceSummary(voucher.rule, language);
    const content = await memberVoucherEmail({ language, name: voucher.name, code: voucher.code, planTitle, summary, expiresAt: voucher.expiresAt, ...memberLinks(voucher.code, language) });
    const owner = businessAddress();
    const sent = await deliver(voucher.email, content, owner ?? undefined);
    if (owner) {
      const copyLanguage = defaultLocale;
      await deliver(owner, await memberBusinessCopy({
        language: copyLanguage, name: voucher.name, email: voucher.email, memberLanguage: language, code: voucher.code,
        planTitle: plan ? localised(plan.title, copyLanguage) : '', summary: priceSummary(voucher.rule, copyLanguage), expiresAt: voucher.expiresAt, resent,
      }));
    }
    return sent;
  } catch (error) {
    console.error('Member email not sent:', error);
    return false;
  }
}

// Issues the member's code and emails it; the approval stands when the email fails.
export async function approveSignUp(sessionId: unknown): Promise<{ ok: true; code: string; name: string; email: string; emailSent: boolean } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const approved = await (await service()).approve(sessionId);
  if (!approved.ok) return approved;
  const { voucher, plan } = approved;
  return { ok: true, code: voucher.code, name: voucher.name, email: voucher.email, emailSent: await sendVoucher(voucher, plan, false) };
}

// What the reserve page asks before it shows member prices, from anyone who holds the code: the answer is the rule itself when
// the code is valid, never the member's name or email address.
export async function validateMemberCode(code: unknown): Promise<MemberValidation> {
  if (!settings.memberPricing) return { valid: false, reason: typeof code === 'string' && code.trim() ? 'not_found' : 'missing_code' };
  const result = await (await service()).validate(code);
  if (!result.valid) return result;
  return { ...result.rule, valid: true, code: result.code, expiresAt: result.expiresAt.toISOString(), rule: result.rule };
}

export async function lookupMember(code: unknown): Promise<AdminMember | null> {
  if (!settings.memberPricing) return null;
  const members = await service();
  const voucher = await members.lookup(code);
  return voucher ? memberView(voucher, await members.plan(voucher.planId)) : null;
}

// For the customer's wallet: the member codes issued to an address, newest first, each with its plan's title.
export async function membersOf(email: unknown): Promise<AdminMember[]> {
  if (!settings.memberPricing) return [];
  const members = await service();
  const vouchers = await members.vouchersByEmail(email);
  const plans = new Map(await Promise.all([...new Set(vouchers.map((voucher) => voucher.planId))].map(async (id) => [id, await members.plan(id)] as const)));
  return vouchers.map((voucher) => memberView(voucher, plans.get(voucher.planId) ?? null));
}

export async function planMembers(planId: unknown): Promise<AdminMember[]> {
  if (!settings.memberPricing) return [];
  const members = await service();
  const plan = await members.plan(planId);
  return (await members.vouchersOf(planId)).map((voucher) => memberView(voucher, plan));
}

export async function revokeMember(code: unknown): Promise<{ ok: true; member: AdminMember } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const members = await service();
  const result = await members.revoke(code);
  return result.ok ? { ok: true, member: memberView(result.voucher, await members.plan(result.voucher.planId)) } : result;
}

// Removes a member; the member hears of it unless the code had been revoked.
export async function removeMember(code: unknown): Promise<{ ok: true; email: string; emailSent: boolean } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const members = await service();
  const result = await members.remove(code);
  if (!result.ok) return result;
  const { voucher } = result;
  let emailSent = false;
  if (result.notify) {
    try {
      const language = languageFor(voucher.language);
      const plan = await members.plan(voucher.planId);
      const content = await memberRemovalEmail({
        language, name: voucher.name, planTitle: plan ? localised(plan.title, language) : '', summary: priceSummary(voucher.rule, language), expired: result.expired,
      });
      emailSent = await deliver(voucher.email, content, businessAddress() ?? undefined);
    } catch (error) {
      console.error('Member removal email not sent:', error);
    }
  }
  return { ok: true, email: voucher.email, emailSent };
}

// Sends the code again, to a new address when one is given.
export async function resendMember(code: unknown, email: unknown): Promise<{ ok: true; email: string } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const changed = await (await service()).changeEmail(code, email);
  if (!changed.ok) return changed;
  if (!(await sendVoucher(changed.voucher, changed.plan, true))) return { ok: false, code: 'EMAIL_FAILED' };
  return { ok: true, email: changed.voucher.email };
}

export async function resendAllMembers(planId: unknown): Promise<{ ok: true; sent: number; failed: number } | { ok: false; code: MemberCode }> {
  if (!settings.memberPricing) return off;
  const members = await service();
  const plan = await members.plan(planId);
  if (!plan) return { ok: false, code: 'NOT_FOUND' };
  let sent = 0;
  let failed = 0;
  for (const voucher of (await members.vouchersOf(plan._id)).filter((item) => item.status === 'active')) {
    if (await sendVoucher(voucher, plan, true)) sent++;
    else failed++;
  }
  return { ok: true, sent, failed };
}
