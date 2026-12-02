// Writes the Gradle project of the shop's Android app with android-host's renderer and the installed settings: the build files
// and manifest, the Gradle wrapper with this folder's dependency locks, the look (site-theme's tokens as Kotlin, the theme's
// fonts in res/font and a launcher icon in its colours) and the app's texts (strings.xml from messages/<language>/app.json and
// this folder's messages/<language>/payments.json by the translations generator, and Kotlin accessors). With the payments
// slot installed (components/payments), the app pays with its payment sheet. Run from this folder:
// `node generate-project.ts`, then `./gradlew assembleDebug`. The app talks to the shop's address; SERVER_ADDRESS replaces it
// here, and `./gradlew assembleDebug -PserverUrl=<address>` at build time (an emulator reaches this Mac's localhost as
// http://10.0.2.2:<port>). PYTHON names the Python 3 that runs the translations generator.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { androidHostSettings, renderAndroid, writeAndroid, writeWrapper, type DependencyFiles } from "../components/android-host/server/index.ts";
import { installedSettings, resolveTheme, themeFonts, themes, type SiteTheme } from "../components/site-theme/web/index.ts";
import { languages as offeredLanguages } from "../components/translations/web/index.ts";
import { settings } from "../src/config.ts";

const here = new URL("./", import.meta.url);
const path = (relative: string) => fileURLToPath(new URL(relative, here));
const components = new URL("../components/", import.meta.url);
const has = (relative: string) => existsSync(new URL(relative, components));
// The app's own code is in this package, whatever the application id the owner chose.
const PACKAGE = "com.clodhub.webshop.app";
const generated = `app/src/main/java/${PACKAGE.replaceAll(".", "/")}/generated`;

// With the payments slot (stripe-payments, a server component), the payment sheet: Stripe's, presented by this folder's
// stripe-payments/ (the component's Android part to come, in its own package) with its Gradle dependencies, the app's sheet
// code in app/src/payments, and the locks with them; without it, app/src/no-payments stands in and the locks have none.
const payments = has("payments");
const paymentDeclarations: { dependencies: string[]; testDependencies: string[] } = payments
  ? JSON.parse(readFileSync(new URL("stripe-payments/gradle-dependencies.json", here), "utf8"))
  : { dependencies: [], testDependencies: [] };
const paymentSources = payments ? "payments" : "no-payments";

// The exact dependencies and their checksums, as android-host's wrapper takes them, each checked against the inventory.
const dependencyRoot = new URL(`./dependency-locks/${paymentSources}/`, import.meta.url);
const dependencyPaths = ["buildscript-gradle.lockfile", "app/buildscript-gradle.lockfile", "app/gradle.lockfile", "gradle/verification-metadata.xml"];
const inventory: { path: string; digest: string }[] = JSON.parse(readFileSync(new URL("inventory.json", dependencyRoot), "utf8"));
if (inventory.length !== dependencyPaths.length || new Set(inventory.map((item) => item.path)).size !== inventory.length || inventory.some((item) => !dependencyPaths.includes(item.path))) {
  throw new Error("invalid Android dependency inventory");
}
const dependencyFiles = Object.fromEntries(inventory.map((item) => {
  const raw = readFileSync(new URL(item.path, dependencyRoot));
  if (createHash("sha256").update(raw).digest("hex") !== item.digest) throw new Error(`Android dependency digest mismatch: ${item.path}`);
  return [item.path, raw.toString("utf8")];
})) as DependencyFiles;
writeWrapper(path("."), dependencyFiles);

// Every installed component's Kotlin sources and resources join the app. android-host takes nothing from their manifests, so
// their permissions and application entries (booking-reminders' receiver) are copied into the app's manifest below.
const names = readdirSync(components).filter((name) => has(`${name}/android/src/main/java`)).sort();
const manifests = names.filter((name) => has(`${name}/android/src/main/AndroidManifest.xml`))
  .map((name) => readFileSync(new URL(`${name}/android/src/main/AndroidManifest.xml`, components), "utf8").replace(/<!--[\s\S]*?-->/g, ""));
const componentPermissions = manifests.flatMap((text) => [...text.matchAll(/<uses-permission\s+android:name="([A-Za-z0-9_.]+)"\s*\/>/g)].map((match) => match[1]));
const componentEntries = manifests.map((text) => /<application>([\s\S]*?)<\/application>/.exec(text)?.[1].replace(/^\s*\n/, "").trimEnd() ?? "").filter(Boolean);

const files = renderAndroid(androidHostSettings, {
  componentFolders: names.map((name) => `../components/${name}/android`),
  kotlinSerialization: true,
  dependencies: ["org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0", "org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2", ...paymentDeclarations.dependencies],
  testDependencies: existsSync(path("app/src/test")) ? ["junit:junit:4.13.2", ...paymentDeclarations.testDependencies] : [],
  permissions: [...new Set(["android.permission.INTERNET", ...componentPermissions])],
  activityName: `${PACKAGE}.MainActivity`,
  orientation: "unspecified",
  buildConfigStrings: [{ name: "SERVER_URL", property: "serverUrl", value: process.env.SERVER_ADDRESS ?? settings.siteAddress }],
});

// What android-host's renderer has no option for yet: the app's namespace apart from its application id (the app's code names
// R and BuildConfig in its own package), the shop API's types in ../src/main/java, the payment sheet's code, the unit tests'
// fixtures and the instrumented test's runner and libraries, at the Compose version android-host pins.
const compose = /platform\("androidx\.compose:compose-bom:([0-9.]+)"\)/.exec(files["app/build.gradle.kts"])?.[1];
if (!compose) throw new Error("android-host's app build file names no Compose bill of materials");
const androidTests = existsSync(path("app/src/androidTest"));
const fixtures = existsSync(new URL("../tests/fixtures/api/v1", import.meta.url));
files["app/build.gradle.kts"] += [
  "",
  "// Written by generate-project.ts.",
  "android {",
  `    namespace = "${PACKAGE}"`,
  '    sourceSets.getByName("main").java.srcDir("../src/main/java")',
  `    sourceSets.getByName("main").java.srcDir("src/${paymentSources}/java")`,
  ...(payments ? ['    sourceSets.getByName("main").java.srcDir("../stripe-payments/src/main/java")'] : []),
  ...(payments && existsSync(path("app/src/test")) ? ['    sourceSets.getByName("test").java.srcDir("../stripe-payments/src/test/java")'] : []),
  ...(fixtures && existsSync(path("app/src/test")) ? ['    sourceSets.getByName("test").resources.srcDir("../../tests/fixtures/api/v1")'] : []),
  ...(androidTests ? ['    defaultConfig { testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner" }'] : []),
  "    testOptions { unitTests.isReturnDefaultValues = true }",
  "}",
  ...(androidTests ? [
    "",
    "dependencies {",
    `    androidTestImplementation(platform("androidx.compose:compose-bom:${compose}"))`,
    '    androidTestImplementation("androidx.compose.ui:ui-test-junit4")',
    '    androidTestImplementation("androidx.test:runner:1.7.0")',
    '    androidTestImplementation("androidx.test.ext:junit:1.3.0")',
    '    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")',
    "}",
  ] : []),
  "",
].join("\n");

// The manifest: plain http only where the network security config allows it (the emulator's host, in debug builds), and the
// components' application entries.
let manifest = files["app/src/main/AndroidManifest.xml"];
if (!manifest.includes('android:allowBackup="false"') || !manifest.includes("    </application>")) throw new Error("android-host's manifest changed shape");
manifest = manifest.replace('android:allowBackup="false"', 'android:allowBackup="false"\n        android:networkSecurityConfig="@xml/network_security_config"');
manifest = manifest.replace("    </application>", [...componentEntries, "    </application>"].join("\n"));
files["app/src/main/AndroidManifest.xml"] = manifest;

// The look: the installed theme's colours, corners and type scale as Kotlin, its bundled fonts in res/font (each family's
// licence beside the app's other licences, in assets/licences), and the launcher icon in its colours.
const theme = resolveTheme(themes, installedSettings());
const fonts = themeFonts(theme);
const fontFolder = "app/src/main/res/font";
const licenceFolder = "app/src/main/assets/licences";
for (const folder of [fontFolder, licenceFolder]) {
  rmSync(path(folder), { recursive: true, force: true });
  mkdirSync(path(folder), { recursive: true });
}
const resourceName = (file: string) => basename(file).replace(/\.[A-Za-z0-9]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
const GENERIC: Record<string, string> = { serif: "Serif", "ui-serif": "Serif", monospace: "Monospace", "ui-monospace": "Monospace", cursive: "Cursive" };
const fontFamily = (family: typeof fonts.heading, stack: string[]) => {
  if (!family) return `FontFamily.${GENERIC[stack.at(-1) ?? ""] ?? "SansSerif"}`;
  const entries: string[] = [];
  for (const file of family.files) {
    const source = new URL(`../components/site-theme/web/${file.path}`, import.meta.url);
    if (createHash("sha256").update(readFileSync(source)).digest("hex") !== file.digest) throw new Error(`site-theme font ${file.path}: digest mismatch`);
    copyFileSync(source, path(`${fontFolder}/${resourceName(file.path)}${file.path.slice(file.path.lastIndexOf("."))}`));
    // A variable font serves every weight of its range, each set on its weight axis; a fixed one, its own weight.
    const [low, high] = file.weight.split(" ").map(Number);
    for (let weight = low; weight <= (high ?? low); weight += 100) entries.push(`Font(R.font.${resourceName(file.path)}, FontWeight(${weight}))`);
  }
  copyFileSync(new URL(`../components/site-theme/web/${family.licence}`, import.meta.url), path(`${licenceFolder}/${family.family.replace(/[^A-Za-z0-9]/g, "")}-OFL.txt`));
  return `FontFamily(\n        ${entries.join(",\n        ")},\n    )`;
};
const colour = (hex: string) => `Color(0xFF${hex.slice(1).toUpperCase()})`;
const number = (value: number) => (Number.isInteger(value) ? `${value}` : `${Number(value.toFixed(2))}`);
const length = (text: string) => (text.endsWith("rem") || text.endsWith("em") ? parseFloat(text) * 16 : parseFloat(text));
// Each step of the web's type scale and its size in sp on a phone; sp follows the system's font size.
const STEPS: Array<[keyof SiteTheme["scale"], string, number]> = [
  ["display", "display", 34], ["h1", "h1", 28], ["h2", "h2", 22], ["h3", "h3", 20], ["h4", "h4", 18],
  ["body-lg", "bodyLarge", 17], ["body", "body", 16], ["body-sm", "bodySmall", 14], ["caption", "caption", 12],
];
const themeKotlin = [
  `// Generated by generate-project.ts from site-theme's tokens (the ${theme.name} theme); nothing else writes this file.`,
  `package ${PACKAGE}`,
  "",
  "import androidx.compose.ui.graphics.Color",
  "import androidx.compose.ui.text.font.Font",
  "import androidx.compose.ui.text.font.FontFamily",
  "import androidx.compose.ui.text.font.FontWeight",
  "import androidx.compose.ui.unit.TextUnit",
  "import androidx.compose.ui.unit.dp",
  "import androidx.compose.ui.unit.sp",
  "",
  "object ShopTheme {",
  `    const val NAME = ${JSON.stringify(theme.name)}`,
  `    const val DARK = ${theme.scheme === "dark"}`,
  "",
  "    object Colour {",
  ...Object.entries(theme.colour).map(([name, hex]) => `        val ${name} = ${colour(hex)}`),
  "    }",
  "",
  "    object Radius {",
  ...Object.entries(theme.radius).map(([name, text]) => `        val ${name} = ${number(length(text))}.dp`),
  "    }",
  "",
  "    enum class Family { HEADING, BODY }",
  "",
  "    class Step(val family: Family, val weight: FontWeight, val size: TextUnit, val lineHeight: TextUnit)",
  "",
  "    // The type scale: each step's family, weight, size and line height.",
  "    object Scale {",
  ...STEPS.map(([step, name, size]) => {
    const token = theme.scale[step];
    return `        val ${name} = Step(Family.${token.family.toUpperCase()}, FontWeight(${token.weight}), ${size}.sp, ${number(size * parseFloat(token.lineHeight))}.sp)`;
  }),
  "    }",
  "",
  "    // Each family's bundled font (res/font), or the system font of its kind.",
  `    val headingFont: FontFamily = ${fontFamily(fonts.heading, theme.font.heading)}`,
  `    val bodyFont: FontFamily = ${fontFamily(fonts.body, theme.font.body)}`,
  "}",
  "",
].join("\n");
files[`${generated}/ShopTheme.kt`] = themeKotlin;
const icon = (body: string) => ['<?xml version="1.0" encoding="utf-8"?>',
  '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
  '    android:width="108dp" android:height="108dp"',
  '    android:viewportWidth="108" android:viewportHeight="108">', body, "</vector>", ""].join("\n");
files["app/src/main/res/drawable/ic_launcher_background.xml"] = icon(`    <path android:fillColor="${theme.colour.background}" android:pathData="M0,0h108v108h-108z" />`);
files["app/src/main/res/drawable/ic_launcher_foreground.xml"] = icon([
  `    <path android:fillColor="${theme.colour.accent}" android:pathData="M37,35h34a6,6 0 0 1 6,6v30a6,6 0 0 1 -6,6h-34a6,6 0 0 1 -6,-6v-30a6,6 0 0 1 6,-6z" />`,
  `    <path android:fillColor="${theme.colour.textSoft}" android:pathData="M42,29h5v12h-5z M61,29h5v12h-5z" />`,
  `    <path android:fillColor="${theme.colour.background}" android:pathData="M45,57l4,-4l5,5l11,-11l4,4l-15,15z" />`,
].join("\n"));

// The app's texts: messages/<language>/app.json in each language the shop offers, keys flattened from app.home.title to
// app_home_title, made into strings.xml by the translations generator and given Kotlin accessors. This folder's
// messages/<language>/payments.json adds the texts only the Android app has so far; a key both have takes the shared text.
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
  const own = new URL(`./messages/${language}/payments.json`, here);
  const added = existsSync(own) ? flatten(JSON.parse(readFileSync(own, "utf8")).app, "app", {}, `android/messages/${language}/payments.json`) : {};
  return [language, { ...added, ...flatten(JSON.parse(readFileSync(file, "utf8")).app, "app", {}, `messages/${language}/app.json`) }];
}));
const table: Record<string, Record<string, string>> = {};
for (const [key, english] of Object.entries(texts.en)) table[key] = Object.fromEntries(languages.map((language) => [language, texts[language][key] ?? english]));
const resources = path("app/src/main/res");
mkdirSync(resources, { recursive: true });
for (const folder of readdirSync(resources)) if (/^values(-[a-z]{2})?$/.test(folder)) rmSync(`${resources}/${folder}/strings.xml`, { force: true });
const work = path("build/strings");
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
writeFileSync(`${work}/strings.json`, JSON.stringify(table, null, 2));
execFileSync(process.env.PYTHON ?? "python3", ["-B", fileURLToPath(new URL("../components/translations/scripts/generate.py", import.meta.url)),
  "--strings", `${work}/strings.json`, "--web", `${work}/web`, "--apple", `${work}/apple`, "--android", resources,
  "--languages", languages.join(" ")], { stdio: "inherit" });
rmSync(work, { recursive: true, force: true });
// Native placeholders are numbered in the order they first appear in English, so each accessor passes them in that order.
const KEYWORDS = new Set(["as", "break", "class", "continue", "do", "else", "false", "for", "fun", "if", "in", "interface", "is", "null", "object", "package", "return", "super", "this", "throw", "true", "try", "typealias", "typeof", "val", "var", "when", "while"]);
const accessor = (key: string, english: string) => {
  const name = key.slice("app_".length).replace(/_([A-Za-z])/g, (_match, letter: string) => letter.toUpperCase());
  const parameters = [...new Set([...english.matchAll(/\{(\w+)\}/g)].map((match) => match[1]))].map((label) => (KEYWORDS.has(label) ? `\`${label}\`` : label));
  const comment = `    /** ${english.replace(/\s+/g, " ").replaceAll("*/", "* /")} */`;
  if (!parameters.length) return `${comment}\n    val ${name}: String get() = Texts.text(R.string.${key})`;
  return `${comment}\n    fun ${name}(${parameters.map((label) => `${label}: String`).join(", ")}): String = Texts.text(R.string.${key}, ${parameters.join(", ")})`;
};
files[`${generated}/AppText.kt`] = [
  "// Generated by generate-project.ts from messages/en/app.json; nothing else writes this file.",
  `package ${PACKAGE}`,
  "",
  "object AppText {",
  `    val languages: List<String> = listOf(${languages.map((language) => JSON.stringify(language)).join(", ")})`,
  "",
  Object.entries(texts.en).map(([key, english]) => accessor(key, english)).join("\n"),
  "}",
  "",
].join("\n");

rmSync(path(generated), { recursive: true, force: true });
writeAndroid(path("."), files);
console.log(`Android project written with ${names.length} component folders${payments ? " and the payment sheet" : ""}; theme ${theme.name}; languages ${languages.join(" ")}; ${Object.keys(texts.en).length} texts${androidTests ? "; instrumented tests" : ""}.`);
