// The alpha byte, floor(alpha × 255 + 0.5) (README 1.7): the fixtures of fixtures/alpha-bytes.json, and every alpha in the examples,
// colours and shadows, resolved to its byte and drawn over the base with byte ÷ 255.
import { CHECKS, examples, read } from "./lib.mjs";
import * as R from "./reference.mjs";

export async function check(t) {
  const { cases } = read(`${CHECKS}/fixtures/alpha-bytes.json`);
  for (const { alpha, byte } of cases) t.ok(R.alphaByte(alpha) === byte, `alpha ${alpha} gives ${R.alphaByte(alpha)}, not ${byte}`);
  const withByte = (hex, alpha) => hex + R.alphaByte(alpha).toString(16).padStart(2, "0");
  let count = 0;
  for (const [name, file] of Object.entries(examples)) {
    const tokens = R.resolve(file);
    const base = R.parse(tokens.colour.surface.base);
    const seen = [];
    const visit = (node, path) => {
      if (node && typeof node === "object" && node.$type === "color") { if (node.$value.alpha !== undefined) seen.push([path, node.$value]); return; }
      if (node && typeof node === "object" && !Array.isArray(node)) for (const [k, child] of Object.entries(node)) if (!k.startsWith("$")) visit(child, path ? `${path}.${k}` : k);
    };
    visit(file.colour, "");
    const notes = [];
    for (const [path, v] of seen) {
      const resolved = R.get(tokens.colour, path);
      t.ok(resolved === withByte(v.hex, v.alpha), `${name} colour.${path}: ${resolved}`);
      const a = R.alphaByte(v.alpha) / 255, fg = R.parse(resolved), drawn = R.over(resolved, base);
      t.ok(["r", "g", "b"].every((ch) => drawn[ch] === Math.floor(fg[ch] * a + base[ch] * (1 - a) + 0.5)), `${name} colour.${path} drawn over the base`);
      notes.push(`colour.${path} ${v.alpha} as ${R.alphaByte(v.alpha)}`);
    }
    for (const [key, token] of Object.entries(file.shadow)) token.$value.forEach((shadow, i) => {
      if (shadow.color.alpha === undefined) return;
      t.ok(tokens.shadow[key][i].colour === withByte(shadow.color.hex, shadow.color.alpha), `${name} shadow.${key}: ${tokens.shadow[key][i].colour}`);
      notes.push(`shadow.${key} ${shadow.color.alpha} as ${R.alphaByte(shadow.color.alpha)}`);
    });
    count += notes.length;
    t.detail(`${name}: ${notes.join(", ")}`);
  }
  t.facts = { fixtures: cases.length, alphas: count };
  t.summary = `${cases.length} byte fixtures (${cases.map((c) => `${c.alpha} gives ${c.byte}`).join(", ")}); the examples' ${count} alphas resolve to their bytes and are drawn over the base with byte ÷ 255`;
}
