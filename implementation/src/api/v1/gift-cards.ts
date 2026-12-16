// The gift card routes of the shop API (com.clodhub/gift-cards-http): what a card can be, buying one, a card's state,
// and the staff desk.
import {
  OPERATIONS, type ErrorCode, type GiftCard, type GiftCardOptions, type Payment, type Purchase, type PurchaseCreated, type Redemption, type StaffGiftCard,
} from '../gift-cards.ts';
import { guarded, iso, json, pathParameters, query, readBody, refuser, requestedLanguage, sheetChoice, staffOnly, text, type Authorize, type Body, type Messages, type MoneyOf } from './http.ts';

type Failure = { ok: false; code: string };
// A card as the shop's desk sees it.
export type DeskCard = {
  code: string; kind: 'amount' | 'item'; amount: number; itemName: string; itemSlug: string | null; minutes: number | null;
  recipientName: string; senderName: string; status: 'issued' | 'redeemed' | 'expired'; issuedBy: 'payment' | 'admin';
  issuedAt: string; redeemedAt: string | null; expiresAt: string; pack: boolean; sessionsTotal: number; sessionsUsed: number; sessionsLeft: number;
  balance: number | null;
};
// The payment of a purchase: the provider's page, or what an app's payment sheet needs besides the shop's publishable key.
export type PaymentStarted =
  | { kind: 'checkout'; id: string; url: string }
  | { kind: 'sheet'; id: string; clientSecret: string; customer: string; ephemeralKey: string };
// A purchase as its buyer's token shows it, with the cards its payment issued.
export type StoredPurchase = { id: string; status: 'pending' | 'paid' | 'expired'; expiresAt: string | null; cards: readonly DeskCard[] };
type Choices = {
  settings: { minimumAmount: number; maximumAmount: number; validityDays: number }; presets: readonly number[];
  items: ReadonlyArray<{ slug: string; title: string; category: string; options: ReadonlyArray<{ minutes: number | null; label: string; price: number }> }>;
};

export type GiftCardsServices = {
  // The gift cards component is installed; selling cards (or packs) is also governed by the shop's settings.
  offered: boolean;
  // Cards on sale; packs are sold through promotions even when cards are not.
  selling: boolean;
  live: boolean;
  currency: string;
  choices(language: string): Choices;
  // Starts the payment of a card or a pack, from the fields the website's form sends: the purchase's id and token and its payment,
  // the provider's page or, with sheet (the app SDK's Stripe API version), what the app's payment sheet needs.
  buy(fields: Body, language: string, sheet: string | null, requestKey: string): Promise<{ ok: true; purchase: { id: string; token: string }; payment: PaymentStarted } | Failure>;
  purchase(id: string, token: string, language: string): Promise<StoredPurchase | null>;
  // Whether the buyer's address is confirmed for this request (email verification): by the token an app sends, else by the
  // browser's cookie.
  verified(request: Request, email: string, token: string | null): Promise<boolean>;
  lookup(code: string, language: string): Promise<{ ok: true; card: DeskCard } | Failure>;
  // A session of an item card or pack; of an amount card the amount given, or all that is left.
  redeem(code: string, amount: number | null):
    Promise<{ ok: true; sessionsUsed: number; sessionsTotal: number; fullyRedeemed: boolean; taken: number | null; balance: number | null } | Failure>;
  authorize: Authorize;
  money: MoneyOf;
  language(requested: string | null): string;
  messages: Messages;
};

// A card as GET /gift-cards/{code} answers it; the wallet keeps the same answer.
export function publicCard(card: DeskCard, money: (amount: number) => GiftCard['value']): GiftCard {
  return {
    code: card.code, kind: card.kind, status: card.status, value: money(card.amount), balance: card.balance === null ? null : money(card.balance),
    item: card.kind === 'item' ? { itemSlug: card.itemSlug, name: card.itemName, minutes: card.minutes } : null,
    pack: card.pack, sessionsTotal: card.sessionsTotal, sessionsUsed: card.sessionsUsed, sessionsLeft: card.sessionsLeft, expiresAt: iso(card.expiresAt),
  };
}

// A purchase as GET /gift-cards/purchases/{id} answers it; the wallet keeps the same answer.
export function purchaseAnswer(stored: StoredPurchase, money: (amount: number) => GiftCard['value']): Purchase {
  return { id: stored.id, status: stored.status, expiresAt: stored.expiresAt, cards: stored.cards.map((card) => publicCard(card, money)) };
}

// GET /gift-cards/options
export async function getOptions(request: Request, services: GiftCardsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered || !services.selling) return refuse(404, 'NOT_OFFERED');
  return guarded('Gift card options', refuse, async () => {
    const money = (amount: number) => services.money(amount, language);
    const choices = services.choices(language);
    const answer: GiftCardOptions = {
      currency: services.currency, minimum: money(choices.settings.minimumAmount), maximum: money(choices.settings.maximumAmount),
      amounts: choices.presets.map(money), validityDays: choices.settings.validityDays,
      items: choices.items.map((item) => ({
        itemSlug: item.slug, title: item.title, category: item.category,
        options: item.options.map((option) => ({ label: option.label, minutes: option.minutes, price: money(option.price) })),
      })),
    };
    return json(answer);
  });
}

// The website form's fields for a v1 purchase; null when the gift is not one of the three kinds.
function formFields(body: Body): Body | null {
  const gift = body.gift as Body | undefined;
  const buyer = (body.buyer ?? {}) as Body;
  const recipient = (body.recipient ?? {}) as Body;
  const people = { senderName: buyer.name, senderEmail: buyer.email, recipientName: recipient.name ?? '', recipientEmail: recipient.email ?? '', message: body.message ?? '' };
  if (!gift || typeof gift !== 'object') return null;
  if (gift.kind === 'amount') return { ...people, kind: 'amount', amount: gift.amount };
  if (gift.kind === 'item') return { ...people, kind: 'item', itemSlug: gift.itemSlug, minutes: gift.minutes };
  if (gift.kind === 'pack') return { ...people, promotionId: gift.promotionId, itemSlug: gift.itemSlug, minutes: gift.minutes };
  return null;
}

// POST /gift-cards/purchases
export async function postPurchase(request: Request, services: GiftCardsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const fields = body ? formFields(body) : null;
  if (!body || !fields) return refuse(400, 'MISSING_FIELDS');
  const requestKey = request.headers.get('Idempotency-Key');
  if (!requestKey || !/^[A-Za-z0-9_-]{16,100}$/.test(requestKey)) return refuse(400, 'INVALID_REQUEST_KEY');
  const sheet = sheetChoice(body);
  if (sheet === undefined) return refuse(400, 'MISSING_FIELDS');
  return guarded('Gift card purchase', refuse, async () => {
    if (!(await services.verified(request, text(fields.senderEmail), text(body.verificationToken) || null))) return refuse(403, 'EMAIL_NOT_VERIFIED');
    const result = await services.buy(fields, language, sheet, requestKey);
    if (!result.ok) {
      const status = (OPERATIONS['gift-card-purchase'].errors as Record<string, number>)[result.code];
      return status ? refuse(status, result.code as ErrorCode) : refuse(500, 'FAILED');
    }
    const started = result.payment;
    const payment: Payment = !services.live ? { kind: 'simulated', id: started.id }
      : started.kind === 'sheet' ? { kind: 'sheet', clientSecret: started.clientSecret, customer: started.customer, ephemeralKey: started.ephemeralKey }
      : { kind: 'checkout', url: started.url };
    const answer: PurchaseCreated = { purchase: result.purchase, payment };
    return json(answer, 201);
  });
}

const SECRET = /^[A-Za-z0-9_-]{1,200}$/;

// GET /gift-cards/purchases/{id}?token=: the purchase and, once paid, its cards.
export async function getPurchase(request: Request, services: GiftCardsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const token = query(request, 'token');
  if (!token) return refuse(400, 'MISSING_TOKEN');
  const id = pathParameters(request, '/gift-cards/purchases/{id}')?.id ?? '';
  if (!SECRET.test(id) || !SECRET.test(token)) return refuse(404, 'NOT_FOUND');
  return guarded('Gift card purchase lookup', refuse, async () => {
    const found = await services.purchase(id, token, language);
    return found ? json(purchaseAnswer(found, (amount) => services.money(amount, language))) : refuse(404, 'NOT_FOUND');
  });
}

const codeOf = (request: Request, template: string) => (pathParameters(request, template)?.code ?? '').trim();

// GET /gift-cards/{code}: the card as its holder sees it, never who bought it or for whom.
export async function getCard(request: Request, services: GiftCardsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const code = codeOf(request, '/gift-cards/{code}');
  if (!code || code.length > 64) return refuse(404, 'NOT_FOUND');
  return guarded('Gift card lookup', refuse, async () => {
    const found = await services.lookup(code, language);
    return found.ok ? json(publicCard(found.card, (amount) => services.money(amount, language))) : refuse(404, 'NOT_FOUND');
  });
}

// GET /staff/gift-cards/{code}
export async function getDeskCard(request: Request, services: GiftCardsServices): Promise<Response> {
  const language = services.language(requestedLanguage(request));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const denied = await staffOnly(request, services.authorize, 'staff', refuse);
  if (denied) return denied;
  const code = codeOf(request, '/staff/gift-cards/{code}');
  if (!code || code.length > 64) return refuse(404, 'NOT_FOUND');
  return guarded('Gift card desk lookup', refuse, async () => {
    const found = await services.lookup(code, language);
    if (!found.ok) return refuse(404, 'NOT_FOUND');
    const card = found.card;
    const answer: StaffGiftCard = {
      ...publicCard(card, (amount) => services.money(amount, language)), recipientName: card.recipientName, senderName: card.senderName,
      issuedBy: card.issuedBy, issuedAt: iso(card.issuedAt), redeemedAt: card.redeemedAt ? iso(card.redeemedAt) : null,
    };
    return json(answer);
  });
}

// POST /staff/gift-cards/{code}/redemptions: a session used at the desk, or part of an amount card; the last session, or the
// last of the balance, uses the card up.
export async function postRedemption(request: Request, services: GiftCardsServices): Promise<Response> {
  const body = await readBody(request);
  const language = services.language(requestedLanguage(request, body));
  const refuse = refuser<ErrorCode>(services.messages, language);
  if (!services.offered) return refuse(404, 'NOT_OFFERED');
  const denied = await staffOnly(request, services.authorize, 'staff', refuse);
  if (denied) return denied;
  const amount = body?.amount ?? null;
  if (amount !== null && (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1)) return refuse(400, 'INVALID_AMOUNT');
  const code = codeOf(request, '/staff/gift-cards/{code}/redemptions');
  if (!code || code.length > 64) return refuse(404, 'NOT_FOUND');
  return guarded('Gift card redemption', refuse, async () => {
    const found = await services.lookup(code, language);
    if (!found.ok) return refuse(404, 'NOT_FOUND');
    const result = await services.redeem(found.card.code, amount);
    if (!result.ok) {
      const status = (OPERATIONS['staff-gift-card-redeem'].errors as Record<string, number>)[result.code];
      return status ? refuse(status, result.code as ErrorCode) : refuse(500, 'FAILED');
    }
    const money = (value: number) => services.money(value, language);
    const answer: Redemption = {
      code: found.card.code, sessionsUsed: result.sessionsUsed, sessionsTotal: result.sessionsTotal,
      sessionsLeft: Math.max(0, result.sessionsTotal - result.sessionsUsed), fullyRedeemed: result.fullyRedeemed,
      taken: result.taken === null ? null : money(result.taken), balance: result.balance === null ? null : money(result.balance),
    };
    return json(answer);
  });
}
