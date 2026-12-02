// The reference implementation of com.clodhub/theme 2.0.0 as the drafts state it: the colour helpers, the alpha byte, resolution
// of a token file into Tokens with the primary colour setting, the readable pairs, validateTokenFile's rules and the host views.
// Every rounding is floor(x + 0.5) in binary64, with no allowance; luminance reads fixtures/linear.json, never a power function.
import { readFileSync } from "node:fs";

export const CORE = ["surface.base", "surface.default", "text.primary", "text.muted", "action.primary", "action.onPrimary", "border.default",
  "status.error", "status.success", "status.warning"];
// The optional general roles, in derivation order.
export const OPTIONAL = ["surface.raised", "text.secondary", "action.primaryHover", "action.primaryPressed", "status.info"];
export const ROLES = ["surface.base", "surface.default", "surface.raised", "text.primary", "text.secondary", "text.muted", "action.primary",
  "action.onPrimary", "action.primaryHover", "action.primaryPressed", "border.default", "status.error", "status.success", "status.warning", "status.info"];
export const STEPS = ["display", "title", "heading", "subheading", "label", "bodyLarge", "body", "bodySmall", "caption"];
export const SPACE = ["inline.gap", "control.gap", "control.padding", "panel.padding", "section.gap"];
export const RADIUS = ["tag", "control", "panel", "pill"];
export const SHADOW = ["raised", "floating", "overlay"];
export const DURATION = ["short", "medium", "long"];
export const EASING = ["standard", "enter", "exit"];
export const HOVER_STEP = 0.1;
export const PRESSED_STEP = 0.2;

export const get = (object, path) => path.split(".").reduce((node, key) => (node === undefined || node === null ? undefined : node[key]), object);
export function set(object, path, value) {
  const keys = path.split(".");
  let node = object;
  for (const key of keys.slice(0, -1)) node = node[key] ??= {};
  node[keys.at(-1)] = value;
}

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/;
export const parse = (hex) => {
  if (!HEX.test(hex)) throw new Error(`not a colour: ${hex}`);
  const n = (i) => parseInt(hex.slice(i, i + 2), 16);
  return { r: n(1), g: n(3), b: n(5), a: hex.length === 9 ? n(7) : 255 };
};
const byte = (v) => v.toString(16).padStart(2, "0");
export const hexOf = ({ r, g, b, a = 255 }) => "#" + [r, g, b].map(byte).join("") + (a === 255 ? "" : byte(a));
const rgb = (c) => (typeof c === "string" ? parse(c) : c);

// The linear value of each channel byte (README 1.6), read from fixtures/linear.json.
export const LINEAR = JSON.parse(readFileSync(new URL("./fixtures/linear.json", import.meta.url), "utf8")).values;
const half = (x) => Math.floor(x + 0.5);

// The colour helpers the theme offers consumers. Each takes and gives #rrggbb or #rrggbbaa here; Swift and Kotlin take their own colours.
// over: source-over in sRGB, per channel floor(fg × a + ground × (1 - a) + 0.5), a the alpha byte ÷ 255; the result is opaque.
export function over(fg, ground) {
  const f = rgb(fg), b = rgb(ground), alpha = f.a / 255;
  const ch = (x, y) => half(x * alpha + y * (1 - alpha));
  return { r: ch(f.r, b.r), g: ch(f.g, b.g), b: ch(f.b, b.b), a: 255 };
}
// mix: per channel floor(x + (y - x) × t + 0.5), in that order; both opaque.
export function mix(x, y, t) {
  const p = rgb(x), q = rgb(y);
  const ch = (a, b) => half(a + (b - a) * t);
  return { r: ch(p.r, q.r), g: ch(p.g, q.g), b: ch(p.b, q.b), a: 255 };
}
// Luminance: 0.2126 × R + 0.7152 × G + 0.0722 × B, added left to right, R, G and B the linear values of the table.
export function luminance(c) {
  const x = rgb(c);
  return 0.2126 * LINEAR[x.r] + 0.7152 * LINEAR[x.g] + 0.0722 * LINEAR[x.b];
}
// contrastRatio: (lighter + 0.05) / (darker + 0.05), exact; a translucent foreground is drawn over the opaque ground first.
export function contrast(fg, ground) {
  const a = luminance(over(fg, ground)), b = luminance(ground);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
// A ratio shown to two decimals: floor(r × 100) / 100.
export const floor2 = (ratio) => Math.floor(ratio * 100) / 100;

// CSS Color 4's sample code, sections 7.1 and 7.2, as published: rgbToHsl takes channels from 0 to 1 and gives the hue in degrees,
// saturation and lightness from 0 to 100; hslToRgb takes them back to channels from 0 to 1. Evaluated in binary64 in this order.
export function hslToRgb(hue, sat, light) {
  sat /= 100;
  light /= 100;
  function f(n) {
    let k = (n + hue / 30) % 12;
    let a = sat * Math.min(light, 1 - light);
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }
  return [f(0), f(8), f(4)];
}
export function rgbToHsl(red, green, blue) {
  let max = Math.max(red, green, blue);
  let min = Math.min(red, green, blue);
  let [hue, sat, light] = [NaN, 0, (min + max) / 2];
  let d = max - min;
  let epsilon = 1 / 100000;
  if (d !== 0) {
    sat = (Math.abs(light) <= epsilon || Math.abs(1 - light) < epsilon) ? 0 : (max - light) / Math.min(light, 1 - light);
    switch (max) {
      case red: hue = (green - blue) / d + (green < blue ? 6 : 0); break;
      case green: hue = (blue - red) / d + 2; break;
      case blue: hue = (red - green) / d + 4;
    }
    hue = hue * 60;
  }
  if (sat < 0) {
    hue += 180;
    sat = Math.abs(sat);
  }
  if (hue >= 360) {
    hue -= 360;
  }
  if (sat <= epsilon) {
    hue = NaN;
    sat = 0;
  }
  return [hue, sat * 100, light * 100];
}
// A colour's HSL: rgbToHsl of its bytes ÷ 255, a NaN hue read as 0.
export function toHsl(c) {
  const x = rgb(c);
  const [hue, sat, light] = rgbToHsl(x.r / 255, x.g / 255, x.b / 255);
  return [Number.isNaN(hue) ? 0 : hue, sat, light];
}
// Back to bytes: each channel floor(v × 255 + 0.5) of hslToRgb's result.
export function fromHsl(hue, sat, light) {
  const [r, g, b] = hslToRgb(hue, sat, light);
  return { r: half(r * 255), g: half(g * 255), b: half(b * 255), a: 255 };
}
// adjustLightness: rgbToHsl's lightness ÷ 100, plus delta, kept within 0.05 to 0.95, passed × 100 to hslToRgb. Greys too.
export const adjustLightness = (c, delta) => {
  const [hue, sat, light] = toHsl(c);
  return fromHsl(hue, sat, Math.min(0.95, Math.max(0.05, light / 100 + delta)) * 100);
};
// withLightness: the same hue and saturation, the lightness passed × 100 to hslToRgb.
export const withLightness = (c, lightness) => { const [hue, sat] = toHsl(c); return fromHsl(hue, sat, lightness * 100); };
// moreReadable: whichever of two colours has the higher contrast on the ground; the first on a tie.
export const moreReadable = (first, second, ground) => (contrast(second, ground) > contrast(first, ground) ? rgb(second) : rgb(first));
const WHITE = "#ffffff", BLACK = "#000000";

// The errors, the same on every platform: name, code and data.
export class ThemeError extends Error {
  constructor(name, code, data, message) {
    super(message);
    this.name = name;
    this.code = code;
    this.data = data;
  }
}
const invalidColour = (value) => new ThemeError("InvalidColour", 2, value, `${JSON.stringify(value)} is not a colour: write hex and six hexadecimal digits, such as hex C9A84C`);

// Exactly "none", "" or the unrendered "{{primaryColour}}" (case and spaces count) to null; "hex rrggbb", "#rrggbb" or "rrggbb", spaces
// around it allowed, to "#rrggbb"; anything else is refused. No setting at all (undefined or null) is none too.
export function parseColourSetting(text) {
  if (text === undefined || text === null) return null;
  const value = String(text);
  if (value === "none" || value === "" || value === "{{primaryColour}}") return null;
  const m = /^\s*(?:[hH][eE][xX]\s+|#)?([0-9a-fA-F]{6})\s*$/.exec(value);
  if (!m) throw invalidColour(value);
  return "#" + m[1].toLowerCase();
}

// The alpha byte every platform uses: floor(alpha × 255 + 0.5) (README, Units and platforms).
export const alphaByte = (alpha) => Math.floor(alpha * 255 + 0.5);
const colourHex = (token) => {
  const v = token.$value;
  return hexOf({ ...parse(v.hex), a: v.alpha === undefined ? 255 : alphaByte(v.alpha) });
};
const px = (d) => d.value * (d.unit === "rem" ? 16 : 1);
// Durations become whole milliseconds: floor(value + 0.5) in ms, floor(value × 1000 + 0.5) in s.
const ms = (d) => Math.floor((d.unit === "s" ? d.value * 1000 : d.value) + 0.5);

export function resolve(file, settings = {}) {
  const ext = file.$extensions["com.clodhub.theme"];
  const c = {};
  for (const role of ROLES) {
    const token = get(file.colour, role);
    if (token) c[role] = colourHex(token);
  }
  const derived = [];
  const override = parseColourSetting(settings.primaryColour);
  if (override) {
    c["action.primary"] = override;
    delete c["action.primaryHover"];
    delete c["action.primaryPressed"];
  }
  // Lighter on a dark look, darker on a light one, limited to 0.05 to 0.95 by adjustLightness.
  const away = ext.scheme === "dark" ? 1 : -1;
  const fill = (role, rule) => { if (c[role] === undefined) { c[role] = hexOf(rule()); derived.push(role); } };
  const B = parse(c["surface.base"]);
  const S = over(c["surface.default"], B);
  fill("surface.raised", () => mix(S, over(c["text.primary"], S), 0.08));
  fill("text.secondary", () => parse(c["text.primary"]));
  fill("action.primaryHover", () => adjustLightness(c["action.primary"], away * HOVER_STEP));
  fill("action.primaryPressed", () => adjustLightness(c["action.primary"], away * PRESSED_STEP));
  fill("status.info", () => parse(c["action.primary"]));
  // With a setting, onPrimary must read on the primary, hover and pressed colours: the look's own when it does, else black or white,
  // whichever has the higher lowest ratio on the three (white on a tie). When neither reaches 4.5, the readable pairs refuse the setting.
  if (override) {
    const lowest = (text) => Math.min(...["action.primary", "action.primaryHover", "action.primaryPressed"].map((fill) => contrast(text, c[fill])));
    if (lowest(c["action.onPrimary"]) < 4.5) {
      c["action.onPrimary"] = lowest(BLACK) > lowest(WHITE) ? BLACK : WHITE;
      derived.push("action.onPrimary");
    }
  }
  const colour = {};
  for (const role of ROLES) set(colour, role, c[role]);
  colour.extra = Object.fromEntries(Object.entries(file.colour.extra ?? {}).filter(([k]) => !k.startsWith("$")).map(([k, token]) => [k, colourHex(token)]));
  const type = Object.fromEntries(STEPS.map((step) => {
    const token = file.type[step];
    const v = token.$value;
    const compact = token.$extensions?.["com.clodhub.theme"]?.compactFontSize;
    return [step, { family: v.fontFamily === "{font.heading}" ? "heading" : "body", size: v.fontSize.value, compactSize: compact ? compact.value : v.fontSize.value,
      weight: v.fontWeight, lineHeight: v.lineHeight, letterSpacing: px(v.letterSpacing) }];
  }));
  const space = {};
  for (const path of SPACE) set(space, path, px(get(file.space, path).$value));
  const shadowOf = (token) => token.$value.map((s) => ({
    colour: hexOf({ ...parse(s.color.hex), a: s.color.alpha === undefined ? 255 : alphaByte(s.color.alpha) }),
    x: px(s.offsetX), y: px(s.offsetY), blur: px(s.blur), spread: px(s.spread), inset: s.inset === true,
  }));
  return {
    name: ext.name, scheme: ext.scheme, colour,
    derived: ROLES.filter((role) => derived.includes(role)).map((role) => `colour.${role}`),
    font: { heading: file.font.heading.$value, body: file.font.body.$value },
    type, space,
    radius: Object.fromEntries(RADIUS.map((k) => [k, px(file.radius[k].$value)])),
    shadow: Object.fromEntries(SHADOW.map((k) => [k, shadowOf(file.shadow[k])])),
    motion: {
      duration: Object.fromEntries(DURATION.map((k) => [k, ms(file.motion.duration[k].$value)])),
      easing: Object.fromEntries(EASING.map((k) => [k, file.motion.easing[k].$value])),
    },
    fonts: structuredClone(ext.fonts),
  };
}
export const extraColour = (tokens, name) => (Object.hasOwn(tokens.colour.extra, name) ? tokens.colour.extra[name] : null);

// The grounds colours are drawn on, opaque: panels over the base, raised surfaces over panels.
export function grounds(tokens) {
  const c = tokens.colour;
  const base = parse(c.surface.base);
  const panel = over(c.surface.default, base);
  return { "surface.base": base, "surface.default": panel, "surface.raised": over(c.surface.raised, panel), "action.primary": parse(c.action.primary),
    "action.primaryHover": over(c.action.primaryHover, base), "action.primaryPressed": over(c.action.primaryPressed, base) };
}
// The palette's outline reads at 3:1 or more on every surface (rule 8).
export const OUTLINE_MINIMUM = 3;
// The theme's readable pairs: 29.
export const PAIRS = [
  ...["text.primary", "text.secondary", "text.muted", "action.primary", "action.primaryHover", "action.primaryPressed"]
    .flatMap((f) => ["surface.base", "surface.default", "surface.raised"].map((g) => [f, g, 4.5])),
  ...["action.primary", "action.primaryHover", "action.primaryPressed"].map((g) => ["action.onPrimary", g, 4.5]),
  ...["status.error", "status.success", "status.warning", "status.info"].flatMap((f) => ["surface.base", "surface.default"].map((g) => [f, g, 4.5])),
];
export function pairsFor(tokens, pairs = PAIRS) {
  const g = grounds(tokens);
  return pairs.map(([fore, back, minimum]) => {
    const ratio = contrast(get(tokens.colour, fore), g[back]);
    return { foreground: `colour.${fore}`, background: `colour.${back}`, ratio, minimum, passes: ratio >= minimum };
  });
}

// resolveTokens as the contract states it: a setting that is not a colour is refused with InvalidColour, a resolution with a failing
// readable pair with UnreadableTheme and the failing pairs, their ratios shown to two decimals. Swift and Kotlin refuse the same
// values with the same data.
export function resolveChecked(file, settings = {}) {
  const tokens = resolve(file, settings);
  const failing = pairsFor(tokens).filter((p) => !p.passes).map((p) => ({ ...p, ratio: floor2(p.ratio) }));
  if (failing.length) {
    throw new ThemeError("UnreadableTheme", 3, failing, failing.map((p) => `${p.foreground} on ${p.background}: ${p.ratio} below ${p.minimum}`).join("; "));
  }
  return tokens;
}

const argb = (c) => ((255 << 24) | (c.r << 16) | (c.g << 8) | c.b) >>> 0;
// android-host's palette (README 1.11): background and surface drawn over the base; every other role over the panel (surface.default
// drawn over the base), error and outline included; each on-colour over its role's drawn colour. outline is the boundary that
// identifies a control, text.muted; outlineVariant the decorative line, border.default.
export function shellPalette(tokens) {
  const c = tokens.colour;
  const base = parse(c.surface.base);
  const panel = over(c.surface.default, base);
  const raised = over(c.surface.raised, panel);
  const primary = over(c.action.primary, panel);
  const secondary = over(c.action.primaryHover, panel);
  const outline = over(c.text.muted, panel), outlineVariant = over(c.border.default, panel);
  const error = over(c.status.error, panel);
  const p = {
    primary, onPrimary: over(c.action.onPrimary, primary),
    primaryContainer: raised, onPrimaryContainer: over(c.text.primary, raised),
    secondary, onSecondary: over(c.action.onPrimary, secondary),
    background: base, onBackground: over(c.text.primary, base),
    surface: panel, onSurface: over(c.text.primary, panel),
    surfaceVariant: raised, onSurfaceVariant: over(c.text.secondary, raised),
    surfaceContainer: panel, surfaceContainerHigh: raised, surfaceContainerHighest: raised,
    outline, outlineVariant, error, onError: moreReadable(WHITE, BLACK, error),
  };
  return { dark: tokens.scheme === "dark", colours: p, numbers: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, argb(v)])) };
}
export const PALETTE_PAIRS = [["onPrimary", "primary"], ["onPrimaryContainer", "primaryContainer"], ["onSecondary", "secondary"],
  ["onBackground", "background"], ["onSurface", "surface"], ["onSurfaceVariant", "surfaceVariant"], ["onError", "error"]];
export function colourTable(tokens) {
  const base = parse(tokens.colour.surface.base);
  const camel = (role) => role.replace(/\.([a-z])/g, (_, letter) => letter.toUpperCase());
  return Object.fromEntries(ROLES.map((role) => [camel(role), hexOf(over(get(tokens.colour, role), base))]));
}
export function shellAppearance(tokens) {
  const base = parse(tokens.colour.surface.base);
  return { scheme: tokens.scheme, tint: tokens.colour.action.primary, background: tokens.colour.surface.base,
    foreground: hexOf(over(tokens.colour.text.primary, base)) };
}

// The generic families a font stack may end with: CSS Fonts' generic names.
export const GENERIC = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded",
  "math", "emoji", "fangsong"];

// validateTokenFile's rules 2 to 8, as README 1.12 states them (rule 1 is the schema), one block per rule; each problem names its rule.
export function ruleProblems(file) {
  const out = [];
  const add = (rule, text) => out.push({ rule, text });
  const ext = file.$extensions["com.clodhub.theme"];

  // Rule 2: each colour's components, shadow colours included, agree with its hex: |component × 255 - byte| <= 0.5 for each channel.
  const colours = [];
  const visit = (node, path) => {
    if (node && typeof node === "object" && node.$type === "color") return void colours.push([path, node.$value]);
    if (node && typeof node === "object" && !Array.isArray(node)) for (const [k, child] of Object.entries(node)) if (!k.startsWith("$")) visit(child, `${path}.${k}`);
  };
  visit(file.colour, "colour");
  for (const [name, token] of Object.entries(file.shadow)) token.$value.forEach((shadow, i) => colours.push([`shadow.${name} ${i + 1}`, shadow.color]));
  for (const [path, v] of colours) {
    const bytes = [1, 3, 5].map((i) => parseInt(v.hex.slice(i, i + 2), 16));
    if (v.components.some((x, i) => Math.abs(x * 255 - bytes[i]) > 0.5)) add(2, `${path}: components do not match hex`);
  }

  // Rule 3: each stack ends with a generic family; a packaged family is the first name of its stack.
  const stacks = { heading: file.font.heading.$value, body: file.font.body.$value };
  const packaged = new Set(ext.fonts.map((r) => r.family));
  for (const [role, stack] of Object.entries(stacks)) {
    if (!GENERIC.includes(stack.at(-1))) add(3, `font.${role} does not end with a generic family`);
    stack.forEach((name, i) => { if (packaged.has(name) && i !== 0) add(3, `font.${role}: packaged ${name} is not first`); });
  }

  // Rule 4: each font record's family is in a stack, and its fallbacks are the names after it there. It has a TrueType or OpenType
  // file for Apple and Android and a file for the web. Its files sit in the licence's folder, packaged and installed. A file's weight
  // range is its wght axis's range when it has one, else a single weight.
  const folder = (path) => path.split("/").slice(0, -1).join("/");
  for (const record of ext.fonts) {
    const holders = Object.entries(stacks).filter(([, st]) => st.includes(record.family));
    if (!holders.length) add(4, `font record ${record.family} is in no stack`);
    for (const [role, st] of holders) if (JSON.stringify(st.slice(st.indexOf(record.family) + 1)) !== JSON.stringify(record.fallbacks)) add(4, `font record ${record.family}: fallbacks differ from font.${role}`);
    for (const platform of ["apple", "android"]) if (!record.files.some((f) => f.platforms.includes(platform) && f.format !== "woff2")) add(4, `${record.family}: no TrueType or OpenType file for ${platform}`);
    if (!record.files.some((f) => f.platforms.includes("web"))) add(4, `${record.family}: no file for the web`);
    for (const f of record.files) {
      if (folder(f.packaged) !== folder(record.licence.packaged) || folder(f.installed) !== folder(record.licence.installed)) add(4, `${f.installed}: not in its licence's folder`);
      const wght = f.axes?.find((a) => a.tag === "wght");
      if (wght ? wght.min !== f.weight.min || wght.max !== f.weight.max : f.weight.min !== f.weight.max) add(4, `${f.installed}: weight range is not ${wght ? "its wght axis's" : "a single weight"}`);
    }
  }

  // Rule 5: each type step's weight lies in a file of its family, when that family is packaged.
  for (const [step, token] of Object.entries(file.type)) {
    const role = token.$value.fontFamily === "{font.heading}" ? "heading" : "body";
    const record = ext.fonts.find((r) => r.family === stacks[role][0]);
    if (record && !record.files.some((f) => f.weight.min <= token.$value.fontWeight && token.$value.fontWeight <= f.weight.max)) add(5, `type.${step}: weight ${token.$value.fontWeight} is in no file of ${record.family}`);
  }

  // Rule 6: sizes do not grow from display to subheading, nor from bodyLarge to caption, regular or compact; no compact size exceeds
  // its regular size.
  const regular = (st) => file.type[st].$value.fontSize.value;
  const compact = (st) => file.type[st].$extensions?.["com.clodhub.theme"]?.compactFontSize?.value ?? regular(st);
  for (const st of STEPS) if (compact(st) > regular(st)) add(6, `type.${st}: compact size above its size`);
  for (const [label, size] of [["", regular], ["compact ", compact]]) {
    for (const run of [["display", "title", "heading", "subheading"], ["bodyLarge", "body", "bodySmall", "caption"]]) {
      for (let i = 1; i < run.length; i++) if (size(run[i]) > size(run[i - 1])) add(6, `type.${run[i]}: ${label}size larger than type.${run[i - 1]}'s`);
    }
  }

  // Rule 7: a dark look's base has a lower luminance than its primary text drawn over it; a light look's a higher one.
  const tokens = resolve(file);
  const base = parse(tokens.colour.surface.base);
  const [baseLight, textLight] = [luminance(base), luminance(over(tokens.colour.text.primary, base))];
  if (ext.scheme === "dark" ? !(baseLight < textLight) : !(baseLight > textLight)) add(7, `a ${ext.scheme} look needs its base ${ext.scheme === "dark" ? "darker" : "lighter"} than its text`);

  // Rule 8: every readable pair of the resolved tokens passes; a problem with a derived colour marks it derived. And the palette's
  // outline, text.muted drawn over the panel (README 1.11), reads at 3:1 on the base, the panel and the raised colour, each drawn as
  // the pairs' grounds are.
  const mark = (path) => (tokens.derived.includes(path) ? `${path} (derived)` : path);
  for (const p of pairsFor(tokens)) if (!p.passes) add(8, `${mark(p.foreground)} on ${mark(p.background)}: ${floor2(p.ratio)} below ${p.minimum}`);
  const g = grounds(tokens), outline = shellPalette(tokens).colours.outline;
  for (const surface of ["surface.base", "surface.default", "surface.raised"]) {
    const ratio = contrast(outline, g[surface]);
    if (ratio < OUTLINE_MINIMUM) add(8, `shellPalette.outline on ${mark(`colour.${surface}`).slice("colour.".length)}: ${floor2(ratio)} below ${OUTLINE_MINIMUM}`);
  }
  return out;
}

// validateTokenFile: one sentence per problem, each starting "Rule N: ". Rule 1 is the shape, checked by validateShape
// (theme.tokens.schema.json compiled by the caller), then rules 2 to 8.
export function validateTokenFile(file, validateShape) {
  if (!validateShape(file)) return validateShape.errors.map((e) => `Rule 1: ${e.instancePath || "/"} ${e.message}`);
  return ruleProblems(file).map((p) => `Rule ${p.rule}: ${p.text}`);
}

// resolveTokens as theme.json states it: InvalidTokenFile with validateTokenFile's problems, then InvalidColour for a setting that is
// not a colour, then UnreadableTheme with the failing pairs.
export function resolveTokens(file, settings, validateShape) {
  const problems = validateTokenFile(file, validateShape);
  if (problems.length) throw new ThemeError("InvalidTokenFile", 1, problems, problems.join("; "));
  return resolveChecked(file, settings);
}
