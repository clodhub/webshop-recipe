// The colour arithmetic, exact to the bit: the luminance table fixtures/linear.json against its formula; adjustLightness and
// withLightness against fixtures/hsl.json (every grey, the coloured half cases); readablePairs against fixtures/readable-pairs.json,
// exact ratios; shellPalette against fixtures/palette.json, the translucent look showing each ground.
import { readFileSync } from "node:fs";
import { CHECKS, look, read } from "./lib.mjs";
import * as R from "./reference.mjs";

export async function check(t) {
  const table = read(`${CHECKS}/fixtures/linear.json`);
  t.ok(table.threshold === 0.04045 && table.values.length === 256, "linear.json: 256 values and the threshold 0.04045");
  let linear = 0;
  for (let byte = 0; byte < 256; byte++) {
    const v = byte / 255;
    if (t.ok(table.values[byte] === (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), `linear.json: byte ${byte}`)) linear++;
  }
  const written = readFileSync(`${CHECKS}/fixtures/linear.json`, "utf8").split('"values": [')[1].match(/[0-9.]+/g);
  const significant = (n) => (/^0\.0+$/.test(n) ? n.replace(".", "").length : n.replace(".", "").replace(/^0+/, "").length);
  t.ok(written.length === 256 && written.every((n) => significant(n) === 17), "linear.json: values not written with 17 significant digits");
  t.ok(R.LINEAR.length === 256 && R.LINEAR.every((v, i) => v === table.values[i]), "the reference does not read linear.json");

  const hsl = read(`${CHECKS}/fixtures/hsl.json`);
  let greys = 0;
  for (const grey of hsl.greys) for (const delta of ["+0.1", "-0.1", "+0.2", "-0.2"]) {
    if (t.ok(R.hexOf(R.adjustLightness(grey.colour, Number(delta))) === grey[delta], `adjustLightness(${grey.colour}, ${delta}) is not ${grey[delta]}`)) greys++;
  }
  t.ok(hsl.greys.length === 256 && hsl.greys.find((g) => g.colour === "#282828")?.["-0.1"] === "#0e0e0e", "hsl.json: not every grey, or #282828 at -0.1 is not #0e0e0e");
  let halves = 0;
  for (const item of hsl.halves) {
    const result = R.hexOf(R.adjustLightness(item.colour, item.delta));
    if (t.ok(result === item.result && item.halves.every((h) => R.parse(result)[h.channel] === h.byte), `adjustLightness(${item.colour}, ${item.delta}) gives ${result}, not ${item.result}`)) halves++;
  }
  t.ok(hsl.halves.some((h) => h.colour === "#57270f" && h.delta === 0.1), "hsl.json has no #57270f at +0.1");
  for (const item of hsl.withLightness) t.ok(R.hexOf(R.withLightness(item.colour, item.lightness)) === item.result, `withLightness(${item.colour}, ${item.lightness})`);
  const roundedDown = hsl.halves.flatMap((h) => h.halves).filter((h) => h.byte === Number(h.exact.split(".")[0])).length;

  const pairs = read(`${CHECKS}/fixtures/readable-pairs.json`);
  let ratios = 0;
  for (const item of pairs.looks) {
    const got = R.pairsFor(R.resolve(look(item.look)));
    if (t.ok(JSON.stringify(got) === JSON.stringify(item.pairs), `${item.look}: readablePairs differ from the fixture`)) ratios += got.length;
    t.ok(got.some((p) => p.ratio !== R.floor2(p.ratio)), `${item.look}: readablePairs rounds its ratios`);
  }

  const palettes = read(`${CHECKS}/fixtures/palette.json`);
  for (const item of palettes.looks) {
    const palette = R.shellPalette(R.resolve(look(item.look)));
    t.ok(palette.dark === item.dark && JSON.stringify(palette.numbers) === JSON.stringify(item.numbers), `${item.look}: the palette differs from the fixture`);
  }
  // The translucent look shows the grounds: drawn over the base instead, error, outline, outlineVariant and onSurface would differ.
  // outline is text.muted, the control boundary, and outlineVariant border.default, the decorative line (README 1.11).
  const tokens = R.resolve(look("translucent"));
  const base = R.parse(tokens.colour.surface.base), panel = R.over(tokens.colour.surface.default, base);
  const numbers = palettes.looks.find((p) => p.look === "translucent").numbers;
  const argb = (c) => ((255 << 24) | (c.r << 16) | (c.g << 8) | c.b) >>> 0;
  for (const [role, colour] of [["error", tokens.colour.status.error], ["outline", tokens.colour.text.muted], ["outlineVariant", tokens.colour.border.default],
    ["onSurface", tokens.colour.text.primary]]) {
    t.ok(numbers[role] === argb(R.over(colour, panel)) && numbers[role] !== argb(R.over(colour, base)), `translucent: ${role} is not drawn over the panel, or the base would give the same number`);
  }
  t.facts = { linear, greys, halves, roundedDown, ratios, palettes: palettes.looks.length };
  t.summary = `linear.json's ${linear} values equal their formula; adjustLightness gives hsl.json's ${greys} grey results and ${halves} half cases (${roundedDown} halves rounded down in 64-bit floating point); readablePairs gives the ${ratios} exact ratios of readable-pairs.json; shellPalette gives palette.json's ${palettes.looks.length} palettes, the translucent look's error, outline (text.muted), outlineVariant (border.default) and onSurface drawn over the panel`;
}
