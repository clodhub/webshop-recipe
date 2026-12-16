// Writes the Xcode project of the shop's app for iPhone, iPad and Mac with apple-host's renderer and the installed settings:
// project.yml and its Info.plist, the general appearance as Swift with packaged fonts, the app's texts
// (Localizable.xcstrings from messages/<language>/app.json by the translations generator, and Swift accessors) and the test
// targets. Run from this folder: `node generate-project.ts`, then `xcodegen generate`. SERVER_ADDRESS replaces the shop's
// address, PYTHON the Python 3 that runs the translations generator.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { appleHostSettings, renderApple, writeApple } from "../components/apple-host/server/index.ts";
import { fontFiles, tokens } from "../components/theme/web/index.ts";
import { shopTheme, type ShopTheme } from "../src/features/theme-values.ts";
import { writeThemeAssets } from "../scripts/theme-assets.ts";
import { languages as offeredLanguages } from "../components/translations/web/index.ts";
import { settings } from "../src/config.ts";

const here = new URL("./", import.meta.url);
const path = (relative: string) => fileURLToPath(new URL(relative, here));
const components = new URL("../components/", import.meta.url);
const has = (relative: string) => existsSync(new URL(relative, components));

// The Apple TV display comes in a later version of the app, so the project has the iPhone, iPad and Mac app only.
const targets = appleHostSettings.targets.split(/\s+/).filter((target) => target && target !== "tvos").join(" ");
const scheme = appleHostSettings.scheme;
const { files, message } = renderApple({ ...appleHostSettings, targets }, {
  // Every installed component's Swift sources join the app's module, and so do the app's own (Sources/App, Sources/ShopAPI).
  componentSources: [
    ...readdirSync(components).filter((name) => name !== "apple-host" && has(`${name}/apple/Sources`)).sort().map((name) => `../components/${name}/apple/Sources`),
    "Sources",
  ],
  serverAddress: process.env.SERVER_ADDRESS ?? settings.siteAddress,
  appCategory: "public.app-category.lifestyle",
  backgroundModes: [],
});
if (!Object.keys(files).length) {
  console.log(message);
  process.exit(0);
}

// The look: the installed theme's colours, corners and type scale as Swift, and its bundled fonts in the app's Art folder,
// which the app bundle keeps as a folder (the build needs that folder to exist, fonts or not).
const resolvedTheme = tokens();
const theme = shopTheme(resolvedTheme);
const fonts = resolvedTheme.fonts;
const fontFolder = `${scheme}/Art/Fonts`;
rmSync(path(fontFolder), { recursive: true, force: true });
mkdirSync(path(fontFolder), { recursive: true });
writeThemeAssets(fileURLToPath(new URL("../", import.meta.url)), path(fontFolder), fontFiles(resolvedTheme, "apple"));
const fontFile = (stack: string[]) => {
  const family = fonts.find((family) => family.family === stack[0]);
  const files = family?.files.filter((file) => file.platforms.includes("apple")) ?? [];
  const regular = files.find((file) => file.style === "normal" && file.weight.min <= 400 && file.weight.max >= 400) ?? files[0];
  return regular?.installed ?? null;
};
const swiftString = (text: string | null) => (text === null ? "nil" : JSON.stringify(text));
const colour = (hex: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const alpha = hex.length === 9 ? parseInt(hex.slice(7, 9), 16) : 255;
  return `Color(.sRGB, red: ${red} / 255, green: ${green} / 255, blue: ${blue} / 255, opacity: ${alpha} / 255)`;
};
const points = (length: number) => length;
const WEIGHTS: Record<string, string> = { "100": "ultraLight", "200": "thin", "300": "light", "400": "regular", "500": "medium", "600": "semibold", "700": "bold", "800": "heavy", "900": "black" };
const DESIGNS: Record<string, string> = { serif: "serif", "ui-serif": "serif", monospace: "monospaced", "ui-monospace": "monospaced", "ui-rounded": "rounded" };
// Each step of the web's type scale and the system text style whose size, and Dynamic Type, it follows.
const STYLES: Array<[keyof ShopTheme["scale"], string, string]> = [
  ["display", "display", "largeTitle"], ["h1", "h1", "title"], ["h2", "h2", "title2"], ["h3", "h3", "title3"], ["h4", "h4", "headline"],
  ["body-lg", "bodyLarge", "body"], ["body", "body", "body"], ["body-sm", "bodySmall", "subheadline"], ["caption", "caption", "caption"],
];
const themeSwift = [
  `// Generated from the ${theme.name} appearance.`,
  "import SwiftUI",
  "",
  "enum ShopTheme {",
  `    static let name = ${JSON.stringify(theme.name)}`,
  `    static let scheme: ColorScheme = .${theme.scheme}`,
  "",
  "    enum Colour {",
  ...Object.entries(theme.colour).map(([name, hex]) => `        static let ${name} = ${colour(hex)}`),
  "    }",
  "",
  "    enum Radius {",
  ...Object.entries(theme.radius).map(([name, length]) => `        static let ${name}: CGFloat = ${points(length)}`),
  "    }",
  "",
  "    enum Family {",
  "        case heading, body",
  "    }",
  "",
  "    struct Step {",
  "        let family: Family",
  "        let weight: Font.Weight",
  "        let style: Font.TextStyle",
  "        let size: CGFloat",
  "    }",
  "",
  "    // The type scale: each step's family and weight; its size follows the system text style, so Dynamic Type applies.",
  "    enum Scale {",
  ...STYLES.map(([step, name, style]) => `        static let ${name} = Step(family: .${theme.scale[step].family}, weight: .${WEIGHTS[theme.scale[step].weight] ?? "regular"}, style: .${style}, size: ${theme.scale[step].compactSize * 16})`),
  "    }",
  "",
  "    // Each family's bundled font file (in Art/Fonts), or nil for the system font of its design.",
  `    static let headingFont: String? = ${swiftString(fontFile(theme.font.heading))}`,
  `    static let bodyFont: String? = ${swiftString(fontFile(theme.font.body))}`,
  `    static let headingDesign: Font.Design = .${DESIGNS[theme.font.heading.at(-1) ?? ""] ?? "default"}`,
  `    static let bodyDesign: Font.Design = .${DESIGNS[theme.font.body.at(-1) ?? ""] ?? "default"}`,
  "}",
  "",
].join("\n");
files[`${scheme}/Sources/ShopTheme.swift`] = themeSwift;

// The app's texts: messages/<language>/app.json in each language the shop offers, keys flattened from app.home.title to
// app_home_title, made into the string catalogue by the translations generator and given Swift accessors.
const unrendered = /^\{\{[A-Za-z][A-Za-z0-9_.-]*\}\}$/.test(offeredLanguages);
const languages = (unrendered ? "en fr de es" : offeredLanguages).split(/\s+/).filter(Boolean);
const flatten = (value: unknown, prefix: string, into: Record<string, string>, where: string) => {
  if (typeof value === "string") {
    into[prefix] = value;
    return into;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${where}: ${prefix} is not text`);
  for (const [key, item] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) throw new Error(`${where}: key ${key} must be letters and digits`);
    flatten(item, `${prefix}_${key}`, into, where);
  }
  return into;
};
const texts = Object.fromEntries(languages.map((language) => {
  const file = new URL(`../messages/${language}/app.json`, import.meta.url);
  if (!existsSync(file)) throw new Error(`messages/${language}/app.json is missing`);
  return [language, flatten(JSON.parse(readFileSync(file, "utf8")).app, "app", {}, `messages/${language}/app.json`)];
}));
const table: Record<string, Record<string, string>> = {};
for (const [key, english] of Object.entries(texts.en)) table[key] = Object.fromEntries(languages.map((language) => [language, texts[language][key] ?? english]));
const work = path("build/strings");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
writeFileSync(`${work}/strings.json`, JSON.stringify(table, null, 2));
execFileSync(process.env.PYTHON ?? "python3", ["-B", fileURLToPath(new URL("../components/translations/scripts/generate.py", import.meta.url)),
  "--strings", `${work}/strings.json`, "--web", `${work}/web`, "--apple", path(`${scheme}/Resources`), "--android", `${work}/android`,
  "--languages", languages.join(" ")], { stdio: "inherit" });
rmSync(work, { recursive: true, force: true });
// Native placeholders are numbered in the order they first appear in English, so each accessor passes them in that order.
const accessor = (key: string, english: string) => {
  const name = key.slice("app_".length).replace(/_([A-Za-z])/g, (_match, letter: string) => letter.toUpperCase());
  const names = [...new Set([...english.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))];
  const comment = `    /// ${english.replace(/\s+/g, " ")}`;
  if (!names.length) return `${comment}\n    static var ${name}: String { Texts.text(${JSON.stringify(key)}) }`;
  const parameters = names.map((label, index) => `${label} p${index}: String`).join(", ");
  return `${comment}\n    static func ${name}(${parameters}) -> String { Texts.text(${JSON.stringify(key)}, [${names.map((_, index) => `p${index}`).join(", ")}]) }`;
};
files[`${scheme}/Sources/AppText.swift`] = [
  "// Generated by generate-project.ts from messages/en/app.json; nothing else writes this file.",
  "",
  "enum AppText {",
  Object.entries(texts.en).map(([key, english]) => accessor(key, english)).join("\n"),
  "}",
  "",
].join("\n");

// The test targets, when their sources are installed: unit tests of the view models over the API's fixtures, and the UI
// test that books and pays against a running shop. They join the project through an included spec.
const testTargets: string[] = [];
if (existsSync(path("Tests"))) {
  testTargets.push([
    `  ${scheme}Tests:`,
    "    type: bundle.unit-test",
    "    platform: iOS",
    "    sources:",
    "      - Tests",
    ...(existsSync(new URL("../tests/fixtures/api/v1", import.meta.url)) ? ["      - path: ../tests/fixtures/api/v1", "        type: folder", "        buildPhase: resources"] : []),
    "    dependencies:",
    `      - target: ${scheme}`,
    "    settings:",
    "      base:",
    "        GENERATE_INFOPLIST_FILE: YES",
    `        PRODUCT_BUNDLE_IDENTIFIER: ${JSON.stringify(`${appleHostSettings.bundleIdentifier}.tests`)}`,
    "",
  ].join("\n"));
}
if (existsSync(path("UITests"))) {
  testTargets.push([
    `  ${scheme}UITests:`,
    "    type: bundle.ui-testing",
    "    platform: iOS",
    "    sources:",
    "      - UITests",
    "    dependencies:",
    `      - target: ${scheme}`,
    "    settings:",
    "      base:",
    "        GENERATE_INFOPLIST_FILE: YES",
    `        PRODUCT_BUNDLE_IDENTIFIER: ${JSON.stringify(`${appleHostSettings.bundleIdentifier}.uitests`)}`,
    `        TEST_TARGET_NAME: ${scheme}`,
    "",
  ].join("\n"));
}
if (testTargets.length) {
  const names = testTargets.map((target) => target.split(":")[0].trim());
  files["tests.yml"] = ["targets:", ...testTargets, "schemes:", `  ${scheme}:`, "    test:", "      config: Debug", "      targets:", ...names.map((name) => `        - ${name}`), ""].join("\n");
  files["project.yml"] = `include:\n  - tests.yml\n${files["project.yml"]}`;
}

writeApple(path("."), files);
console.log(`${message} Theme ${theme.name}; languages ${languages.join(" ")}; ${Object.keys(texts.en).length} texts${testTargets.length ? `; test targets ${testTargets.length}` : ""}.`);
