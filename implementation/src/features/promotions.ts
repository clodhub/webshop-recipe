// Promotions (the promotions slot): packs of sessions of a service at a discount, shown on the site and sold as gift cards.
import {
  coveredItems, coversItem, createPromotions, installedSettings, packOffer, packPrice, validatePromotionInput, type Promotion,
} from '../../components/promotions/server/index.ts';
import { today, wallTime, zonedInstant } from '../../components/opening-hours/web/index.ts';
import { settings } from '../config.ts';
import { catalogue, shop } from '../content/index.ts';
import { defaultLocale, localised } from './language.ts';
import { currencyDigits, price } from './money.ts';
import { records } from './records.ts';

export type LocalText = Record<string, string>;
export type PromotionView = { id: string; title: string; conditions: string; packSize: number; discountPercent: number; image: string | null };
// One length of a covered service: the price of that many single sessions, and the pack's price.
export type PackRow = { label: string; minutes: number | null; full: string; pack: string };
export type CoveredItem = { slug: string; categorySlug: string; name: string; rows: PackRow[] };
export type PromotionListing = PromotionView & { items: CoveredItem[] };
export type PromotionOffer = { id: string; title: string; conditions: string; packSize: number; discountPercent: number; rows: PackRow[] };
export type PackOffer = { promotionId: string; packSize: number; discountPercent: number; price: number };
export type PromotionPack =
  | { ok: true; pack: PackOffer; title: LocalText; itemPrice: number; minutes: number }
  | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' | 'INACTIVE' | 'UNKNOWN_ITEM' | 'NOT_COVERED' | 'UNKNOWN_OPTION' };
// One length of a covered service as amounts: that many single sessions, and the pack.
export type PackPrice = { label: string; minutes: number; single: number; pack: number };
export type PromotionPrices = PromotionView & { items: Array<{ slug: string; categorySlug: string; name: string; options: PackPrice[] }> };
export type PromotionStatus = 'active' | 'scheduled' | 'inactive';
// The owner's view: schedule times are on the shop's wall clock ("YYYY-MM-DDTHH:MM", empty for none).
export type AdminPromotion = {
  id: string;
  title: LocalText;
  conditions: LocalText;
  itemSlugs: string[];
  categorySlugs: string[];
  allItems: boolean;
  packSize: number;
  discountPercent: number;
  active: boolean;
  status: PromotionStatus;
  activateAt: string;
  deactivateAt: string;
  image: { src: string; mimeType: string; bytes: number } | null;
  createdAt: string;
  itemCount: number;
};
export type AdminCode = 'NOT_OFFERED' | 'NOT_FOUND' | 'MISSING_FIELDS' | 'IMAGE_TOO_LARGE' | 'IMAGE_TYPE' | 'INVALID_DATES';
export type AdminResult = { ok: true; promotion: AdminPromotion } | { ok: false; code: AdminCode };
export type PromotionLimits = { maximumPackSize: number; maximumImageBytes: number; imageTypes: string[]; timeZone: string };

export const promotionsOffered = true;

type Service = ReturnType<typeof createPromotions>;
const KEY = Symbol.for('shop.promotions');

function service(): Promise<Service> {
  const host = globalThis as unknown as Record<symbol, Promise<Service> | undefined>;
  host[KEY] ??= (async () => {
    const promotions = createPromotions({ records: await records() });
    await promotions.ensureIndexes();
    return promotions;
  })().catch((error: unknown) => {
    host[KEY] = undefined;
    throw error;
  });
  return host[KEY];
}

const imageSource = (promotion: Promotion) => (promotion.image ? `data:${promotion.image.mimeType};base64,${promotion.image.data}` : null);

function view(promotion: Promotion, language: string): PromotionView {
  return {
    id: promotion._id,
    title: localised(promotion.title, language),
    conditions: localised(promotion.conditions, language),
    packSize: promotion.packSize,
    discountPercent: promotion.discountPercent,
    image: imageSource(promotion),
  };
}

function rows(options: ReadonlyArray<{ label: string; minutes: number | null; price: number }>, promotion: Promotion, language: string): PackRow[] {
  return options
    .filter((option): option is typeof option & { minutes: number } => option.minutes !== null)
    .sort((a, b) => a.minutes - b.minutes)
    .map((option) => ({
      label: option.label,
      minutes: option.minutes,
      full: price(option.price * promotion.packSize, language),
      pack: price(packPrice(option.price, promotion.packSize, promotion.discountPercent, currencyDigits), language),
    }));
}

function items(promotion: Promotion, language: string): CoveredItem[] {
  const out: CoveredItem[] = [];
  for (const entry of coveredItems(promotion, catalogue.index())) {
    const item = catalogue.item(entry.slug, language);
    if (item) out.push({ slug: item.slug, categorySlug: item.categorySlug, name: item.title, rows: rows(item.options, promotion, language) });
  }
  return out;
}

const listing = (promotion: Promotion, language: string): PromotionListing => ({ ...view(promotion, language), items: items(promotion, language) });

// The newest active promotions for the home page; none when the store cannot be reached.
export async function featuredPromotions(language: string): Promise<PromotionView[]> {
  if (!settings.promotions) return [];
  try {
    return (await (await service()).featured()).map((promotion) => view(promotion, language));
  } catch (error) {
    console.error('Promotions unavailable:', error);
    return [];
  }
}

// Every active promotion, newest first, with the services it covers and their pack prices.
export async function activePromotions(language: string): Promise<PromotionListing[]> {
  if (!settings.promotions) return [];
  try {
    return (await (await service()).list({ activeOnly: true })).map((promotion) => listing(promotion, language));
  } catch (error) {
    console.error('Promotions unavailable:', error);
    return [];
  }
}

// Every active promotion, newest first, with the pack prices of the services it covers as amounts (the shop API).
export async function activePromotionPrices(language: string): Promise<PromotionPrices[]> {
  if (!settings.promotions) return [];
  return (await (await service()).list({ activeOnly: true })).map((promotion) => ({
    ...view(promotion, language),
    items: coveredItems(promotion, catalogue.index()).flatMap((entry) => {
      const item = catalogue.item(entry.slug, language);
      if (!item) return [];
      const options = item.options
        .filter((option): option is typeof option & { minutes: number } => option.minutes !== null)
        .sort((a, b) => a.minutes - b.minutes)
        .map((option) => ({
          label: option.label, minutes: option.minutes, single: option.price * promotion.packSize,
          pack: packPrice(option.price, promotion.packSize, promotion.discountPercent, currencyDigits),
        }));
      return options.length ? [{ slug: item.slug, categorySlug: item.categorySlug, name: item.title, options }] : [];
    }),
  }));
}

export async function promotionListing(promotionId: unknown, language: string): Promise<{ ok: true; promotion: PromotionListing } | { ok: false; code: 'NOT_FOUND' | 'INACTIVE' }> {
  if (!settings.promotions) return { ok: false, code: 'NOT_FOUND' };
  const found = await (await service()).get(promotionId);
  return found.ok ? { ok: true, promotion: listing(found.promotion, language) } : found;
}

// The pack prices of one service in an active promotion, for the banner on that service's page.
export async function promotionOffer(promotionId: unknown, itemSlug: unknown, language: string): Promise<{ ok: true; offer: PromotionOffer } | { ok: false; code: 'NOT_FOUND' | 'INACTIVE' | 'NOT_COVERED' }> {
  if (!settings.promotions) return { ok: false, code: 'NOT_FOUND' };
  const found = await (await service()).get(promotionId);
  if (!found.ok) return found;
  const item = typeof itemSlug === 'string' ? catalogue.item(itemSlug, language) : null;
  if (!item || !coversItem(found.promotion, item.slug, item.categorySlug)) return { ok: false, code: 'NOT_COVERED' };
  const { id, title, conditions, packSize, discountPercent } = view(found.promotion, language);
  return { ok: true, offer: { id, title, conditions, packSize, discountPercent, rows: rows(item.options, found.promotion, language) } };
}

// The pack gift cards' checkout sells: priced here from the catalogue, never from what a page sent.
export async function promotionPack(promotionId: unknown, itemSlug: unknown, minutes: unknown): Promise<PromotionPack> {
  if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
  const found = await (await service()).get(promotionId);
  if (!found.ok) return found;
  const item = typeof itemSlug === 'string' ? catalogue.item(itemSlug, defaultLocale) : null;
  if (!item) return { ok: false, code: 'UNKNOWN_ITEM' };
  const offer = packOffer(found.promotion, item, typeof minutes === 'number' ? minutes : Number(minutes), currencyDigits);
  if (!offer.ok) return offer;
  return { ok: true, pack: offer.pack, title: found.promotion.title, itemPrice: offer.itemPrice, minutes: offer.minutes };
}

// The shop's wall clock, "YYYY-MM-DDTHH:MM", for an instant; and back.
function wallClock(instant: Date | null): string {
  if (!instant) return '';
  return `${today(shop.timeZone, () => instant)}T${wallTime(instant, shop.timeZone)}`;
}

function instantOf(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return value === undefined ? undefined : null;
  const match = typeof value === 'string' ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value) : null;
  if (!match) return value;
  try {
    return zonedInstant(match[1], match[2], shop.timeZone).toISOString();
  } catch {
    return value;
  }
}

function statusOf(promotion: Promotion, now: Date): PromotionStatus {
  if (promotion.active) return 'active';
  if (promotion.activateAt && promotion.activateAt.getTime() > now.getTime()) return 'scheduled';
  return 'inactive';
}

function adminView(promotion: Promotion, now = new Date()): AdminPromotion {
  return {
    id: promotion._id,
    title: promotion.title,
    conditions: promotion.conditions,
    itemSlugs: promotion.itemSlugs,
    categorySlugs: promotion.categorySlugs,
    allItems: promotion.allItems,
    packSize: promotion.packSize,
    discountPercent: promotion.discountPercent,
    active: promotion.active,
    status: statusOf(promotion, now),
    activateAt: wallClock(promotion.activateAt),
    deactivateAt: wallClock(promotion.deactivateAt),
    image: promotion.image ? { src: imageSource(promotion) as string, mimeType: promotion.image.mimeType, bytes: promotion.image.bytes } : null,
    createdAt: promotion.createdAt.toISOString(),
    itemCount: coveredItems(promotion, catalogue.index()).length,
  };
}

// The owner's form, with schedule times read on the shop's wall clock.
function input(body: unknown): unknown {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return body;
  const fields = { ...(body as Record<string, unknown>) };
  for (const key of ['activateAt', 'deactivateAt']) {
    if (key in fields) fields[key] = instantOf(fields[key]);
  }
  return fields;
}

export async function allPromotions(): Promise<AdminPromotion[]> {
  const now = new Date();
  return (await (await service()).list()).map((promotion) => adminView(promotion, now));
}

export async function createPromotion(body: unknown): Promise<AdminResult> {
  if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
  const result = await (await service()).create(input(body));
  return result.ok ? { ok: true, promotion: adminView(result.promotion) } : result;
}

export async function updatePromotion(promotionId: unknown, body: unknown): Promise<AdminResult> {
  if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
  const result = await (await service()).update(promotionId, input(body));
  return result.ok ? { ok: true, promotion: adminView(result.promotion) } : result;
}

export async function switchPromotion(promotionId: unknown, active: unknown): Promise<AdminResult> {
  if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
  const result = await (await service()).setActive(promotionId, active);
  return result.ok ? { ok: true, promotion: adminView(result.promotion) } : result;
}

export async function removePromotion(promotionId: unknown): Promise<{ ok: true } | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' }> {
  if (!settings.promotions) return { ok: false, code: 'NOT_OFFERED' };
  return (await service()).remove(promotionId);
}

// What a pack would cost for the first service the form covers, before the promotion is saved.
export function previewPack(body: unknown, language: string): { itemCount: number; first: CoveredItem | null } | null {
  const checked = validatePromotionInput(body, installedSettings(), true);
  if (!checked.ok) return null;
  const { itemSlugs = [], categorySlugs = [], allItems = false, packSize = 1, discountPercent = 1 } = checked.value;
  const draft = { itemSlugs, categorySlugs, allItems, packSize, discountPercent } as Promotion;
  const covered = coveredItems(draft, catalogue.index());
  const first = covered.length ? catalogue.item(covered[0].slug, language) : null;
  return { itemCount: covered.length, first: first ? { slug: first.slug, categorySlug: first.categorySlug, name: first.title, rows: rows(first.options, draft, language) } : null };
}

export function promotionLimits(): PromotionLimits {
  const { maximumPackSize, maximumImageBytes, imageTypes } = installedSettings();
  return { maximumPackSize, maximumImageBytes, imageTypes, timeZone: shop.timeZone };
}
