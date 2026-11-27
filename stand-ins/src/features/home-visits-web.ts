// Stand-in for the browser's home visit rules when the design leaves out the home-visits slot: no basket qualifies.
type Point = { lat: number; lng: number };

export const homeVisitsWebOffered = false;

export function distanceKm(a: Point, b: Point): number {
  void a;
  void b;
  return 0;
}

export function eligibility(
  lines: Array<{ itemSlug: string; minutes: number }>,
  eligibleSlugs: readonly string[],
  options: { minimumMinutes: number; gapMinutes: number },
): { status: 'eligible' } | { status: 'duration_shortfall'; totalMinutes: number } | { status: 'ineligible' } {
  void lines;
  void eligibleSlugs;
  void options;
  return { status: 'ineligible' };
}

export function quote(
  base: Point,
  point: Point,
  options: { radiusKm: number; calloutFee: number; travelMinutes: number },
): { ok: true; distanceKm: number; calloutFee: number; travelMinutes: number } | { ok: false; code: 'OUTSIDE_AREA'; distanceKm: number } {
  void base;
  void point;
  void options;
  return { ok: false, code: 'OUTSIDE_AREA', distanceKm: 0 };
}
