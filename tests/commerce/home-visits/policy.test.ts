import assert from "node:assert/strict";
import test from "node:test";
import { eligibility, quote } from "../../../implementation/src/features/home-visit-policy.ts";
import { distances, shop } from "./fixtures/source-distances.ts";

test("eligibility: every line offered at home, and long enough with the gaps between lines", () => {
  const atHome = ["example-service-1", "example-service-3"];
  const options = { minimumMinutes: 60, gapMinutes: 5 };
  assert.deepEqual(eligibility([], atHome, options), { status: "ineligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 60 }], atHome, options), { status: "eligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 45 }], atHome, options), { status: "duration_shortfall", totalMinutes: 45 });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 30 }, { itemSlug: "example-service-3", minutes: 25 }], atHome, options), { status: "eligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 30 }, { itemSlug: "example-service-3", minutes: 20 }], atHome, options),
    { status: "duration_shortfall", totalMinutes: 55 });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 90 }, { itemSlug: "example-service-2", minutes: 60 }], atHome, options), { status: "ineligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-2", minutes: 30 }], atHome, options), { status: "ineligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 30 }], atHome, { minimumMinutes: 0, gapMinutes: 0 }), { status: "eligible" });
  assert.deepEqual(eligibility([{ itemSlug: "example-service-1", minutes: 60 }], [], options), { status: "ineligible" });
  assert.throws(() => eligibility([{ itemSlug: "example-service-1", minutes: 60 }], atHome, { minimumMinutes: -1, gapMinutes: 5 }), RangeError);
  assert.throws(() => eligibility([{ itemSlug: "example-service-1", minutes: 60.5 }], atHome, options), RangeError);
});

test("quote: the callout fee and travel time within the radius, OUTSIDE_AREA beyond it", () => {
  const options = { radiusKm: 25, calloutFee: 5000, travelMinutes: 30 };
  const inside = distances.find((point) => point.name === "a point just inside 25 km north")!;
  const outside = distances.find((point) => point.name === "a point just outside 25 km north")!;
  assert.deepEqual(quote(shop, inside, options), { ok: true, distanceKm: inside.km, calloutFee: 5000, travelMinutes: 30 });
  assert.deepEqual(quote(shop, outside, options), { ok: false, code: "OUTSIDE_AREA", distanceKm: outside.km });
  assert.deepEqual(quote(shop, shop, options), { ok: true, distanceKm: 0, calloutFee: 5000, travelMinutes: 30 });
  // Exactly at the radius is inside, as the source refused only distances greater than the radius.
  assert.equal(quote(shop, inside, { ...options, radiusKm: inside.km }).ok, true);
  assert.deepEqual(quote(shop, inside, { radiusKm: 30, calloutFee: 0, travelMinutes: 0 }), { ok: true, distanceKm: inside.km, calloutFee: 0, travelMinutes: 0 });
  for (const bad of [{ ...options, radiusKm: -1 }, { ...options, radiusKm: Number.NaN }, { ...options, calloutFee: 50.5 }, { ...options, travelMinutes: -30 }]) {
    assert.throws(() => quote(shop, inside, bad), RangeError, JSON.stringify(bad));
  }
});
