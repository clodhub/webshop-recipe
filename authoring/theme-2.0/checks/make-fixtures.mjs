// Writes the fixtures below fixtures/: the luminance table, the malformed files, the rule cases, the test looks, the primary colour
// fixtures, the alpha bytes, the HSL cases, the readable pairs, the palettes and the web cases, each with the outcome the reference
// gives it. The checks only read them. Run from the workspace root:
// node recipes/webshop/authoring/theme-2.0/checks/make-fixtures.mjs
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FIXTURES = fileURLToPath(new URL("./fixtures", import.meta.url));
mkdirSync(`${FIXTURES}/looks`, { recursive: true });

// First the luminance table, which the reference reads: the one place a power function is used, written with 17 significant digits.
const linear = Array.from({ length: 256 }, (_, byte) => { const v = byte / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const rows = [];
for (let i = 0; i < 256; i += 4) rows.push("    " + linear.slice(i, i + 4).map((v) => v.toPrecision(17)).join(", "));
writeFileSync(`${FIXTURES}/linear.json`, [
  "{",
  '  "description": "The linear value of each channel byte, index 0 to 255: v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 with v = byte / 255, computed once in Node and written with 17 significant digits. Luminance reads this table; nothing computes a power at run time (README 1.6).",',
  '  "threshold": 0.04045,',
  '  "values": [',
  rows.join(",\n"),
  "  ]",
  "}",
  "",
].join("\n"));

const { ROOT, applyPatch, examples, read, validateShape } = await import("./lib.mjs");
const R = await import("./reference.mjs");
const W = await import("./web.mjs");
const { fontFiles } = await import("./font-records.mjs");

// Two-space JSON; a value holding only plain values (or arrays of them) stays on one line when the line fits the width.
const plain = (v) => v === null || typeof v !== "object";
const leaf = (v) => (Array.isArray(v) ? v.every(plain) : Object.values(v).every((x) => plain(x) || (Array.isArray(x) && x.every(plain))));
const inline = (v) => (plain(v) ? JSON.stringify(v) : Array.isArray(v) ? "[" + v.map(inline).join(", ") + "]"
  : Object.keys(v).length ? "{ " + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ": " + inline(x)).join(", ") + " }" : "{}");
function format(value, indent = "", key = "", width = 120) {
  if (plain(value)) return JSON.stringify(value);
  const inner = indent + "  ";
  if (leaf(value) && indent.length + key.length + inline(value).length <= width) return inline(value);
  if (Array.isArray(value)) return "[\n" + value.map((v) => inner + format(v, inner, "", width)).join(",\n") + "\n" + indent + "]";
  const entries = Object.entries(value);
  if (!entries.length) return "{}";
  return "{\n" + entries.map(([k, v]) => inner + JSON.stringify(k) + ": " + format(v, inner, JSON.stringify(k) + ": ", width)).join(",\n") + "\n" + indent + "}";
}
const write = (path, value, width) => writeFileSync(`${FIXTURES}/${path}`, format(value, "", "", width) + "\n");

const colour = (hex, alpha) => ({ $type: "color", $value: { colorSpace: "srgb", components: [1, 3, 5].map((i) => Number((parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4))), ...(alpha === undefined ? {} : { alpha }), hex } });
const THEME = "/$extensions/com.clodhub.theme";

const MALFORMED = [
  ["a core colour missing", "noir", [{ op: "remove", path: "/colour/text/primary" }]],
  ["an unknown general role", "noir", [{ op: "copy", from: "/colour/surface/base", path: "/colour/surface/sunken" }]],
  ["a game colour outside the extras", "night", [{ op: "add", path: "/colour/table", value: {} }, { op: "copy", from: "/colour/extra/table", path: "/colour/table/default" }]],
  ["an extra named with a hyphen", "night", [{ op: "copy", from: "/colour/extra/tableEdge", path: "/colour/extra/table-edge" }]],
  ["an extra named with a capital first", "night", [{ op: "copy", from: "/colour/extra/table", path: "/colour/extra/Table" }]],
  ["an extra that is not a colour", "night", [{ op: "replace", path: "/colour/extra/table", value: { $type: "dimension", $value: { value: 4, unit: "px" } } }]],
  ["alpha on the base", "noir", [{ op: "add", path: "/colour/surface/base/$value/alpha", value: 0.5 }]],
  ["alpha on the hover colour", "noir", [{ op: "add", path: "/colour/action/primaryHover/$value/alpha", value: 0.5 }]],
  ["another colour space", "noir", [{ op: "replace", path: "/colour/text/primary/$value/colorSpace", value: "display-p3" }]],
  ["a woff2 file for Apple", "noir", [{ op: "replace", path: `${THEME}/fonts/0/files/0/format`, value: "woff2" },
    { op: "replace", path: `${THEME}/fonts/0/files/0/installed`, value: "fonts/playfairdisplay/PlayfairDisplay-Variable.woff2" }]],
  ["a type size in px", "noir", [{ op: "replace", path: "/type/body/$value/fontSize/unit", value: "px" }]],
  ["a compact size in px", "noir", [{ op: "replace", path: "/type/display/$extensions/com.clodhub.theme/compactFontSize/unit", value: "px" }]],
  ["no theme extension", "noir", [{ op: "remove", path: THEME }]],
  ["an easing x above 1", "noir", [{ op: "replace", path: "/motion/easing/standard/$value/0", value: 1.5 }]],
  ["a token without $type", "noir", [{ op: "remove", path: "/radius/panel/$type" }]],
  ["a font weight as text", "noir", [{ op: "replace", path: "/type/body/$value/fontWeight", value: "bold" }]],
  ["a scheme other than dark or light", "noir", [{ op: "replace", path: `${THEME}/scheme`, value: "dim" }]],
  ["a licence that is not a .txt or .md file", "noir", [{ op: "replace", path: `${THEME}/fonts/0/licence/installed`, value: "fonts/playfairdisplay/OFL.html" }]],
  ["a group with $type", "noir", [{ op: "add", path: "/colour/surface/$type", value: "color" }]],
  ["an alias outside the type steps", "noir", [{ op: "replace", path: "/colour/text/muted/$value", value: "{colour.text.primary}" }]],
  ["alpha above 1", "night", [{ op: "add", path: "/shadow/raised/$value/0/color/alpha", value: 1.2 }]],
];

const RULE_CASES = [
  ["components that disagree with hex", "noir", [{ op: "replace", path: "/colour/text/primary/$value/components", value: [0.5, 0.5, 0.5] }], [2]],
  ["a shadow colour whose components disagree with its hex", "noir", [{ op: "replace", path: "/shadow/raised/$value/0/color/components", value: [0.5, 0.5, 0.5] }], [2]],
  ["a stack without a generic family", "noir", [{ op: "replace", path: "/font/body/$value", value: ["Inter", "system-ui", "Arial"] },
    { op: "replace", path: `${THEME}/fonts/1/fallbacks`, value: ["system-ui", "Arial"] }], [3]],
  ["a packaged family that is not first", "noir", [{ op: "replace", path: "/font/heading/$value", value: ["Georgia", "Playfair Display", "serif"] }], [3, 4]],
  ["a font record in no stack", "noir", [{ op: "replace", path: `${THEME}/fonts/0/family`, value: "Lora" }], [4]],
  ["fallbacks that differ from the stack", "noir", [{ op: "replace", path: `${THEME}/fonts/0/fallbacks`, value: ["serif"] }], [4]],
  ["fallbacks that differ in a second stack naming the family", "noir", [{ op: "replace", path: "/font/body/$value", value: ["Playfair Display", "serif"] }], [4]],
  ["no TrueType or OpenType file for Android", "noir", [{ op: "replace", path: `${THEME}/fonts/0/files/0/platforms`, value: ["web", "apple"] }], [4]],
  ["no file for the web", "noir", [{ op: "replace", path: `${THEME}/fonts/0/files/0/platforms`, value: ["apple", "android"] }], [4]],
  ["a file outside its licence's folder", "noir", [{ op: "replace", path: `${THEME}/fonts/0/files/0/installed`, value: "fonts/elsewhere/PlayfairDisplay-Variable.ttf" }], [4]],
  ["a weight range other than the wght axis", "noir", [{ op: "replace", path: `${THEME}/fonts/1/files/0/weight/min`, value: 200 }], [4]],
  ["a static file covering several weights", "ivory", [{ op: "replace", path: `${THEME}/fonts/1/files/0/weight/max`, value: 700 }], [4]],
  ["a weight no file covers", "noir", [{ op: "replace", path: "/type/body/$value/fontWeight", value: 950 }], [5]],
  ["sizes that grow towards the caption", "noir", [{ op: "replace", path: "/type/caption/$value/fontSize/value", value: 2 }], [6]],
  ["a compact size above its size", "noir", [{ op: "replace", path: "/type/display/$extensions/com.clodhub.theme/compactFontSize/value", value: 4 }], [6]],
  ["compact sizes out of order", "noir", [{ op: "replace", path: "/type/subheading/$extensions/com.clodhub.theme/compactFontSize/value", value: 1.5 }], [6]],
  ["a light scheme on a dark base", "noir", [{ op: "replace", path: `${THEME}/scheme`, value: "light" }], [7]],
  ["a dark scheme on a light base", "ivory", [{ op: "replace", path: `${THEME}/scheme`, value: "dark" }], [7]],
  ["a light look whose base is its text colour", "ivory", [{ op: "copy", from: "/colour/surface/base", path: "/colour/text/primary" }], [7, 8]],
  ["unreadable muted text", "noir", [{ op: "replace", path: "/colour/text/muted", value: colour("#333333") }], [8]],
  ["a hover colour that does not read", "noir", [{ op: "replace", path: "/colour/action/primaryHover", value: colour("#4d4d4d") }], [8]],
  ["derived hover and pressed colours that do not read", "black", [], [8]],
  ["a drawn outline below 3:1 on raised", "outline", [], [8]],
];

// The test looks: from noir, black surfaces under a grey primary and white onPrimary, first without hover and pressed, then with
// them, and grey surfaces under a black primary; from night, translucent text, border and error colours over a translucent panel.
const named = (name) => ({ op: "replace", path: `${THEME}/name`, value: name });
const BLACK = [
  ...["base", "default", "raised"].map((role) => ({ op: "replace", path: `/colour/surface/${role}`, value: colour("#000000") })),
  { op: "replace", path: "/colour/text/primary", value: colour("#ffffff") },
  { op: "remove", path: "/colour/text/secondary" },
  { op: "replace", path: "/colour/action/primary", value: colour("#757575") },
  { op: "replace", path: "/colour/action/onPrimary", value: colour("#ffffff") },
  { op: "remove", path: "/colour/action/primaryHover" },
  { op: "remove", path: "/colour/action/primaryPressed" },
];
const TEST_LOOKS = {
  black: ["noir", [...BLACK, named("black")]],
  "black-stated": ["noir", [...BLACK, { op: "add", path: "/colour/action/primaryHover", value: colour("#757575") },
    { op: "add", path: "/colour/action/primaryPressed", value: colour("#757575") }, named("black-stated")]],
  grey: ["noir", [
    ...["base", "default", "raised"].map((role) => ({ op: "replace", path: `/colour/surface/${role}`, value: colour("#767676") })),
    { op: "replace", path: "/colour/text/primary", value: colour("#ffffff") },
    { op: "remove", path: "/colour/text/secondary" },
    { op: "replace", path: "/colour/text/muted", value: colour("#ffffff") },
    ...["primary", "primaryHover", "primaryPressed"].map((role) => ({ op: "add", path: `/colour/action/${role}`, value: colour("#000000") })),
    { op: "replace", path: "/colour/action/onPrimary", value: colour("#ffffff") },
    ...["error", "success", "warning", "info"].map((role) => ({ op: "add", path: `/colour/status/${role}`, value: colour("#000000") })),
    named("grey"),
  ]],
  translucent: ["night", [
    { op: "replace", path: "/colour/text/primary", value: colour("#f1ebe0", 0.8) },
    { op: "replace", path: "/colour/status/error", value: colour("#ff6b6b", 0.8) },
    named("translucent"),
  ]],
};
const looks = { ...examples };
for (const [name, [from, patch]] of Object.entries(TEST_LOOKS)) {
  looks[name] = applyPatch(examples[from], patch);
  write(`looks/${name}.tokens.json`, looks[name]);
}
for (const name of ["black-stated", "grey", "translucent"]) {
  const problems = R.validateTokenFile(looks[name], validateShape);
  if (problems.length) throw new Error(`the test look ${name} does not validate: ${problems.join("; ")}`);
}
// The outline test look: ClodHub's counterexample, copied byte for byte (classes/proof/theme-outline-surface-search.json gives its
// digest). Its text.muted passes the 29 pairs, but drawn over the panel as the palette's outline it reads below 3:1 on raised.
const search = read(`${ROOT}/classes/proof/theme-outline-surface-search.json`).validTokenCounterexample;
const counterexample = readFileSync(`${ROOT}/${search.path}`);
if (createHash("sha256").update(counterexample).digest("hex") !== search.digest) throw new Error(`${search.path} differs from its recorded digest`);
writeFileSync(`${FIXTURES}/looks/outline.tokens.json`, counterexample);
looks.outline = JSON.parse(counterexample);

write("malformed.json", {
  description: "Token files theme.tokens.schema.json must refuse: each is an example (examples/<look>.tokens.json) changed by a JSON Patch (RFC 6902).",
  files: MALFORMED.map(([name, lookName, patch]) => ({ name, look: lookName, patch })),
});
write("rule-cases.json", {
  description: "Token files that pass the schema but break rules of README 1.12: each is a look (an example, or a test look of looks/) changed by a JSON Patch (RFC 6902), and must break exactly the rules named. validateTokenFile's sentences for it each start Rule N: with one of them.",
  cases: RULE_CASES.map(([name, lookName, patch, rules]) => ({ name, look: lookName, patch, rules })),
});

// The primary colour fixtures.
const outcome = (run) => {
  try {
    return { result: run() };
  } catch (error) {
    if (!(error instanceof R.ThemeError)) throw error;
    return { error: { name: error.name, code: error.code, data: error.data } };
  }
};
const SETTINGS = ["none", "", "{{primaryColour}}", "HEX c9a84c", "#C9A84C", "c9a84c", " hex c9a84c ", "None", "NONE", " none", "none ",
  "{{ primaryColour }}", "{{accentColour}}", "gold", "hex 12", "#c9a", "hex C9A84"];
const PER_SCHEME = { dark: { accept: "hex D4A843", refuse: "hex 1D2B53" }, light: { accept: "hex 1D4ED8", refuse: "hex F5E6C8" } };
const ALL = ["typescript", "swift", "kotlin"];
const RESOLUTIONS = [
  ...Object.entries(examples).flatMap(([name, file]) => {
    const scheme = PER_SCHEME[file.$extensions["com.clodhub.theme"].scheme];
    return [scheme.accept, scheme.refuse, "hex C9A84"].map((primaryColour) => ({ look: name, primaryColour, platforms: ALL }));
  }),
  { look: "sage", primaryColour: "hex 2F7F86", platforms: ALL },
  { look: "noir", patch: [{ op: "remove", path: "/colour/text/primary" }], primaryColour: null, platforms: ["typescript"] },
  { look: "black", primaryColour: null, platforms: ["typescript"] },
  { look: "outline", primaryColour: null, platforms: ["typescript"] },
  { look: "black-stated", primaryColour: null, platforms: ALL },
  { look: "black-stated", primaryColour: "hex 767676", platforms: ALL },
  { look: "grey", primaryColour: null, platforms: ALL },
  { look: "grey", primaryColour: "hex 000000", platforms: ALL },
];
write("refusals.json", {
  description: "The primary colour fixtures every platform runs (README 1.5 and section 4, checks 3, 7, 8 and 9), with the outcome each must give: the colour or the resolved colours, or the error's name, code and data. A look is an example (examples/<look>.tokens.json) or a test look (looks/<look>.tokens.json), changed by patch when one is given (JSON Patch, RFC 6902). InvalidTokenFile's data is validateTokenFile's sentences, each starting Rule N:; the fixture gives the rules they name, and the sentences themselves when rule 8, whose sentences have a fixed form (README 1.12), is the only rule broken. The outcomes are the reference's (reference.mjs), written by make-fixtures.mjs.",
  calls: {
    typescript: "parseColourSetting(value) and resolveTokens(file, { primaryColour }), throwing ThemeError",
    swift: "ThemeColour.setting(_:) and ThemeTokens.resolved(primaryColour:), throwing ThemeError",
    kotlin: "parseColourSetting(value) and ThemeTokens.resolved(primaryColour), throwing ThemeException",
  },
  settings: SETTINGS.map((value) => {
    const { result, error } = outcome(() => R.parseColourSetting(value));
    return error ? { value, error } : { value, colour: result };
  }),
  resolutions: RESOLUTIONS.map((item) => {
    const file = item.patch ? applyPatch(looks[item.look], item.patch) : looks[item.look];
    const { result, error } = outcome(() => R.resolveTokens(file, { primaryColour: item.primaryColour }, validateShape));
    if (error?.name === "InvalidTokenFile") {
      // Only rule 8's sentences have a fixed form (README 1.12); for the others the fixture gives the rules they name.
      const { data, ...rest } = error;
      const rules = [...new Set(data.map((sentence) => Number(/^Rule (\d+): /.exec(sentence)[1])))].sort();
      return { ...item, error: { ...rest, rules, ...(rules.join() === "8" ? { data } : {}) } };
    }
    return error ? { ...item, error } : { ...item, colour: result.colour, derived: result.derived };
  }),
});
write("alpha-bytes.json", {
  description: "The alpha byte every platform uses, floor(alpha × 255 + 0.5) (README 1.7): the web's aa, Swift's alpha × 255, Kotlin's AA.",
  cases: [0.349, 0.5, 0, 1].map((alpha) => ({ alpha, byte: R.alphaByte(alpha) })),
});

// The HSL cases. The exact value of a channel, in rational arithmetic, marks the halves; the expected bytes are the published code's.
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const Q = (n, d = 1n) => { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; return { n: n / g, d: d / g }; };
const add = (x, y) => Q(x.n * y.d + y.n * x.d, x.d * y.d), sub = (x, y) => Q(x.n * y.d - y.n * x.d, x.d * y.d);
const mul = (x, y) => Q(x.n * y.n, x.d * y.d), div = (x, y) => Q(x.n * y.d, x.d * y.n);
const cmp = (x, y) => Math.sign(Number(x.n * y.d - y.n * x.d));
const qmin = (...xs) => xs.reduce((a, b) => (cmp(a, b) <= 0 ? a : b)), qmax = (...xs) => xs.reduce((a, b) => (cmp(a, b) >= 0 ? a : b));
const floorQ = (x) => { const q = x.n / x.d; return x.n < 0n && q * x.d !== x.n ? q - 1n : q; };
const whole = (k) => Q(BigInt(k));
const DELTAS = { "+0.1": Q(1n, 10n), "-0.1": Q(-1n, 10n), "+0.2": Q(1n, 5n), "-0.2": Q(-1n, 5n) };
function exact(hex, lightness) {
  const [r, g, b] = [1, 3, 5].map((i) => Q(BigInt(parseInt(hex.slice(i, i + 2), 16)), 255n));
  const max = qmax(r, g, b), min = qmin(r, g, b), l = div(add(min, max), whole(2)), d = sub(max, min);
  let hue = whole(0), sat = whole(0);
  if (cmp(d, whole(0)) !== 0) {
    sat = div(sub(max, l), qmin(l, sub(whole(1), l)));
    hue = mul(cmp(max, r) === 0 ? add(div(sub(g, b), d), whole(cmp(g, b) < 0 ? 6 : 0)) : cmp(max, g) === 0 ? add(div(sub(b, r), d), whole(2)) : add(div(sub(r, g), d), whole(4)), whole(60));
  }
  const L = lightness(l);
  const a = mul(sat, qmin(L, sub(whole(1), L)));
  return [0, 8, 4].map((n) => {
    const k0 = add(whole(n), div(hue, whole(30)));
    const k = sub(k0, mul(whole(12), Q(floorQ(div(k0, whole(12))))));
    return mul(sub(L, mul(a, qmax(whole(-1), qmin(sub(k, whole(3)), sub(whole(9), k), whole(1))))), whole(255));
  });
}
const halvesOf = (values, result) => values.map((x, i) => [x, i]).filter(([x]) => cmp(sub(x, Q(floorQ(x))), Q(1n, 2n)) === 0)
  .map(([x, i]) => ({ channel: "rgb"[i], exact: `${floorQ(x)}.5`, byte: R.parse(result)[["r", "g", "b"][i]] }));
const adjustExact = (hex, delta) => exact(hex, (l) => qmin(Q(19n, 20n), qmax(Q(1n, 20n), add(l, delta))));
const greys = Array.from({ length: 256 }, (_, v) => {
  const hex = "#" + v.toString(16).padStart(2, "0").repeat(3);
  return { colour: hex, ...Object.fromEntries(Object.entries(DELTAS).map(([key, delta]) => [key, R.hexOf(R.adjustLightness(hex, Number(key)))])) };
});
const coloured = [];
const seen = new Set();
const consider = (hex, key) => {
  const result = R.hexOf(R.adjustLightness(hex, Number(key)));
  const halves = halvesOf(adjustExact(hex, DELTAS[key]), result);
  if (!halves.length) return null;
  return { colour: hex, delta: Number(key), result, halves, roundedDown: halves.some((h) => h.byte !== Number(h.exact.split(".")[0]) + 1) };
};
coloured.push(consider("#57270f", "+0.1"));
seen.add("#57270f +0.1");
for (const key of Object.keys(DELTAS)) {
  const picked = { down: 0, up: 0 };
  for (let r = 0; r < 256 && (picked.down < 4 || picked.up < 4); r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
    if (r === g && g === b) continue;
    const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
    if (seen.has(`${hex} ${key}`)) continue;
    const found = consider(hex, key);
    if (!found) continue;
    const side = found.roundedDown ? "down" : "up";
    if (picked[side] >= 4) continue;
    picked[side]++;
    seen.add(`${hex} ${key}`);
    coloured.push(found);
  }
}
const primaries = Object.values(examples).map((file) => file.colour.action.primary.$value.hex);
write("hsl.json", {
  description: "adjustLightness and withLightness by CSS Color 4's published sample code with the lightness step of README 1.4: rgbToHsl of the bytes ÷ 255 (a NaN hue read as 0), its lightness ÷ 100 plus the delta kept within 0.05 to 0.95, then × 100 into hslToRgb, each channel floor(v × 255 + 0.5), all in 64-bit floating point. greys: every grey at the four deltas, by the same path as every other colour. halves: coloured cases where exact arithmetic lands a channel on a half (exact), with the byte the published code gives, which may be the lower one. withLightness: the examples' primary colours at 0.2.",
  greys,
  halves: coloured.map(({ roundedDown, ...item }) => item),
  withLightness: primaries.map((hex) => ({ colour: hex, lightness: 0.2, result: R.hexOf(R.withLightness(hex, 0.2)) })),
});

// The readable pairs, exact, and the palettes.
const pairLooks = [...Object.keys(examples), "translucent"];
write("readable-pairs.json", {
  description: "readablePairs for each example and the translucent test look: the exact ratio of each pair, luminance from linear.json; only messages and UnreadableTheme's data round ratios down to two decimals.",
  looks: pairLooks.map((name) => ({ look: name, pairs: R.pairsFor(R.resolve(looks[name])) })),
}, 150);
const paletteLooks = [...Object.keys(examples), "black-stated", "grey", "translucent"];
write("palette.json", {
  description: "shellPalette for each example and test look (README 1.11): background and surface drawn over the base, every other role over the panel, each on-colour over its role's drawn colour; outline is text.muted, the boundary that identifies a control, and outlineVariant border.default, the decorative line. The translucent look's text, border and error colours have alpha, so the grounds show in its numbers. Numbers are 0xAARRGGBB.",
  looks: paletteLooks.map((name) => {
    const palette = R.shellPalette(R.resolve(looks[name]));
    return { look: name, dark: palette.dark, numbers: palette.numbers, colours: Object.fromEntries(Object.entries(palette.colours).map(([k, v]) => [k, R.hexOf(v)])) };
  }),
});

// The web cases.
const element = () => {
  const style = { set: new Map(), removed: [], setProperty(name, value) { this.set.set(name, value); }, removeProperty(name) { this.removed.push(name); this.set.delete(name); } };
  return { style };
};
const sequence = (names) => {
  const target = element();
  names.forEach((name, i) => { if (i === names.length - 1) target.style.removed = []; W.applyTokens(R.resolve(looks[name]), target); });
  return { looks: names, removed: target.style.removed, set: [...target.style.set.keys()].sort() };
};
const STACK = ["Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Helvetica Neue", "Noto Sans 2", "system-ui", "ui-sans-serif", "sans-serif"];
const DURATIONS = [{ op: "replace", path: "/motion/duration/short/$value", value: { value: 0.15, unit: "s" } },
  { op: "replace", path: "/motion/duration/medium/$value", value: { value: 249.5, unit: "ms" } },
  { op: "replace", path: "/motion/duration/long/$value", value: { value: 1.005, unit: "s" } }];
const timedFile = applyPatch(examples.noir, DURATIONS);
if (!validateShape(timedFile)) throw new Error("the durations case does not validate");
const timed = R.resolve(timedFile);
write("web.json", {
  description: "The web choices of README 1.14: font stacks as CSS, the Tailwind font size classes, durations as whole milliseconds (1.7), applyTokens removing what it set before (each sequence applies its looks in turn to one element: the names set after the last, and those the last removed), and fontFiles with a slot.",
  fontStacks: [
    ...Object.entries(examples).map(([name, file]) => ({ look: name, heading: W.fontStack(file.font.heading.$value), body: W.fontStack(file.font.body.$value) })),
    { names: STACK, css: W.fontStack(STACK) },
  ],
  tailwindFontSizes: Object.keys(W.tailwindFontSizes()).map((name) => `text-${name}`),
  durations: { look: "noir", patch: DURATIONS, milliseconds: timed.motion.duration,
    variables: Object.fromEntries(Object.entries(W.cssVariables(timed)).filter(([k]) => k.startsWith("--motion-duration-"))) },
  applyTokens: [sequence(["night", "noir"]), sequence(["noir", "night"]), sequence(["night", "contrast-night"])],
  fontFiles: { look: "ivory", platform: "apple", slot: "brand-look", fonts: fontFiles(R.resolve(examples.ivory), "apple", "brand-look") },
});
console.log(`fixtures written below ${FIXTURES}`);
