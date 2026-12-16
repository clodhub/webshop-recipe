// Stand-in for home visits when the design leaves out the home-visits slot: no visits are offered.
export type Point = { lat: number; lng: number };
export type HomeVisitTerms = {
  base: Point;
  eligibleSlugs: string[];
  settings: { radiusKm: number; calloutFee: number; travelMinutes: number; minimumMinutes: number; gapMinutes: number };
};

// What callers of homeVisitsForBooking use (reservations and the booking summary), so they compile with this stand-in.
export type HomeVisitsForBooking = HomeVisitTerms & {
  eligibility(lines: Array<{ itemSlug: string; minutes: number }>, eligibleSlugs: readonly string[], options: { minimumMinutes: number; gapMinutes: number }):
    { status: 'eligible' } | { status: 'duration_shortfall'; totalMinutes: number } | { status: 'ineligible' };
  quote(base: Point, point: Point, options: { radiusKm: number; calloutFee: number; travelMinutes: number }):
    { ok: true; distanceKm: number; calloutFee: number; travelMinutes: number } | { ok: false; code: 'OUTSIDE_AREA'; distanceKm: number };
  parseAddress(raw: unknown): { street: string; city: string; postalCode: string; notes: string; lat: number; lng: number } | null;
};

export const homeVisitsOffered = false;

export function homeVisitTerms(): HomeVisitTerms | null {
  return null;
}

export function homeVisitsForBooking(): HomeVisitsForBooking | undefined {
  return undefined;
}

export function geocodingConfigured(): boolean {
  return false;
}

export type GeocodeOutcome = { ok: true; point: Point | null } | { ok: false; code: 'NOT_CONFIGURED' | 'INVALID_ADDRESS' };

export async function geocodeAddress(raw: unknown): Promise<GeocodeOutcome> {
  void raw;
  return { ok: false, code: 'NOT_CONFIGURED' };
}
