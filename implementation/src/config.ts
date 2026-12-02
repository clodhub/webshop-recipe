import { rawSettings } from './settings.ts';

export type ShopSettings = {
  siteAddress: string;
  defaultLanguage: string;
  booking: boolean;
  homeVisits: boolean;
  giftCards: boolean;
  promotions: boolean;
  memberPricing: boolean;
  live: boolean;
};

export const DEFAULT_SETTINGS: ShopSettings = {
  siteAddress: 'http://localhost:3000',
  defaultLanguage: 'en',
  booking: true,
  homeVisits: false,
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
  return {
    siteAddress,
    defaultLanguage,
    booking: flag(raw.booking, DEFAULT_SETTINGS.booking, 'booking'),
    homeVisits: flag(raw.homeVisits, DEFAULT_SETTINGS.homeVisits, 'homeVisits'),
    giftCards: flag(raw.giftCards, DEFAULT_SETTINGS.giftCards, 'giftCards'),
    promotions: flag(raw.promotions, DEFAULT_SETTINGS.promotions, 'promotions'),
    memberPricing: flag(raw.memberPricing, DEFAULT_SETTINGS.memberPricing, 'memberPricing'),
    live: flag(raw.live, DEFAULT_SETTINGS.live, 'live'),
  };
}

export const settings: ShopSettings = settingsFrom(rawSettings);

// The site runs on this machine: payments and email may run simulated, and secure cookies are not required.
export function isLocal(address: string = settings.siteAddress): boolean {
  const host = new URL(address).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}
