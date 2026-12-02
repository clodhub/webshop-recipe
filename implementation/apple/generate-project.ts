// Writes the Xcode project of the shop's app for iPhone, iPad and Mac with apple-host's renderer and the installed settings:
// project.yml and its Info.plist, the look's fonts (the theme component's Swift gives its values), the app's texts
// (Localizable.xcstrings from messages/<language>/app.json by the translations generator, and Swift accessors) and the test
// targets. With the payments slot installed (components/payments), the app pays in Stripe's payment sheet (Sources/Payments)
// with Stripe's Swift package, pinned by dependency-locks/Package.resolved; without it, Sources/NoPayments stands in. Run from
// this folder: `node generate-project.ts`, then `xcodegen generate`. SERVER_ADDRESS replaces the shop's address, PYTHON the
// Python 3 that runs the translations generator.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { appleHostSettings, renderApple, writeApple } from "../components/apple-host/server/index.ts";
import { fontFiles, tokens } from "../components/theme/web/index.ts";
import { languages as offeredLanguages } from "../components/translations/web/index.ts";
import { settings } from "../src/config.ts";

const here = new URL("./", import.meta.url);
const path = (relative: string) => fileURLToPath(new URL(relative, here));
const components = new URL("../components/", import.meta.url);
const has = (relative: string) => existsSync(new URL(relative, components));

// The Apple TV display comes in a later version of the app, so the project has the iPhone, iPad and Mac app only.
const targets = appleHostSettings.targets.split(/\s+/).filter((target) => target && target !== "tvos").join(" ");
const scheme = appleHostSettings.scheme;
const installed = readdirSync(components).filter((name) => name !== "apple-host").sort();
const payments = has("payments");
// Stripe's payment sheet: its Swift Package Manager mirror of stripe-ios, at the version dependency-locks/Package.resolved pins.
const stripe = { name: "StripePaymentSheet", url: "https://github.com/stripe/stripe-ios-spm", from: "27.0.0" };
const { files, message } = renderApple({ ...appleHostSettings, targets }, {
  // Every installed component's Swift sources join the app's module, and so do the app's own: its screens and models, the
  // shop API's types, and the payment sheet's adapter or its stand-in.
  componentSources: [
    ...installed.filter((name) => has(`${name}/apple/Sources`)).map((name) => `../components/${name}/apple/Sources`),
    "Sources/App", "Sources/ShopAPI", payments ? "Sources/Payments" : "Sources/NoPayments",
  ],
  packages: payments ? [stripe] : [],
  serverAddress: process.env.SERVER_ADDRESS ?? settings.siteAddress,
  appCategory: "public.app-category.lifestyle",
  backgroundModes: [],
});
if (!Object.keys(files).length) {
  console.log(message);
  process.exit(0);
}

// The look: the installed theme component's own Swift reads its tokens. Its Apple font files and their licences go into the
// bundle's clod-theme-assets/ folder at their destinations, each checked against its digest first, and Info.plist lists the
// fonts in UIAppFonts, so the system registers them at launch, as apple-host delivers a look's fonts.
const look = tokens();
const fonts = fontFiles(look, "apple");
const assetFolder = `${scheme}/clod-theme-assets`;
rmSync(path(assetFolder), { recursive: true, force: true });
mkdirSync(path(assetFolder), { recursive: true });
for (const font of fonts) {
  for (const entry of [font, font.licence]) {
    if (!/^fonts\/[a-z0-9-]+\/[A-Za-z0-9._-]+$/.test(entry.destination)) throw new Error(`theme font: not a destination below fonts/: ${entry.destination}`);
    const source = new URL(`../${entry.source}`, import.meta.url);
    if (createHash("sha256").update(readFileSync(source)).digest("hex") !== entry.digest) throw new Error(`theme font ${entry.source}: digest mismatch`);
    mkdirSync(dirname(path(`${assetFolder}/${entry.destination}`)), { recursive: true });
    copyFileSync(source, path(`${assetFolder}/${entry.destination}`));
  }
}
// apple-host's project names the app's Art folder, which the build needs to exist, art or not.
mkdirSync(path(`${scheme}/Art`), { recursive: true });
const artFolder = `      - path: ${scheme}/Art\n        type: folder\n        buildPhase: resources\n        optional: true\n`;
if (!files["project.yml"].includes(artFolder)) throw new Error("apple-host's project.yml changed shape");
files["project.yml"] = files["project.yml"].replace(artFolder, `${artFolder}      - path: ${assetFolder}\n        type: folder\n        buildPhase: resources\n`);
for (const name of Object.keys(files).filter((file) => file.endsWith("Info.plist"))) {
  if (files[name].includes("<key>UIAppFonts</key>") || !files[name].includes("<dict>\n")) throw new Error(`apple-host's ${name} changed shape`);
  if (!fonts.length) continue;
  const list = fonts.map((font) => `\t\t<string>clod-theme-assets/${font.destination}</string>\n`).join("");
  files[name] = files[name].replace("<dict>\n", `<dict>\n\t<key>UIAppFonts</key>\n\t<array>\n${list}\t</array>\n`);
}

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
if (payments) {
  const dependencyRoot = new URL("./dependency-locks/", import.meta.url);
  const inventory = JSON.parse(readFileSync(new URL("inventory.json", dependencyRoot), "utf8"));
  if (!Array.isArray(inventory) || inventory.length !== 1 || inventory[0].path !== "Package.resolved") throw new Error("invalid Apple dependency inventory");
  const source = new URL("Package.resolved", dependencyRoot);
  if (createHash("sha256").update(readFileSync(source)).digest("hex") !== inventory[0].digest) throw new Error("Apple dependency digest mismatch");
  const target = path(`${scheme}.xcodeproj/project.xcworkspace/xcshareddata/swiftpm`);
  mkdirSync(target, { recursive: true });
  copyFileSync(source, `${target}/Package.resolved`);
}
console.log(`${message} Look ${look.name}, ${fonts.length} font files; languages ${languages.join(" ")}; ${Object.keys(texts.en).length} texts${testTargets.length ? `; test targets ${testTargets.length}` : ""}`
  + `${payments ? `; Stripe's payment sheet (${stripe.name} ${stripe.from})` : ""}.`);
