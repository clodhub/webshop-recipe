// Appointment policy using the location provider's public distance operation.
import { distanceKm } from '../../components/home-visits/web/index.ts';

export type HomeVisitSettings = { radiusKm: number; calloutFee: number; travelMinutes: number; minimumMinutes: number; gapMinutes: number };
export type Eligibility = { status: 'eligible' } | { status: 'duration_shortfall'; totalMinutes: number } | { status: 'ineligible' };
export type Quote = { ok: true; distanceKm: number; calloutFee: number; travelMinutes: number } | { ok: false; code: 'OUTSIDE_AREA'; distanceKm: number };
type Point = { lat: number; lng: number };

function whole(value: number, name: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} is a nonnegative whole number`);
  return value;
}

export function eligibility(lines: Array<{ itemSlug: string; minutes: number }>, eligibleSlugs: readonly string[], options: { minimumMinutes: number; gapMinutes: number }): Eligibility {
  const minimum = whole(options.minimumMinutes, 'minimumMinutes');
  const gap = whole(options.gapMinutes, 'gapMinutes');
  if (!lines.length || !lines.every((line) => eligibleSlugs.includes(line.itemSlug))) return { status: 'ineligible' };
  const totalMinutes = lines.reduce((sum, line) => sum + whole(line.minutes, 'minutes'), 0) + gap * (lines.length - 1);
  return totalMinutes < minimum ? { status: 'duration_shortfall', totalMinutes } : { status: 'eligible' };
}

export function quote(base: Point, point: Point, options: { radiusKm: number; calloutFee: number; travelMinutes: number }): Quote {
  if (!Number.isFinite(options.radiusKm) || options.radiusKm < 0) throw new RangeError('radiusKm is nonnegative and finite');
  const calloutFee = whole(options.calloutFee, 'calloutFee');
  const travelMinutes = whole(options.travelMinutes, 'travelMinutes');
  const distance = distanceKm(base, point);
  return distance > options.radiusKm ? { ok: false, code: 'OUTSIDE_AREA', distanceKm: distance }
    : { ok: true, distanceKm: distance, calloutFee, travelMinutes };
}

export const DEFAULT_SETTINGS: HomeVisitSettings = { radiusKm: 25, calloutFee: 5000, travelMinutes: 30, minimumMinutes: 60, gapMinutes: 5 };
export function settingsFrom(raw: Partial<Record<keyof HomeVisitSettings, unknown>>): HomeVisitSettings {
  const result = { ...DEFAULT_SETTINGS };
  const maximum = { radiusKm: 1000, calloutFee: 10_000_000, travelMinutes: 240, minimumMinutes: 1440, gapMinutes: 120 };
  for (const name of Object.keys(result) as Array<keyof HomeVisitSettings>) {
    const given = raw[name];
    if (given === undefined) continue;
    const value = typeof given === 'string' && /^\d+$/.test(given) ? Number(given) : given;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < (name === 'radiusKm' ? 1 : 0) || value > maximum[name]) {
      throw new RangeError(`${name} is outside its range`);
    }
    result[name] = value;
  }
  return result;
}
