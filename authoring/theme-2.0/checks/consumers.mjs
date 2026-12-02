// What OurPoker's consumers implement under the draft: their documented extras, the defaults they derive from the core roles
// with the theme's colour helpers, and their own readable pairs.
import { adjustLightness, contrast, extraColour, hexOf, mix, over, parse, withLightness } from "./reference.mjs";

// table-layout: table and tableEdge.
export function tableColours(tokens) {
  const c = tokens.colour, base = parse(c.surface.base);
  const table = extraColour(tokens, "table") ?? hexOf(withLightness(c.action.primary, 0.2));
  const edge = extraColour(tokens, "tableEdge") ?? c.action.primary;
  return { table: hexOf(over(table, base)), tableEdge: hexOf(over(edge, base)) };
}

// card-graphics: paper, paperText and paperAccent.
export function cardColours(tokens) {
  const c = tokens.colour, base = parse(c.surface.base), dark = tokens.scheme === "dark";
  const panel = over(c.surface.default, base), text = over(c.text.primary, base);
  const paper = hexOf(over(extraColour(tokens, "paper") ?? hexOf(dark ? text : panel), base));
  const ink = hexOf(over(extraColour(tokens, "paperText") ?? hexOf(dark ? base : text), parse(paper)));
  let accent = extraColour(tokens, "paperAccent");
  if (accent === null) {
    const error = over(c.status.error, parse(paper));
    accent = ink;
    for (let k = 0; k <= 10; k++) {
      const m = mix(error, parse(ink), k / 10);
      if (contrast(m, parse(paper)) >= 4.5) { accent = hexOf(m); break; }
    }
  }
  return { paper, paperText: ink, paperAccent: hexOf(over(accent, parse(paper))) };
}

// animated-background: backgroundGlyph, backgroundGlow and backgroundSpeck.
export function backgroundColours(tokens) {
  const c = tokens.colour, base = parse(c.surface.base), dark = tokens.scheme === "dark";
  const pick = (name, fallback) => hexOf(over(extraColour(tokens, name) ?? fallback, base));
  return {
    fill: c.surface.base,
    glyph: pick("backgroundGlyph", c.action.primary),
    glow: pick("backgroundGlow", hexOf(adjustLightness(c.action.primary, dark ? 0.1 : -0.1))),
    speck: pick("backgroundSpeck", c.text.primary),
    vignette: dark ? "#000000" : hexOf(over(c.text.primary, base)),
    vignetteAlpha: dark ? 0.75 : 0.15,
  };
}

// card-graphics' and table-layout's readable pairs.
export function consumerPairs(tokens) {
  const cards = cardColours(tokens), table = tableColours(tokens);
  const pair = (foreground, fg, background, bg, minimum) => {
    const ratio = contrast(fg, parse(bg));
    return { foreground, background, ratio: Math.floor(ratio * 100) / 100, minimum, passes: ratio >= minimum };
  };
  return [
    pair("paperText", cards.paperText, "paper", cards.paper, 4.5),
    pair("paperAccent", cards.paperAccent, "paper", cards.paper, 4.5),
    pair("paper", cards.paper, "table", table.table, 3),
  ];
}
