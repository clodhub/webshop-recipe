import { rawSettings } from './settings.ts';
import { isPreviewDeployment, previewSiteAddress } from './deployment.ts';

export type ShopSettings = {
  siteAddress: string;
  defaultLanguage: string;
  booking: boolean;
  bookingState: 'sqlite' | 'postgres';
  homeVisits: boolean;
  homeVisitRadiusKm: number;
  homeVisitFee: number;
  giftCards: boolean;
  promotions: boolean;
  memberPricing: boolean;
  live: boolean;
};

export const DEFAULT_SETTINGS: ShopSettings = {
  siteAddress: 'http://localhost:3000',
  defaultLanguage: 'en',
  booking: true,
  bookingState: 'sqlite',
  homeVisits: false,
  homeVisitRadiusKm: 25,
  homeVisitFee: 5000,
  giftCards: true,
  promotions: true,
  memberPricing: false,
  live: false,
};

const unrendered = (value: string) => /^\{\{[A-Za-z][A-Za-z0-9_.-]*\}\}$/.test(value);

function flag(value: string, fallback: boolean, name: string): boolean {
  if (unrendered(value)) return fallback;
  if (value !== 'true' && value !== 'false') throw new RangeError(`${name} is true or false`);
  return value === 'true';
}

export function settingsFrom(raw: Record<keyof ShopSettings, string>): ShopSettings {
  const siteAddress = unrendered(raw.siteAddress) ? DEFAULT_SETTINGS.siteAddress : raw.siteAddress.replace(/\/+$/, '');
  if (!/^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?(\/[A-Za-z0-9_/-]*)?$/.test(siteAddress)) throw new RangeError('siteAddress is an http or https address');
  const defaultLanguage = unrendered(raw.defaultLanguage) ? DEFAULT_SETTINGS.defaultLanguage : raw.defaultLanguage;
  const bookingState = raw.bookingState === undefined || unrendered(raw.bookingState) ? 'sqlite' : raw.bookingState;
  if (!['sqlite', 'postgres'].includes(bookingState)) throw new RangeError('bookingState is sqlite or postgres');
  const integer = (name: 'homeVisitRadiusKm' | 'homeVisitFee', maximum: number) => {
    const value = raw[name];
    if (value === undefined || unrendered(value)) return DEFAULT_SETTINGS[name];
    if (!/^\d+$/.test(value) || Number(value) > maximum || Number(value) < (name === 'homeVisitRadiusKm' ? 1 : 0)) throw new RangeError(`${name} is outside its range`);
    return Number(value);
  };
  return {
    siteAddress,
    defaultLanguage,
    booking: flag(raw.booking, DEFAULT_SETTINGS.booking, 'booking'),
    bookingState: bookingState as ShopSettings['bookingState'],
    homeVisits: flag(raw.homeVisits, DEFAULT_SETTINGS.homeVisits, 'homeVisits'),
    homeVisitRadiusKm: integer('homeVisitRadiusKm', 1000),
    homeVisitFee: integer('homeVisitFee', 10_000_000),
    giftCards: flag(raw.giftCards, DEFAULT_SETTINGS.giftCards, 'giftCards'),
    promotions: flag(raw.promotions, DEFAULT_SETTINGS.promotions, 'promotions'),
    memberPricing: flag(raw.memberPricing, DEFAULT_SETTINGS.memberPricing, 'memberPricing'),
    live: flag(raw.live, DEFAULT_SETTINGS.live, 'live'),
  };
}

const installed = settingsFrom(rawSettings);
export const settings: ShopSettings = isPreviewDeployment()
  ? { ...installed, live: false, siteAddress: previewSiteAddress() } : installed;

// The site runs on this machine: payments and email may run simulated, and secure cookies are not required.
export function isLocal(address: string = settings.siteAddress): boolean {
  const host = new URL(address).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}
