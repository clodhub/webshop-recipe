// Stand-in for the promotions feature when the design leaves out the promotions slot: there are none to show or sell.
export type LocalText = Record<string, string>;
export type PromotionView = { id: string; title: string; conditions: string; packSize: number; discountPercent: number; image: string | null };
export type PackRow = { label: string; minutes: number | null; full: string; pack: string };
export type CoveredItem = { slug: string; categorySlug: string; name: string; rows: PackRow[] };
export type PromotionListing = PromotionView & { items: CoveredItem[] };
export type PromotionOffer = { id: string; title: string; conditions: string; packSize: number; discountPercent: number; rows: PackRow[] };
export type PackOffer = { promotionId: string; packSize: number; discountPercent: number; price: number };
export type PromotionPack =
  | { ok: true; pack: PackOffer; title: LocalText; itemPrice: number; minutes: number }
  | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' | 'INACTIVE' | 'UNKNOWN_ITEM' | 'NOT_COVERED' | 'UNKNOWN_OPTION' };
export type PackPrice = { label: string; minutes: number; single: number; pack: number };
export type PromotionPrices = PromotionView & { items: Array<{ slug: string; categorySlug: string; name: string; options: PackPrice[] }> };
export type PromotionStatus = 'active' | 'scheduled' | 'inactive';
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

export const promotionsOffered = false;

export async function featuredPromotions(_language: string): Promise<PromotionView[]> {
  return [];
}

export async function activePromotions(_language: string): Promise<PromotionListing[]> {
  return [];
}

export async function promotionListing(_promotionId: unknown, _language: string): Promise<{ ok: true; promotion: PromotionListing } | { ok: false; code: 'NOT_FOUND' | 'INACTIVE' }> {
  return { ok: false, code: 'NOT_FOUND' };
}

export async function promotionOffer(_promotionId: unknown, _itemSlug: unknown, _language: string): Promise<{ ok: true; offer: PromotionOffer } | { ok: false; code: 'NOT_FOUND' | 'INACTIVE' | 'NOT_COVERED' }> {
  return { ok: false, code: 'NOT_FOUND' };
}

export async function promotionPack(_promotionId: unknown, _itemSlug: unknown, _minutes: unknown): Promise<PromotionPack> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function allPromotions(): Promise<AdminPromotion[]> {
  return [];
}

export async function createPromotion(_body: unknown): Promise<AdminResult> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function updatePromotion(_promotionId: unknown, _body: unknown): Promise<AdminResult> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function switchPromotion(_promotionId: unknown, _active: unknown): Promise<AdminResult> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export async function removePromotion(_promotionId: unknown): Promise<{ ok: true } | { ok: false; code: 'NOT_OFFERED' | 'NOT_FOUND' }> {
  return { ok: false, code: 'NOT_OFFERED' };
}

export function previewPack(_body: unknown, _language: string): { itemCount: number; first: CoveredItem | null } | null {
  return null;
}

export function promotionLimits(): PromotionLimits {
  return { maximumPackSize: 100, maximumImageBytes: 524288, imageTypes: ['jpeg', 'png', 'webp', 'gif'], timeZone: 'UTC' };
}

export async function activePromotionPrices(_language: string): Promise<PromotionPrices[]> {
  return [];
}
