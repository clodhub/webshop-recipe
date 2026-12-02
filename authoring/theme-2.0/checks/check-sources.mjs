// The examples against today's sources: noir, ivory and sage against site-theme's themes.ts (colours, type scale, radii, shadows,
// fonts, scheme), apart from the three readability changes and the compact sizes the README states; night and contrast-night against
// the theme and theme-high-contrast providers' themes.json, the background drawing today's colours from the extras; and
// recipe-selection.json against ClodHub's: OurPoker's questions and theme job as classes/prepare_ourpoker_theme_recipe.py builds them,
// every look provider's version and suitability as ClodHub's candidates carry them.
import { readFileSync } from "node:fs";
import { DRAFTS, ROOT, examples, read } from "./lib.mjs";
import * as R from "./reference.mjs";
import { backgroundColours } from "./consumers.mjs";
import { SHOP_CHANGES, SHOP_COMPACT, contrastThemes, pokerThemes, shop } from "./sources.mjs";

const hexOfToken = (token) => token.$value.hex + (token.$value.alpha === undefined ? "" : R.alphaByte(token.$value.alpha).toString(16).padStart(2, "0"));
const SHOP_MAP = { background: "surface.base", surface: "surface.default", raised: "surface.raised", accent: "action.primary", accentLight: "action.primaryHover",
  accentDark: "action.primaryPressed", onAccent: "action.onPrimary", text: "text.primary", textSoft: "text.secondary", muted: "text.muted", border: "border.default",
  success: "status.success", error: "status.error", warning: "status.warning", info: "status.info" };
const STEP = { display: "display", h1: "title", h2: "heading", h3: "subheading", h4: "label", "body-lg": "bodyLarge", body: "body", "body-sm": "bodySmall", caption: "caption" };
const POKER_MAP = { background: "surface.base", surface: "surface.default", edge: "border.default", primary: "action.primary", onPrimary: "action.onPrimary",
  text: "text.primary", muted: "text.muted", danger: "status.error", good: "status.success", warning: "status.warning" };

export async function check(t) {
  const values = {};
  for (const theme of shop.themes) {
    const file = examples[theme.name];
    const changes = SHOP_CHANGES[theme.name] ?? {};
    let checked = 0;
    for (const [old, path] of Object.entries(SHOP_MAP)) {
      const value = hexOfToken(R.get(file.colour, path));
      if (changes[old]) t.ok(value === changes[old] && value !== theme.colour[old], `${theme.name} ${old}: the readability change`);
      else if (t.ok(value === theme.colour[old], `${theme.name} ${old}: ${value} for ${theme.colour[old]}`)) checked++;
    }
    t.ok(theme.colour.borderAccent === theme.colour.accent, `${theme.name}: borderAccent is not the accent`);
    for (const [old, step] of Object.entries(STEP)) {
      const token = file.type[step], v = token.$value, s = theme.scale[old];
      if (t.ok(`${v.fontSize.value}rem` === s.size && String(v.lineHeight) === s.lineHeight && String(v.fontWeight) === s.weight && v.fontFamily === `{font.${s.family}}`, `${theme.name} ${old}`)) checked++;
      t.ok(token.$extensions?.["com.clodhub.theme"]?.compactFontSize?.value === SHOP_COMPACT[step], `${theme.name} ${step}: compact size`);
    }
    for (const [old, now] of Object.entries({ sm: "tag", md: "control", lg: "panel", full: "pill" })) if (t.ok(`${file.radius[now].$value.value}px` === theme.radius[old], `${theme.name} radius ${old}`)) checked++;
    for (const [old, now] of Object.entries({ sm: "raised", md: "floating", lg: "overlay" })) {
      const s = file.shadow[now].$value[0];
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(s.color.hex.slice(i, i + 2), 16));
      const css = `${s.offsetX.value === 0 ? "0" : s.offsetX.value + "px"} ${s.offsetY.value}px ${s.blur.value}px rgba(${r}, ${g}, ${b}, ${Number(s.color.alpha.toFixed(2))})`;
      if (t.ok(css === theme.shadow[old], `${theme.name} shadow ${old}: ${css} for ${theme.shadow[old]}`)) checked++;
      t.ok(R.alphaByte(s.color.alpha) === R.alphaByte(Number(/([\d.]+)\)$/.exec(theme.shadow[old])[1])), `${theme.name} shadow ${old}: alpha byte`);
    }
    if (t.ok(JSON.stringify(file.font.heading.$value) === JSON.stringify(theme.font.heading) && JSON.stringify(file.font.body.$value) === JSON.stringify(theme.font.body), `${theme.name}: fonts`)) checked++;
    if (t.ok(file.$extensions["com.clodhub.theme"].scheme === theme.scheme, `${theme.name}: scheme`)) checked++;
    t.ok(!file.colour.extra, `${theme.name}: carries extras`);
    values[theme.name] = checked + 1;
    t.detail(`${theme.name}: ${checked + 1} values equal site-theme's (with borderAccent as the accent); changed: ${Object.entries(changes).map(([k, v]) => `${k} ${theme.colour[k]} to ${v}`).join(", ")}`);
  }
  for (const [source, name, provider] of [[pokerThemes, "night", "theme"], [contrastThemes, "contrast-night", "theme-high-contrast"]]) {
    const theme = source.themes.find((x) => x.name === "night");
    const file = examples[name];
    let checked = 0;
    for (const [old, path] of Object.entries(POKER_MAP)) if (t.ok(hexOfToken(R.get(file.colour, path)) === theme.colour[old], `${name} ${old}`)) checked++;
    for (const extra of ["table", "tableEdge", "paper", "paperAccent"]) if (t.ok(hexOfToken(file.colour.extra[extra]) === theme.colour[extra], `${name} extra ${extra}`)) checked++;
    if (t.ok(hexOfToken(file.colour.extra.paperText) === theme.colour.onPrimary, `${name}: card ink`)) checked++;
    const b = theme.background;
    for (const [extra, value] of [["backgroundGlyph", b.tint], ["backgroundGlow", b.glow], ["backgroundSpeck", b.speckColour]]) if (t.ok(hexOfToken(file.colour.extra[extra]) === value, `${name} ${extra}`)) checked++;
    const drawn = backgroundColours(R.resolve(file));
    t.ok(drawn.glyph === b.tint && drawn.glow === b.glow && drawn.speck === b.speckColour && drawn.fill === theme.colour.background, `${name}: the background's colours`);
    for (const [old, path] of Object.entries({ xs: "inline.gap", sm: "control.gap", md: "control.padding", lg: "panel.padding", xl: "section.gap" })) if (t.ok(R.get(file.space, path).$value.value === theme.spacing[old], `${name} spacing ${old}`)) checked++;
    for (const [old, now] of Object.entries({ sm: "tag", md: "control", lg: "panel", pill: "pill" })) if (t.ok(file.radius[now].$value.value === theme.radii[old], `${name} radius ${old}`)) checked++;
    for (const [old, now] of Object.entries({ caption: "caption", small: "bodySmall", body: "body", subtitle: "subheading", title: "title", display: "display" })) if (t.ok(file.type[now].$value.fontSize.value * 16 === theme.type[old], `${name} size ${old}`)) checked++;
    values[name] = checked;
    t.detail(`${name}: ${checked} values equal ${provider}'s night; the background draws today's ${b.tint}, ${b.glow}, ${b.speckColour}`);
  }

  const selection = read(`${DRAFTS}/examples/recipe-selection.json`);
  const prepared = readFileSync(`${ROOT}/classes/prepare_ourpoker_theme_recipe.py`, "utf8");
  const block = /text\[:start\] \+ '''([\s\S]*?)''' \+ text\[end:\]/.exec(prepared)?.[1] ?? "";
  const questions = JSON.parse(`[${block.trim().replace(/,$/, "")}]`);
  t.ok(questions.length === 2 && JSON.stringify(selection.ourPoker.questions) === JSON.stringify(questions), "recipe-selection.json: OurPoker's questions differ from prepare_ourpoker_theme_recipe.py's");
  const looks = [...(/^LOOKS = \{([^}]+)\}/m.exec(prepared)?.[1] ?? "").matchAll(/"([\w-]+)": "([\w-]+)"/g)].map((m) => [m[1], m[2]]);
  const versions = Object.fromEntries(read(`${ROOT}/classes/proof/theme-package-candidates.json`).packages.map((p) => [p.identity.name, p.identity.version]));
  const job = selection.ourPoker.jobs.find((j) => j.slot === "theme");
  const built = looks.map(([lookName, slug]) => ({ component: `pkg:clod/com.clodhub/${slug}`, version: versions[`pkg:clod/com.clodhub/${slug}`], profile: "any", includedWhen: `look == '${lookName}'` }));
  t.ok(looks.length === 6 && job?.id === "theme" && JSON.stringify(job.candidates) === JSON.stringify(built), "recipe-selection.json: OurPoker's theme job differs from prepare_ourpoker_theme_recipe.py's");
  const pinned = [selection.webShop, selection.ourPoker].flatMap((r) => [...r.components.map((c) => c.preferred), ...r.jobs.flatMap((j) => j.candidates.map((c) => ({ name: c.component, version: c.version })))]);
  t.ok(pinned.every((p) => versions[p.name] === p.version), "recipe-selection.json: a version differs from ClodHub's candidates");
  t.ok(JSON.stringify(selection.suitability) === JSON.stringify(read(`${ROOT}/components/theme/authoring/spec.json`).suitability), "recipe-selection.json: the suitability differs from the theme providers'");
  t.facts = { values, looks: looks.length };
  t.summary = `noir, ivory and sage hold ${[...new Set(["noir", "ivory", "sage"].map((k) => values[k]))].join(" or ")} values each equal to site-theme's, apart from the three readability changes; night and contrast-night ${[...new Set(["night", "contrast-night"].map((k) => values[k]))].join(" or ")} each equal to their providers'; recipe-selection.json's OurPoker questions and ${looks.length} theme candidates equal ClodHub's, with its candidates' versions and suitability`;
}
