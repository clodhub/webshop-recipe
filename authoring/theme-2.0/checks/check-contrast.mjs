// Readable colours: the theme's 32 readable pairs (README 1.6), 29 of text and 3 of control boundaries, and the consumers' 3 (section
// 3), every example as written and with core colours only; the palette's 7 pairs and the colour table (1.11); the derived roles, never
// an extra (1.4).
import { bare, examples } from "./lib.mjs";
import * as R from "./reference.mjs";
import { cardColours, consumerPairs, tableColours } from "./consumers.mjs";

export async function check(t) {
  let lowest = { ratio: 99 }, lowestBoundary = { ratio: 99 }, lowestConsumer = { ratio: 99 };
  for (const [name, file] of Object.entries(examples)) {
    for (const [variant, input] of [["as written", file], ["with core colours only", bare(file)]]) {
      const tokens = R.resolve(input);
      for (const p of R.pairsFor(tokens)) {
        t.ok(p.passes, `${name} ${variant}: ${p.foreground} on ${p.background} ${p.ratio}`);
        if (p.kind === "text" && p.ratio < lowest.ratio) lowest = { ...p, look: name, variant };
        if (p.kind === "boundary" && p.ratio < lowestBoundary.ratio) lowestBoundary = { ...p, look: name, variant };
      }
      for (const p of consumerPairs(tokens)) {
        t.ok(p.passes, `${name} ${variant}: ${p.foreground} on ${p.background} ${p.ratio}`);
        if (p.ratio < lowestConsumer.ratio) lowestConsumer = { ...p, look: name, variant };
      }
      const palette = R.shellPalette(tokens);
      for (const [on, ground] of R.PALETTE_PAIRS) t.ok(R.contrast(palette.colours[on], palette.colours[ground]) >= 4.5, `${name} ${variant}: palette ${on} on ${ground}`);
      const table = R.colourTable(tokens);
      t.ok(Object.keys(table).length === 15 && Object.values(table).every((c) => /^#[0-9a-f]{6}$/.test(c)), `${name} ${variant}: the colour table`);
      t.ok(Object.keys(palette.colours).length === 19, `${name} ${variant}: the palette's roles`);
      t.ok(tokens.derived.every((p) => !p.startsWith("colour.extra")), `${name} ${variant}: derived an extra`);
      t.detail(`${name} ${variant}: derives ${tokens.derived.map((p) => `${p.slice(7)} ${R.get(tokens.colour, p.slice(7))}`).join(", ") || "nothing"}; table ${JSON.stringify(tableColours(tokens))}; cards ${JSON.stringify(cardColours(tokens))}`);
    }
  }
  const kinds = Object.groupBy(R.PAIRS, (p) => p[3]);
  t.ok(kinds.text.length === 29 && kinds.boundary.length === 3 && kinds.text.every((p) => p[2] === 4.5) && kinds.boundary.every((p) => p[0] === "text.muted" && p[2] === 3),
    "the pairs are not 29 of text at 4.5 and text.muted's 3 boundaries at 3");
  t.facts = { pairs: R.PAIRS.length, text: kinds.text.length, boundary: kinds.boundary.length, lowest, lowestBoundary, lowestConsumer, paletteRoles: 19, tableEntries: 15 };
  const shown = (p) => R.floor2(p.ratio).toFixed(2);
  const ground = (path) => ({ "colour.surface.base": "the base", "colour.surface.default": "the panel", "colour.surface.raised": "raised areas" })[path] ?? path.slice(7);
  t.summary = `${R.PAIRS.length} pairs pass in every example, as written and with core colours only: ${kinds.text.length} of text, lowest ${shown(lowest)} (${lowest.look}'s ${lowest.foreground.slice(7)} on ${ground(lowest.background)}), and ${kinds.boundary.length} of control boundaries, lowest ${shown(lowestBoundary)} (${lowestBoundary.look}'s ${lowestBoundary.foreground.slice(7)} on ${ground(lowestBoundary.background)}); `
    + `the consumers' 3 pass, lowest ${shown(lowestConsumer)} (${lowestConsumer.look} ${lowestConsumer.variant === "as written" ? "as written" : "without extras"}, ${lowestConsumer.foreground}); the palette's 7 pairs reach 4.5`;
}
