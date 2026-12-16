// Gift cards (the gift-cards slot): sold online through payments, given by the shop, checked by the booking page and
// redeemed at the staff desk. Prices come from the catalogue and the promotion, never from the page.
import { adminView, bookingPath, createGiftCards, installedSettings, type GiftCard, type PaymentChoice, type PurchaseRecord } from '../../components/gift-cards/server/index.ts';
import { settings } from '../config.ts';
import { catalogue, shop } from '../content/index.ts';
import { records } from './records.ts';
import { voucherCodes } from './codes.ts';
import { payments, simulatedReference, type CheckoutSummary, type SheetPayment } from './payments.ts';
import { promotionListing, promotionPack } from './promotions.ts';
import { languageFor, pathPrefix } from './language.ts';
import { currency, currencyDigits } from './money.ts';
import { giftText, sendCardEmails } from '../emails/gift-cards.ts';
import { createHash } from 'node:crypto';
import { stableJson } from '../booking/values.ts';

export const giftCardsOffered = true;

export type GiftCardsService = ReturnType<typeof createGiftCards>;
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
// The payment of a purchase: the provider's checkout page, or what an app's payment sheet needs.
export type PaymentView = { kind: 'checkout'; id: string; url: string } | ({ kind: 'sheet' } & SheetPayment);
export type Bought = { ok: true; purchase: { id: string; token: string }; payment: PaymentView };
// A purchase as its buyer's token shows it: pending, paid with its cards, or expired when its checkout ended unpaid.
export type PurchaseView = { id: string; token: string; status: 'pending' | 'paid' | 'expired'; expiresAt: string | null; cards: DeskCard[] };
export type CardCheck =
  | { valid: true; code: string; kind: 'amount' | 'item'; amount: number; currency: string; itemName: string; itemSlug: string | null;
      minutes: number | null; pack: boolean; sessionsTotal: number; sessionsLeft: number; expiresAt: string }
  | { valid: false; reason: 'not_found' | 'expired' | 'redeemed' };

const KEY = Symbol.for('shop.gift-cards');

// On a live shop a card paid with the simulated payments is no card: not to the booking page, the desk, the wallet or its buyer.
function realCardsOnly(gifts: GiftCardsService): GiftCardsService {
  if (!settings.live) return gifts;
  const real = (card: GiftCard | null) => (card && !simulatedReference(card.checkoutId) && !simulatedReference(card.paymentReference) ? card : null);
  const known = async (code: unknown) => real(await gifts.lookup(code)) !== null;
  const paidForReal = (record: PurchaseRecord) => !simulatedReference(record.purchase.checkoutId);
  return {
    ...gifts,
    lookup: async (code) => real(await gifts.lookup(code)),
    validate: async (code) => ((await known(code)) ? gifts.validate(code) : { valid: false, reason: 'not_found' }),
    usable: async (code) => ((await known(code)) ? gifts.usable(code) : { ok: false, reason: 'not_found' }),
    redeem: async (code, options) => ((await known(code)) ? gifts.redeem(code, options) : { ok: false, status: 404, code: 'NOT_FOUND' }),
    consume: async (code, requestId) => {
      if (!await known(code)) throw new Error('Gift-card consumption cannot be confirmed');
      return gifts.consume(code, requestId);
    },
    cardsByEmail: async (email) => (await gifts.cardsByEmail(email)).filter((card) => real(card) !== null),
    purchasesByEmail: async (email) => (await gifts.purchasesByEmail(email)).filter(paidForReal),
    purchase: async (id, token) => {
      const record = await gifts.purchase(id, token);
      return record && paidForReal(record) ? record : null;
    },
  };
}

// One service per server process. Cards are in the shop's currency, which must be the payments client's.
export function giftCardsService(): Promise<GiftCardsService | null> {
  const host = globalThis as unknown as Record<symbol, Promise<GiftCardsService> | undefined>;
  host[KEY] ??= records()
    .then((store) => realCardsOnly(createGiftCards({ records: store, codes: voucherCodes(), payments: payments(), nativePayments: payments(), currency })))
    .catch((error: unknown) => {
      host[KEY] = undefined;
      throw error;
    });
  return host[KEY];
}

async function service(): Promise<GiftCardsService> {
  const found = await giftCardsService();
  if (!found) throw new Error('gift cards are not set up');
  return found;
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
function whole(value: unknown): number | null {
  const number = typeof value === 'string' && /^\d{1,9}$/.test(value.trim()) ? Number(value) : value;
  return typeof number === 'number' && Number.isInteger(number) ? number : null;
}
const iso = (value: Date | string | null): string | null => (value === null ? null : new Date(value).toISOString());

export function giftCardSettings(): GiftSettings {
  return installedSettings();
}

// Up to four round amounts above the minimum, in whole currency units: 50, 75, 100 and 150 for a minimum of 30.
function presetAmounts(bounds: GiftSettings): number[] {
  const unit = 10 ** currencyDigits;
  const candidates = new Set<number>();
  for (let power = 1; power <= 1_000_000_000; power *= 10) for (const step of [1, 1.5, 2, 3, 5, 7.5]) candidates.add(step * power);
  const amounts = [...candidates].filter(Number.isInteger).sort((a, b) => a - b).map((major) => major * unit);
  const presets = amounts.filter((amount) => amount > bounds.minimumAmount && amount <= bounds.maximumAmount).slice(0, 4);
  return presets.length ? presets : [bounds.minimumAmount];
}

// What the purchase page offers: amount bounds and presets, and every service option a card may be for.
export function giftCardChoices(language: string): GiftChoices {
  const bounds = installedSettings();
  const items: ItemChoice[] = [];
  for (const summary of catalogue.categories(language)) {
    for (const item of catalogue.category(summary.slug, language)?.items ?? []) {
      const options = item.options
        .filter((option) => option.price >= bounds.minimumAmount && option.price <= bounds.maximumAmount)
        .map((option) => ({ minutes: option.minutes, label: option.label, price: option.price }));
      if (options.length) items.push({ slug: item.slug, title: item.title, category: summary.name, options });
    }
  }
  return { settings: bounds, presets: presetAmounts(bounds), digits: currencyDigits, items };
}

// What a promotion's pack page offers: the promotion, and every service and length it covers with the pack's price.
export async function packChoices(promotionId: string, language: string): Promise<PackChoices> {
  const found = await promotionListing(promotionId, language);
  if (!found.ok) return found;
  const { promotion } = found;
  const items: PackItem[] = [];
  for (const item of promotion.items) {
    const options = item.rows.flatMap((row) => (row.minutes === null ? [] : [{ minutes: row.minutes, label: row.label, full: row.full, pack: row.pack }]));
    if (options.length) items.push({ slug: item.slug, title: item.name, options });
  }
  if (!items.length) return { ok: false, code: 'NOT_COVERED' };
  const { id, title, conditions, packSize, discountPercent } = promotion;
  return { ok: true, promotionId: id, title, conditions, packSize, discountPercent, items };
}

// The catalogue item a card is for, and its option by length (or its only option).
function itemOption(slug: unknown, minutes: unknown, language: string) {
  const item = catalogue.item(text(slug), language);
  if (!item) return { ok: false as const, code: 'MISSING_ITEM' };
  const wanted = whole(minutes);
  const option = item.options.find((entry) => entry.minutes === wanted) ?? (item.options.length === 1 ? item.options[0] : undefined);
  return option ? { ok: true as const, item, option } : { ok: false as const, code: 'UNKNOWN_OPTION' };
}

const people = (body: Record<string, unknown>) => ({
  recipientName: body.recipientName, recipientEmail: body.recipientEmail, senderName: body.senderName, senderEmail: body.senderEmail,
  message: body.message,
});

function bookingLink(card: { code: string; itemSlug: string | null; minutes: number | null; language: string }): string | null {
  return settings.booking ? `${settings.siteAddress}${bookingPath(card, pathPrefix(languageFor(card.language)))}` : null;
}

// Starts the payment for a gift card, or for a promotion's pack when the body names one: a checkout, or with options.sheet (the
// Stripe API version of the app's SDK) a payment for the app's sheet. The buyer keeps the purchase's id and token.
export async function checkoutGift(body: Record<string, unknown>, language: string,
  options: { sheet?: string | null; requestKey?: string | null } = {}): Promise<Bought | GiftFailure> {
  if (process.env.BOOKING_MAINTENANCE === '1') return { ok: false, code: 'CHECKOUT_PENDING' };
  const requestKey = options.requestKey;
  if (!requestKey || !/^[A-Za-z0-9_-]{16,100}$/.test(requestKey)) return { ok: false, code: 'INVALID_REQUEST_KEY' };
  const gifts = await service();
  const t = await giftText(language, 'GiftCheckout');
  const site = `${settings.siteAddress}${pathPrefix(language)}`;
  const promotionId = text(body.promotionId);
  const paying = (urls: { successUrl: string; cancelUrl: string }): PaymentChoice =>
    options.sheet ? { kind: 'sheet', ephemeralKeyVersion: options.sheet } : { kind: 'checkout', ...urls };
  const bought = (started: Awaited<ReturnType<GiftCardsService['checkout']>>): Bought | GiftFailure => {
    if (!started.ok) {
      if (started.code === 'CHECKOUT_FAILED') return { ok: false, code: started.reason === 'CONFLICT' ? 'REQUEST_CONFLICT'
        : ['UNKNOWN_OUTCOME', 'PROVIDER_ERROR', 'PENDING'].includes(started.reason) ? 'CHECKOUT_PENDING' : started.code };
      return { ok: false, code: started.code };
    }
    const purchase = { id: started.id, token: started.token };
    return { ok: true, purchase, payment: started.kind === 'checkout' ? { kind: 'checkout', ...started.checkout } : { kind: 'sheet', ...started.sheet } };
  };
  const requestFingerprint = createHash('sha256').update(stableJson({
    fields: JSON.parse(JSON.stringify(body)), language, sheet: options.sheet ?? null,
  })).digest('hex');
  const request = { requestKey, requestFingerprint };
  const resumed = await gifts.resumeCheckout(requestKey, requestFingerprint);
  if (resumed) return bought(resumed);

  if (promotionId) {
    if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
    const chosen = itemOption(body.itemSlug, body.minutes, language);
    if (!chosen.ok) return chosen;
    const minutes = chosen.option.minutes;
    if (minutes === null) return { ok: false, code: 'UNKNOWN_OPTION' };
    const offer = await promotionPack(promotionId, chosen.item.slug, minutes);
    if (!offer.ok) return { ok: false, code: offer.code };
    const query = `promotion=${encodeURIComponent(promotionId)}&item=${encodeURIComponent(chosen.item.slug)}&minutes=${minutes}`;
    return bought(await gifts.checkout(
      { ...people(body), recipientName: '', recipientEmail: '', message: '', kind: 'item', itemName: chosen.item.title, itemSlug: chosen.item.slug, minutes, language },
      paying({ successUrl: `${site}/gift-cards/success?checkout={CHECKOUT_ID}&pack=1`, cancelUrl: `${site}/gift-cards/cancel?${query}` }),
      {
        ...request,
        pack: offer.pack,
        productName: t('productPack', { count: offer.pack.packSize, item: chosen.item.title }),
        description: t('productPackDetails', { count: offer.pack.packSize, minutes, percent: offer.pack.discountPercent }),
      },
    ));
  }

  if (!settings.giftCards) return { ok: false, code: 'NOT_OFFERED' };
  const payment = paying({ successUrl: `${site}/gift-cards/success?checkout={CHECKOUT_ID}`, cancelUrl: `${site}/gift-cards/cancel` });
  const description = t('productFor', { recipient: text(body.recipientName), sender: text(body.senderName) });
  if (body.kind === 'item') {
    const chosen = itemOption(body.itemSlug, body.minutes, language);
    if (!chosen.ok) return chosen;
    const { item, option } = chosen;
    return bought(await gifts.checkout(
      { ...people(body), kind: 'item', amount: option.price, itemName: item.title, itemSlug: item.slug, minutes: option.minutes, language },
      payment,
      { ...request, productName: option.minutes ? t('productItemMinutes', { item: item.title, minutes: option.minutes }) : t('productItem', { item: item.title }), description },
    ));
  }
  return bought(await gifts.checkout({ ...people(body), kind: 'amount', amount: whole(body.amount), language }, payment, {
    ...request,
    productName: t('productAmount', { shop: shop.name }),
    description,
  }));
}

export async function recoverGiftPurchases(limit = 50) {
  if (process.env.BOOKING_MAINTENANCE === '1') throw new Error('Gift purchases are paused for storage transfer');
  const result = await (await service()).recover(limit);
  for (const summary of result.summaries) await fulfilGiftPurchase(summary);
  return { attempted: result.attempted, paid: result.summaries.length };
}

// A completed gift checkout from the payments webhook: the card is issued once, and its emails go out when it is new.
export async function fulfilGiftPurchase(summary: CheckoutSummary): Promise<string> {
  const gifts = await service();
  const result = await gifts.fulfil(summary);
  if (!result.ok) {
    console.error('Gift card payment not fulfilled:', summary.id, result.code);
    return result.code;
  }
  if (!result.created) return 'already issued';
  await sendCardEmails(result.card, bookingLink(result.card));
  return 'issued';
}

// A card the shop gives away, from the admin page; its emails go out as for a bought card.
export async function issueFreeGift(body: Record<string, unknown>): Promise<{ ok: true; code: string } | GiftFailure> {
  if (!settings.giftCards) return { ok: false, code: 'NOT_OFFERED' };
  const gifts = await service();
  const language = languageFor(text(body.language) || null);
  let input: Record<string, unknown> = { ...people(body), kind: 'amount', amount: whole(body.amount), language };
  if (body.kind === 'item') {
    const chosen = itemOption(body.itemSlug, body.minutes, language);
    if (!chosen.ok) return chosen;
    input = { ...input, kind: 'item', amount: chosen.option.price, itemName: chosen.item.title, itemSlug: chosen.item.slug, minutes: chosen.option.minutes };
  }
  const issued = await gifts.issueFree(input);
  if (!issued.ok) return issued;
  await sendCardEmails(issued.card, bookingLink(issued.card));
  return { ok: true, code: issued.card.code };
}

// The service's name in the language asked for; the card keeps it in the language it was bought in.
function itemNameIn(itemSlug: string | null, stored: string, language: string | null | undefined): string {
  if (!itemSlug || !language) return stored;
  return catalogue.item(itemSlug, languageFor(language))?.title ?? stored;
}

// A card as staff see it now, with the service's name in the language asked for.
function deskCard(card: GiftCard, language?: string | null): DeskCard {
  const view = adminView(card, new Date());
  return {
    code: view.code, kind: view.kind, amount: view.amount, itemName: itemNameIn(view.itemSlug, view.itemName, language), itemSlug: view.itemSlug, minutes: view.minutes,
    recipientName: view.recipientName, senderName: view.senderName, status: view.status, issuedBy: view.issuedBy,
    issuedAt: iso(view.issuedAt) as string, redeemedAt: iso(view.redeemedAt), expiresAt: iso(view.expiresAt) as string,
    pack: Boolean(view.promotionId), sessionsTotal: view.sessionsTotal, sessionsUsed: view.sessionsUsed, sessionsLeft: view.sessionsLeft, balance: view.balance,
  };
}

// The form of a card's code for the desk's field: its groups as an example (XXXX-XXXX-XXXX), and a pattern taking its characters
// in either case with the spaces or dashes people type between them, as voucher-codes reads a code.
export function cardCodeForm(): { example: string; pattern: string } {
  const { groups, groupLength, alphabet } = voucherCodes().settings;
  const character = `[${alphabet}${alphabet.toLowerCase()}]`;
  const separator = '[\\s\\u2010-\\u2015\\u2212-]';
  return {
    example: Array.from({ length: groups }, () => 'X'.repeat(groupLength)).join('-'),
    pattern: `${separator}*(?:${character}${separator}*){${groups * groupLength}}`,
  };
}

export async function lookupGiftCard(code: unknown, language?: string | null): Promise<{ ok: true; card: DeskCard } | GiftFailure> {
  const card = await (await service()).lookup(code);
  return card ? { ok: true, card: deskCard(card, language) } : { ok: false, code: 'NOT_FOUND' };
}

// One use at the desk: a session of an item card or pack; of an amount card the amount given, or all that is left.
export async function redeemGiftCard(code: unknown, amount?: number): Promise<RedeemAnswer> {
  const result = await (await service()).redeem(code, amount === undefined ? {} : { amount });
  if (result.ok) {
    return { ok: true, sessionsUsed: result.sessionsUsed, sessionsTotal: result.sessionsTotal, fullyRedeemed: result.fullyRedeemed, taken: result.taken, balance: result.balance };
  }
  if (result.code === 'EXPIRED') return { ok: false, code: result.code, expiresAt: iso(result.expiresAt) as string };
  if (result.code === 'REDEEMED') return { ok: false, code: result.code, redeemedAt: iso(result.redeemedAt) };
  if (result.code === 'INSUFFICIENT_BALANCE') return { ok: false, code: result.code, balance: result.balance };
  return { ok: false, code: result.code };
}

const purchaseView = (record: PurchaseRecord, language: string): PurchaseView => ({
  id: record.purchase._id, token: record.purchase.token, status: record.purchase.status, expiresAt: iso(record.purchase.expiresAt),
  cards: record.cards.map((card) => deskCard(card, language)),
});

// The purchase with this id whose buyer's token this is; null when there is none.
export async function purchaseOf(id: string, token: string, language: string): Promise<PurchaseView | null> {
  const record = await (await service()).purchase(id, token);
  return record ? purchaseView(record, language) : null;
}

// For the customer's wallet: the purchases an address made, and the cards it bought or received, newest first.
export async function purchasesOf(email: string, language: string): Promise<PurchaseView[]> {
  return (await (await service()).purchasesByEmail(email)).map((record) => purchaseView(record, language));
}

export async function cardsOf(email: string, language: string): Promise<DeskCard[]> {
  return (await (await service()).cardsByEmail(email)).map((card) => deskCard(card, language));
}

// The public check of a code before booking: what the card is worth, never who bought it or for whom.
export async function validateGiftCard(code: unknown, language?: string | null): Promise<CardCheck> {
  const result = await (await service()).validate(code);
  if (!result.valid) return { valid: false, reason: result.reason };
  return {
    valid: true, code: result.code, kind: result.kind, amount: result.amount, currency: result.currency, itemName: itemNameIn(result.itemSlug, result.itemName, language),
    itemSlug: result.itemSlug, minutes: result.minutes, pack: result.pack, sessionsTotal: result.sessionsTotal,
    sessionsLeft: result.sessionsLeft, expiresAt: iso(result.expiresAt) as string,
  };
}
