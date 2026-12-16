// The shop's own content: content/shop.json, and the catalogue and pages that scripts/build-content.ts generates.
import generated from '../generated/content.json';
import shopFile from '../../content/shop.json';
import { catalogueQuery, type Catalogue } from '../features/catalogue.ts';
import { localised } from '../features/language.ts';

export type LocalText = Record<string, string>;
export type Window = { open: string; close: string };
export type Schedule = { id: string; name?: LocalText; hours: Record<string, Window[]>; byAppointmentDays?: number[] };
export type BookingCalendar = { timeZone: string; schedules: Schedule[]; defaultSchedule: string };

export type Shop = {
  format: 1;
  name: string;
  legalName?: string;
  tagline: LocalText;
  description: LocalText;
  email: string;
  phone?: string;
  whatsapp?: string;
  address?: { street?: string; city?: string; postalCode?: string; region?: string; country: string };
  geo?: { lat: number; lng: number };
  timeZone: string;
  priceRange?: string;
  images: { logo?: string; hero?: string; heroAlt?: LocalText };
  featured: string[];
  testimonials: Array<{ quote: LocalText; name: string; rating?: number }>;
  hours: BookingCalendar;
  homeVisits?: { items: string[] };
  social?: Array<{ label: string; href: string }>;
};

export const shop = shopFile as Shop;

type Page = { title: string; html: string };
type Generated = { catalogues: Record<string, Catalogue>; pages: Record<string, Record<string, Page>>; legal: Record<string, Record<string, Page>> };
const content = generated as unknown as Generated;

export const catalogue = catalogueQuery(content.catalogues);

export function page(name: string, language: string): Page | null {
  return content.pages[name]?.[language] ?? null;
}

export function legalPage(name: string, language: string): Page | null {
  return content.legal[name]?.[language] ?? null;
}

export const legalPages = (): string[] => Object.keys(content.legal);

export function postalAddress(): string {
  const address = shop.address;
  if (!address) return '';
  return [address.street, [address.postalCode, address.city].filter(Boolean).join(' '), address.region].filter(Boolean).join(', ');
}

export const text = localised;
