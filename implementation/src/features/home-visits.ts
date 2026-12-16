// Home visits (the home-visits slot): the shop's point and the services it offers at home from content/shop.json, and the
// geocoding service the developer chose (GEOCODER_URL and GEOCODER_USER_AGENT; without them the customer places the pin).
import * as homeVisits from '../../components/home-visits/server/index.ts';
import * as policy from './home-visit-policy.ts';
import { settings } from '../config.ts';
import { shop } from '../content/index.ts';
import { isPreviewDeployment } from '../deployment.ts';

export type Point = { lat: number; lng: number };
export type HomeVisitTerms = { base: Point; eligibleSlugs: string[]; settings: policy.HomeVisitSettings };
export type HomeVisitsForBooking = typeof homeVisits & typeof policy & HomeVisitTerms;

export const homeVisitsOffered = true;

// What the booking page and the reservations component need: null when the site offers no home visits or the shop has no point.
export function homeVisitTerms(): HomeVisitTerms | null {
  if (!settings.homeVisits || !shop.geo || !shop.homeVisits?.items.length) return null;
  return { base: { lat: shop.geo.lat, lng: shop.geo.lng }, eligibleSlugs: [...shop.homeVisits.items],
    settings: policy.settingsFrom({ ...shop.homeVisits, radiusKm: settings.homeVisitRadiusKm, calloutFee: settings.homeVisitFee }) };
}

export function homeVisitsForBooking(): HomeVisitsForBooking | undefined {
  const terms = homeVisitTerms();
  return terms ? { ...homeVisits, ...policy, ...terms } : undefined;
}

export function geocodingConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return !isPreviewDeployment(env) && Boolean(env.GEOCODER_URL && env.GEOCODER_USER_AGENT);
}

export type GeocodeOutcome = { ok: true; point: Point | null } | { ok: false; code: 'NOT_CONFIGURED' | 'INVALID_ADDRESS' };

export async function geocodeAddress(raw: unknown): Promise<GeocodeOutcome> {
  if (isPreviewDeployment()) return { ok: false, code: 'NOT_CONFIGURED' };
  const endpoint = process.env.GEOCODER_URL;
  const userAgent = process.env.GEOCODER_USER_AGENT;
  if (!endpoint || !userAgent) return { ok: false, code: 'NOT_CONFIGURED' };
  const fields = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const text = (value: unknown, limit: number) => (typeof value === 'string' ? value.trim().slice(0, limit) : '');
  const address = { street: text(fields.street, 200), city: text(fields.city, 100), postalCode: text(fields.postalCode, 20) };
  if (!address.street || !address.city || !address.postalCode) return { ok: false, code: 'INVALID_ADDRESS' };
  try {
    return { ok: true, point: await homeVisits.geocode(address, { endpoint, userAgent }) };
  } catch (error) {
    console.error('Geocoding is not set up correctly (GEOCODER_URL, GEOCODER_USER_AGENT):', error);
    return { ok: false, code: 'NOT_CONFIGURED' };
  }
}
