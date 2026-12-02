// Writes the fixtures below fixtures/: the malformed files, the rule cases, the test looks, the primary colour fixtures with the
// outcome the reference gives each, and the alpha byte fixtures. The checks only read them. Run from the workspace root:
// node recipes/webshop/authoring/theme-2.0/checks/make-fixtures.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { CHECKS, applyPatch, examples, validateShape } from "./lib.mjs";
import { ThemeError, alphaByte, parseColourSetting, resolveTokens } from "./reference.mjs";

const FIXTURES = `${CHECKS}/fixtures`;

// Two-space JSON; a value holding only plain values (or arrays of them) stays on one line when the line is short.
const plain = (v) => v === null || typeof v !== "object";
const leaf = (v) => (Array.isArray(v) ? v.every(plain) : Object.values(v).every((x) => plain(x) || (Array.isArray(x) && x.every(plain))));
const inline = (v) => (plain(v) ? JSON.stringify(v) : Array.isArray(v) ? "[" + v.map(inline).join(", ") + "]"
  : Object.keys(v).length ? "{ " + Object.entries(v).map(([k, x]) => JSON.stringify(k) + ": " + inline(x)).join(", ") + " }" : "{}");
function format(value, indent = "", key = "") {
  if (plain(value)) return JSON.stringify(value);
  const inner = indent + "  ";
  if (leaf(value) && indent.length + key.length + inline(value).length <= 120) return inline(value);
  if (Array.isArray(value)) return "[\n" + value.map((v) => inner + format(v, inner)).join(",\n") + "\n" + indent + "]";
  const entries = Object.entries(value);
  if (!entries.length) return "{}";
  return "{\n" + entries.map(([k, v]) => inner + JSON.stringify(k) + ": " + format(v, inner, JSON.stringify(k) + ": ")).join(",\n") + "\n" + indent + "}";
}
const write = (path, value) => writeFileSync(`${FIXTURES}/${path}`, format(value) + "\n");

const colour = (hex) => ({ $type: "color", $value: { colorSpace: "srgb", components: [1, 3, 5].map((i) => Number((parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4))), hex } });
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
];

// The test looks, from noir: black surfaces under a grey primary and white onPrimary, first without hover and pressed, then with
// them; grey surfaces under a black primary.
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
  black: [...BLACK, named("black")],
  "black-stated": [...BLACK, { op: "add", path: "/colour/action/primaryHover", value: colour("#757575") },
    { op: "add", path: "/colour/action/primaryPressed", value: colour("#757575") }, named("black-stated")],
  grey: [
    ...["base", "default", "raised"].map((role) => ({ op: "replace", path: `/colour/surface/${role}`, value: colour("#767676") })),
    { op: "replace", path: "/colour/text/primary", value: colour("#ffffff") },
    { op: "remove", path: "/colour/text/secondary" },
    { op: "replace", path: "/colour/text/muted", value: colour("#ffffff") },
    ...["primary", "primaryHover", "primaryPressed"].map((role) => ({ op: "add", path: `/colour/action/${role}`, value: colour("#000000") })),
    { op: "replace", path: "/colour/action/onPrimary", value: colour("#ffffff") },
    ...["error", "success", "warning", "info"].map((role) => ({ op: "add", path: `/colour/status/${role}`, value: colour("#000000") })),
    named("grey"),
  ],
};

const SETTINGS = ["none", "", "{{primaryColour}}", "HEX c9a84c", "#C9A84C", "c9a84c", "gold", "hex 12", "#c9a", "hex C9A84"];
const PER_SCHEME = { dark: { accept: "hex D4A843", refuse: "hex 1D2B53" }, light: { accept: "hex 1D4ED8", refuse: "hex F5E6C8" } };
const ALL = ["typescript", "swift", "kotlin"];
const RESOLUTIONS = [
  ...Object.entries(examples).flatMap(([name, file]) => {
    const scheme = PER_SCHEME[file.$extensions["com.clodhub.theme"].scheme];
    return [scheme.accept, scheme.refuse, "hex C9A84"].map((primaryColour) => ({ look: name, primaryColour, platforms: ALL }));
  }),
  { look: "sage", primaryColour: "hex 2F7F86", platforms: ALL },
  { look: "black", primaryColour: null, platforms: ["typescript"] },
  { look: "black-stated", primaryColour: null, platforms: ALL },
  { look: "black-stated", primaryColour: "hex 767676", platforms: ALL },
  { look: "grey", primaryColour: null, platforms: ALL },
  { look: "grey", primaryColour: "hex 000000", platforms: ALL },
];

mkdirSync(`${FIXTURES}/looks`, { recursive: true });
const looks = { ...examples };
for (const [name, patch] of Object.entries(TEST_LOOKS)) {
  looks[name] = applyPatch(examples.noir, patch);
  write(`looks/${name}.tokens.json`, looks[name]);
}
write("malformed.json", {
  description: "Token files theme.tokens.schema.json must refuse: each is an example (examples/<look>.tokens.json) changed by a JSON Patch (RFC 6902).",
  files: MALFORMED.map(([name, lookName, patch]) => ({ name, look: lookName, patch })),
});
write("rule-cases.json", {
  description: "Token files that pass the schema but break rules of README 1.12: each is a look (an example, or a test look of looks/) changed by a JSON Patch (RFC 6902), and must break exactly the rules named.",
  cases: RULE_CASES.map(([name, lookName, patch, rules]) => ({ name, look: lookName, patch, rules })),
});
const outcome = (run) => {
  try {
    return { result: run() };
  } catch (error) {
    if (!(error instanceof ThemeError)) throw error;
    return { error: { name: error.name, code: error.code, data: error.data } };
  }
};
write("refusals.json", {
  description: "The primary colour fixtures every platform runs (README 1.5 and section 4, checks 3, 7, 8 and 9), with the outcome each must give: the colour or the resolved colours, or the error's name, code and data. A look is an example (examples/<look>.tokens.json) or a test look (looks/<look>.tokens.json). The outcomes are the reference's (reference.mjs), written by make-fixtures.mjs.",
  calls: {
    typescript: "parseColourSetting(value) and resolveTokens(file, { primaryColour }), throwing ThemeError",
    swift: "ThemeColour.setting(_:) and ThemeTokens.resolved(primaryColour:), throwing ThemeError",
    kotlin: "parseColourSetting(value) and ThemeTokens.resolved(primaryColour), throwing ThemeException",
  },
  settings: SETTINGS.map((value) => {
    const { result, error } = outcome(() => parseColourSetting(value));
    return error ? { value, error } : { value, colour: result };
  }),
  resolutions: RESOLUTIONS.map((item) => {
    const { result, error } = outcome(() => resolveTokens(looks[item.look], { primaryColour: item.primaryColour }, validateShape));
    return error ? { ...item, error } : { ...item, colour: result.colour, derived: result.derived };
  }),
});
write("alpha-bytes.json", {
  description: "The alpha byte every platform uses, floor(alpha × 255 + 0.5) (README 1.7): the web's aa, Swift's alpha × 255, Kotlin's AA.",
  cases: [0.349, 0.5, 0, 1].map((alpha) => ({ alpha, byte: alphaByte(alpha) })),
});
console.log(`fixtures written below ${FIXTURES}`);
