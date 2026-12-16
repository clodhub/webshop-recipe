// The content step's rule for the shop's map position (`geo` in content/shop.json, from the `position` answer): a shop
// that offers home visits has one, because the booking page measures each home visit from it and offers none without it;
// and a position that is there reads as a latitude and a longitude in degrees, which the pages' structured data needs.
const degrees = (value: unknown, limit: number) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;

// The refusal's lines, none when the content keeps the rule: what is wrong with `geo`, then what to do. `homeVisits` is
// whether the shop offers home visits; `file` is the shop file, as the lines name it.
export function positionRule(shop: { geo?: unknown }, homeVisits: boolean, file = 'content/shop.json'): string[] {
  const geo = shop.geo as { lat?: unknown; lng?: unknown } | null | undefined;
  if (geo === undefined ? !homeVisits : geo !== null && typeof geo === 'object' && degrees(geo.lat, 90) && degrees(geo.lng, 180)) return [];
  return [
    geo === undefined ? `content: the shop offers home visits, but ${file} has no map position:` : `content: the map position in ${file} does not read:`,
    geo === undefined ? '  geo is missing' : `  geo is ${JSON.stringify(geo)}, not a latitude and a longitude in degrees`,
    `Write geo from the position answer, as {"lat": 40.4168, "lng": -3.7038} ("Writing the shop's content" in the web shop recipe's INSTRUCTIONS.md), then build again.`,
  ];
}
