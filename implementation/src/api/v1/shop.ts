// The web shop's own routes of the shop API (com.clodhub/webshop-http): what the shop is and offers, and the customer's
// wallet. This part stays with the recipe.
import type { BookingRules, ErrorCode, Shop, Wallet, WalletItem } from '../shop.ts';
import { guarded, iso, json, readBody, refuser, requestedLanguage, tagged, text, type Messages, type MoneyOf } from './http.ts';

// The major version of the shop API: the routes are under /api/v1.
export const CONTRACT = 1;

// The shop as GET /shop answers it, with the call-out fee as an amount.
export type ShopFacts = Omit<Shop, 'contract' | 'language' | 'booking'> & {
  booking: (Omit<BookingRules, 'homeVisits'> & { homeVisits: (Omit<NonNullable<BookingRules['homeVisits']>, 'calloutFee'> & { calloutFee: number }) | null }) | null;
};

// One thing a customer has, as the wallet answers it: its id, its secret, the answer of its own route in the language asked
// for, and when it stops mattering (null: it does not end by itself).
export type Kept = { id: string; secret: string; answer: unknown; expiresAt: Date | null };
export type WalletServices = {
  // Email verification is in the design: without it no address can be confirmed.
  offered: boolean;
  // The address a verification token names.
  address(token: string): Promise<{ ok: true; email: string } | { ok: false; code: 'NOT_CONFIGURED' | 'EMAIL_NOT_VERIFIED' }>;
  // What the address has that still matters at `now`.
  items(email: string, language: string, now: Date): Promise<{ bookings: Kept[]; giftCards: Kept[]; giftCardPurchases: Kept[]; members: Kept[] }>;
};

export type ShopServices = {
  facts(language: string): Promise<ShopFacts>;
  wallet: WalletServices;
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

// GET /shop?language=, with an ETag.
export async function getShop(request: Request, services: ShopServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  return guarded('Shop', refuse, async () => {
    const facts = await services.facts(language);
    const visits = facts.booking?.homeVisits ?? null;
    const answer: Shop = {
      ...facts, contract: CONTRACT, language,
      booking: facts.booking && { ...facts.booking, homeVisits: visits && { ...visits, calloutFee: services.money(visits.calloutFee, language) } },
    };
    return tagged(request, answer);
  });
}

// Each item with its own route's answer as JSON text, as customer-wallet keeps it.
const kept = (item: Kept): WalletItem => ({ id: item.id, secret: item.secret, snapshot: JSON.stringify(item.answer), expiresAt: item.expiresAt ? iso(item.expiresAt) : null });

// POST /wallet {verificationToken}: what a confirmed address has at the shop, for an app installed after the purchases.
export async function postWallet(request: Request, services: ShopServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.wallet.offered) return refuse(404, 'NOT_OFFERED');
  const token = body ? text(body.verificationToken) : '';
  if (!token) return refuse(400, 'MISSING_FIELDS');
  return guarded('Wallet', refuse, async () => {
    const address = await services.wallet.address(token);
    if (!address.ok) return address.code === 'NOT_CONFIGURED' ? refuse(503, 'NOT_CONFIGURED') : refuse(403, 'EMAIL_NOT_VERIFIED');
    const found = await services.wallet.items(address.email, language, new Date());
    const answer: Wallet = {
      bookings: found.bookings.map(kept), giftCards: found.giftCards.map(kept), giftCardPurchases: found.giftCardPurchases.map(kept), members: found.members.map(kept),
    };
    return json(answer);
  });
}
