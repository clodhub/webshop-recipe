// Stand-in for the gift card feature when the design leaves out the gift-cards slot: nothing is sold, checked or redeemed.
type CheckoutSummary = { id: string; metadata: Record<string, string> };

export const giftCardsOffered = false;

// The part of the gift card service the booking adapter passes to reservations; never created here.
type ServiceCard = { code: string; kind: 'amount' | 'item'; amount: number; itemName: string; itemSlug: string | null; [field: string]: unknown };
export type GiftCardsService = {
  readonly currency: string;
  usable(code: unknown): Promise<{ ok: true; card: ServiceCard; sessionsLeft: number } | { ok: false; reason: 'not_found' | 'expired' | 'redeemed' }>;
  cardValue(card: ServiceCard, lines: ReadonlyArray<{ itemSlug: string; itemName: string; price?: number }>): number;
  consume(code: unknown, requestId: string): Promise<boolean>;
};
export type GiftFailure = { ok: false; code: string };
export type GiftSettings = { minimumAmount: number; maximumAmount: number; validityDays: number };
export type ItemChoice = { slug: string; title: string; category: string; options: Array<{ minutes: number | null; label: string; price: number }> };
export type GiftChoices = { settings: GiftSettings; presets: number[]; digits: number; items: ItemChoice[] };
export type PackItem = { slug: string; title: string; options: Array<{ minutes: number; label: string; full: string; pack: string }> };
export type PackChoices =
  | { ok: true; promotionId: string; title: string; conditions: string; packSize: number; discountPercent: number; items: PackItem[] }
  | GiftFailure;
export type DeskCard = {
  code: string; kind: 'amount' | 'item'; amount: number; itemName: string; itemSlug: string | null; minutes: number | null;
  recipientName: string; senderName: string; status: 'issued' | 'redeemed' | 'expired'; issuedBy: 'payment' | 'admin';
  issuedAt: string; redeemedAt: string | null; expiresAt: string; pack: boolean; sessionsTotal: number; sessionsUsed: number; sessionsLeft: number;
  balance: number | null;
};
export type RedeemAnswer =
  | { ok: true; sessionsUsed: number; sessionsTotal: number; fullyRedeemed: boolean; taken: number | null; balance: number | null }
  | { ok: false; code: string; expiresAt?: string; redeemedAt?: string | null; balance?: number };
type SheetPayment = { id: string; clientSecret: string; customer: string; ephemeralKey: string };
export type PaymentView = { kind: 'checkout'; id: string; url: string } | ({ kind: 'sheet' } & SheetPayment);
export type Bought = { ok: true; purchase: { id: string; token: string }; payment: PaymentView };
export type PurchaseView = { id: string; token: string; status: 'pending' | 'paid' | 'expired'; expiresAt: string | null; cards: DeskCard[] };
export type CardCheck =
  | { valid: true; code: string; kind: 'amount' | 'item'; amount: number; currency: string; itemName: string; itemSlug: string | null;
      minutes: number | null; pack: boolean; sessionsTotal: number; sessionsLeft: number; expiresAt: string }
  | { valid: false; reason: 'not_found' | 'expired' | 'redeemed' };

const NONE: GiftSettings = { minimumAmount: 1, maximumAmount: 1, validityDays: 1 };

export async function giftCardsService(): Promise<GiftCardsService | null> {
  return null;
}

export function giftCardSettings(): GiftSettings {
  return NONE;
}

export function giftCardChoices(_language: string): GiftChoices {
  return { settings: NONE, presets: [], digits: 2, items: [] };
}

export async function packChoices(_promotionId: string, _language: string): Promise<PackChoices> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function checkoutGift(_body: Record<string, unknown>, _language: string,
  _options: { sheet?: string | null; requestKey?: string | null } = {}): Promise<Bought | GiftFailure> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function recoverGiftPurchases(_limit = 50) { return { attempted: 0, paid: 0 }; }

export async function fulfilGiftPurchase(summary: CheckoutSummary): Promise<string> {
  console.log('Payment for a gift card received, but this site sells no gift cards:', summary.id);
  return 'ignored';
}

export async function issueFreeGift(_body: Record<string, unknown>): Promise<{ ok: true; code: string } | GiftFailure> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export function cardCodeForm(): { example: string; pattern: string } {
  throw new Error('This shop sells no gift cards');
}

export async function lookupGiftCard(_code: unknown, _language?: string | null): Promise<{ ok: true; card: DeskCard } | GiftFailure> {
  return { ok: false, code: 'NOT_FOUND' };
}

export async function redeemGiftCard(_code: unknown, _amount?: number): Promise<RedeemAnswer> {
  return { ok: false, code: 'NOT_FOUND' };
}

export async function purchaseOf(_id: string, _token: string, _language: string): Promise<PurchaseView | null> {
  return null;
}

export async function purchasesOf(_email: string, _language: string): Promise<PurchaseView[]> {
  return [];
}

export async function cardsOf(_email: string, _language: string): Promise<DeskCard[]> {
  return [];
}

export async function validateGiftCard(_code: unknown, _language?: string | null): Promise<CardCheck> {
  return { valid: false, reason: 'not_found' };
}
