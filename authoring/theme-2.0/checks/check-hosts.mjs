// Each example's font records through the three hosts' own code, copied into this run's temporary folder: web-host's fontAssets and
// webHostConfig, apple-host's renderApple and its copy step, android-host's renderFontAssets with applicationRoot "." and "..", and
// the Gradle check it writes, compiled with kotlinc under clod's gradle lock (skipped, with a message, when kotlinc is missing).
// The hosts' folders are only read.
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, componentValidator, examples, themeDocument } from "./lib.mjs";
import * as R from "./reference.mjs";
import { fontFaceRules, fontFiles } from "./font-records.mjs";
import { shopFile } from "./sources.mjs";

const hashOf = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const APPLE_SETTINGS = { bundleIdentifier: "app.example.theme", displayName: "Theme", scheme: "Theme", targets: "ios macos tvos" };
const WEB_SETTINGS = { applicationId: "shop", applicationName: "Shop", shortName: "Shop", themeColour: "actionPrimary", backgroundColour: "surfaceBase", iconPath: "icon", webAddress: "https://shop.example.test" };
const urlsOf = (css, from) => [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => (from ? new URL(m[1], from).pathname : m[1]));
const appleFonts = (plist) => [...(plist.match(/<key>UIAppFonts<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? "").matchAll(/<string>([^<]+)<\/string>/g)].map((m) => m[1]);

async function copyHosts(temp) {
  const hosts = `${temp}/hosts`;
  mkdirSync(`${hosts}/web-host/public`, { recursive: true });
  for (const f of ["fonts.ts", "render.ts", "vite.ts", "public/sw.js"]) copyFileSync(`${ROOT}/components/web-host/implementation/web/${f}`, `${hosts}/web-host/${f}`);
  mkdirSync(`${hosts}/apple-host`, { recursive: true });
  for (const f of ["fonts.ts", "render.ts"]) copyFileSync(`${ROOT}/components/apple-host/implementation/apple/${f}`, `${hosts}/apple-host/${f}`);
  cpSync(`${ROOT}/components/apple-host/implementation/apple/templates`, `${hosts}/apple-host/templates`, { recursive: true });
  mkdirSync(`${hosts}/android-host`, { recursive: true });
  copyFileSync(`${ROOT}/components/android-host/implementation/android/fonts.ts`, `${hosts}/android-host/fonts.ts`);
  const load = (path) => import(pathToFileURL(`${hosts}/${path}`).href);
  return { ...(await load("web-host/fonts.ts")), ...(await load("web-host/vite.ts")), ...(await load("apple-host/render.ts")), ...(await load("android-host/fonts.ts")) };
}

// A test application: the look's fonts and licences installed below components/theme/, as clod installs them.
function application(temp, name, file) {
  const app = `${temp}/apps/${name}`;
  for (const folder of ["web", "app", "android/app"]) mkdirSync(`${app}/${folder}`, { recursive: true });
  for (const record of file.$extensions["com.clodhub.theme"].fonts) {
    for (const [packaged, installed] of [...record.files.map((f) => [f.packaged, f.installed]), [record.licence.packaged, record.licence.installed]]) {
      mkdirSync(dirname(`${app}/components/theme/${installed}`), { recursive: true });
      copyFileSync(shopFile(packaged), `${app}/components/theme/${installed}`);
    }
  }
  return app;
}

export async function check(t, { temp }) {
  const { fontAssets, webHostConfig, renderApple, writeApple, renderFontAssets } = await copyHosts(temp);
  const assetValid = componentValidator(themeDocument, "FontAsset");
  const counts = { web: [0, 0], apple: [0, 0], android: [0, 0] };
  const tally = (platform, list) => { counts[platform][0] += list.length; counts[platform][1] += new Set(list.map((e) => e.licence.destination)).size; };
  const gradleCases = [];
  const gradleCase = (name, gradle, moduleDir, expect) => {
    const end = gradle.indexOf("\ncheckThemeFontFiles()\n") + "\ncheckThemeFontFiles()\n".length;
    gradleCases.push({ name, expect, body: `    val projectDir = java.io.File(${JSON.stringify(moduleDir)})\n${gradle.slice(0, end)}` });
  };

  for (const [name, file] of Object.entries(examples)) {
    const app = application(temp, name, file);
    const tokens = R.resolve(file);
    const lists = { web: fontFiles(tokens, "web"), apple: fontFiles(tokens, "apple"), android: fontFiles(tokens, "android") };
    for (const [platform, list] of Object.entries(lists)) t.ok(list.every((entry) => assetValid(entry)), `${name} ${platform}: records against theme.json's FontAsset`);
    t.ok(lists.web.every((e, i) => [lists.apple, lists.android].every((list) => !list[i] || list[i].source === e.source)), `${name}: the platforms' sources differ`);

    // web-host: fontAssets, then webHostConfig in web and desktop builds; fontFaceRules' addresses.
    const fontCss = fontFaceRules(tokens);
    let assets = {};
    try { assets = fontAssets(app, lists.web); } catch (error) { t.fail(`${name}: web-host's fontAssets refuses the web records: ${error.message}`); }
    const destinations = [...new Set(lists.web.flatMap((e) => [e.destination, e.licence.destination]))].sort();
    t.ok(JSON.stringify(Object.keys(assets).sort()) === JSON.stringify(destinations), `${name}: fontAssets' files`);
    for (const e of lists.web) t.ok(assets[e.destination] && Buffer.compare(Buffer.from(assets[e.destination].body), readFileSync(`${app}/${e.source}`)) === 0, `${name}: ${e.destination} bytes`);
    t.ok(JSON.stringify(urlsOf(fontCss, "https://example.test/shop/theme-fonts.css")) === JSON.stringify(lists.web.map((e) => `/shop/${e.destination}`)), `${name}: fontFaceRules' addresses from theme-fonts.css`);
    t.ok(JSON.stringify(urlsOf(fontFaceRules(tokens, "/"))) === JSON.stringify(lists.web.map((e) => `/${e.destination}`)), `${name}: fontFaceRules with base /`);
    const scheme = R.shellAppearance(tokens).scheme;
    for (const mode of ["production", "desktop"]) {
      const config = webHostConfig({ mode, root: `${app}/web`, settings: WEB_SETTINGS, colours: R.colourTable(tokens), scheme, fontCss, fonts: lists.web });
      const emitted = {};
      config.plugins[0].generateBundle.call({ emitFile: (f) => { emitted[f.fileName] = f.source; return f.fileName; } });
      const tags = config.plugins[0].transformIndexHtml.handler("").tags;
      for (const e of lists.web) t.ok(emitted[e.destination] && emitted[e.licence.destination], `${name} ${mode}: ${e.destination} not emitted`);
      t.ok(fontCss ? emitted["theme-fonts.css"] === fontCss : !("theme-fonts.css" in emitted), `${name} ${mode}: theme-fonts.css`);
      t.ok(tags.some((tag) => tag.attrs?.name === "color-scheme" && tag.attrs.content === scheme), `${name} ${mode}: the color-scheme meta tag`);
      t.ok(tags.some((tag) => tag.attrs?.rel === "stylesheet" && tag.attrs.href === "./theme-fonts.css") === Boolean(fontCss), `${name} ${mode}: the theme-fonts.css link`);
    }
    tally("web", lists.web);

    // apple-host: renderApple's checks, UIAppFonts in both Info.plist files, then its copy step into a bundle.
    let rendered;
    try { rendered = renderApple(APPLE_SETTINGS, { fonts: lists.apple }); } catch (error) { t.fail(`${name}: apple-host refuses the Apple records: ${error.message}`); }
    if (rendered) {
      for (const plist of ["Theme/Info.plist", "ThemeTV/Info.plist"]) t.ok(JSON.stringify(appleFonts(rendered.files[plist])) === JSON.stringify(lists.apple.map((e) => `clod-theme-assets/${e.destination}`)), `${name} ${plist}: UIAppFonts`);
      if (lists.apple.length) {
        writeApple(`${app}/apple`, rendered.files);
        const bundle = `${app}/build/Theme.app`;
        const copy = spawnSync("python3.12", ["-B", `${app}/apple/sync-theme-fonts.py`, "--root", app, "--output", bundle], { encoding: "utf8" });
        t.ok(copy.status === 0, `${name}: apple-host's copy step refuses the Apple records: ${copy.stderr}`);
        for (const e of lists.apple) for (const f of [e, e.licence]) t.ok(existsSync(`${bundle}/clod-theme-assets/${f.destination}`) && hashOf(`${bundle}/clod-theme-assets/${f.destination}`) === f.digest, `${name}: ${f.destination} not in the bundle`);
      } else t.ok(!("theme-fonts.json" in rendered.files), `${name}: apple-host writes font records for a look without fonts`);
    }
    tally("apple", lists.apple);

    // android-host: renderFontAssets with applicationRoot "." (the Gradle project at the application root) and ".." (in android/).
    for (const [applicationRoot, moduleDir] of [[".", `${app}/app`], ["..", `${app}/android/app`]]) {
      let gradle = "";
      try { gradle = renderFontAssets(lists.android, applicationRoot); } catch (error) { t.fail(`${name}: android-host refuses the Android records with applicationRoot ${applicationRoot}: ${error.message}`); }
      const triples = [...gradle.matchAll(/Triple\("([^"]+)", "([^"]+)", "([0-9a-f]{64})"\)/g)];
      const expected = [...new Set(lists.android.flatMap((e) => [e.destination, e.licence.destination]))];
      t.ok(triples.length === expected.length && triples.every(([, , destination]) => expected.includes(destination)), `${name}: android-host's records with applicationRoot ${applicationRoot}`);
      t.ok(Boolean(gradle) === lists.android.length > 0 && (!lists.android.length || gradle.includes("generated/clod-theme-assets")), `${name}: the Android assets folder`);
      if (gradle) gradleCase(`${name} with applicationRoot ${applicationRoot}`, gradle, moduleDir, "PASS");
    }
    tally("android", lists.android);
    t.detail(`${name}: web ${lists.web.length}, Apple ${lists.apple.length}, Android ${lists.android.length} font records`);
  }

  // Changed digests are refused; apple-host and android-host refuse the web records.
  const ivory = R.resolve(examples.ivory);
  const tampered = (platform) => fontFiles(ivory, platform).map((e, i) => (i === 0 ? { ...e, digest: "0".repeat(64) } : e));
  let webRefusal = "";
  try { fontAssets(`${temp}/apps/ivory`, tampered("web")); } catch (error) { webRefusal = error.message; }
  t.ok(webRefusal === "Font source digest differs", "web-host accepts a changed digest");
  writeApple(`${temp}/apps/ivory/apple`, renderApple(APPLE_SETTINGS, { fonts: tampered("apple") }).files);
  const appleCopy = spawnSync("python3.12", ["-B", `${temp}/apps/ivory/apple/sync-theme-fonts.py`, "--root", `${temp}/apps/ivory`, "--output", `${temp}/apps/ivory/build/Tampered.app`], { encoding: "utf8" });
  t.ok(appleCopy.status !== 0 && /Font source digest differs/.test(appleCopy.stderr), "apple-host's copy step accepts a changed digest");
  for (const [host, run] of [["apple-host", () => renderApple(APPLE_SETTINGS, { fonts: fontFiles(ivory, "web") })], ["android-host", () => renderFontAssets(fontFiles(ivory, "web"), "..")]]) {
    let refused = false;
    try { run(); } catch { refused = true; }
    t.ok(refused, `${host} accepts the web records`);
  }
  gradleCase("ivory with applicationRoot .. and a changed digest", renderFontAssets(tampered("android"), ".."), `${temp}/apps/ivory/android/app`, "Font source digest differs");

  // The Gradle check, as android-host writes it, each case in a function with projectDir set, in one Kotlin script.
  let gradle = { ran: false, passed: 0, refused: 0, cases: gradleCases.length };
  if (spawnSync("kotlinc", ["-version"], { encoding: "utf8" }).error?.code === "ENOENT") {
    t.skip("the Gradle check that android-host writes was not compiled or run: kotlinc is missing");
  } else {
    const script = `${temp}/font-check.kts`;
    writeFileSync(script, ["import java.nio.file.Files", "import java.nio.file.LinkOption", "import java.security.MessageDigest", "",
      ...gradleCases.map((c, i) => `fun case${i}() {\n${c.body}}\n`),
      `val cases = listOf(${gradleCases.map((c, i) => `${JSON.stringify(c.name)} to { case${i}() }`).join(", ")})`,
      'for ((name, run) in cases) { try { run(); println("PASS $name") } catch (e: Throwable) { println("FAIL $name: ${e.message}") } }', ""].join("\n"));
    const run = spawnSync("python3.12", ["-B", "-m", "clod", "lock", "gradle", "--purpose", "theme 2.0 checks: android-host's font check", "--", "kotlinc", "-script", script],
      { cwd: ROOT, env: { ...process.env, PYTHONPATH: `${ROOT}/clod` }, encoding: "utf8", timeout: 600000 });
    const lines = (run.stdout ?? "").split("\n").filter((line) => /^(PASS|FAIL) /.test(line));
    t.ok(run.status === 0 && lines.length === gradleCases.length, `kotlinc under clod's gradle lock: ${run.stderr || run.error?.message}`);
    gradle = { ran: true, passed: 0, refused: 0, cases: gradleCases.length };
    for (const c of gradleCases) {
      const line = lines.find((l) => l === `PASS ${c.name}` || l.startsWith(`FAIL ${c.name}: `)) ?? `no result for ${c.name}`;
      const expected = c.expect === "PASS" ? `PASS ${c.name}` : `FAIL ${c.name}: ${c.expect}`;
      if (t.ok(line === expected, `the Gradle check: ${line}`)) gradle[c.expect === "PASS" ? "passed" : "refused"]++;
      t.detail(line);
    }
  }
  t.facts = { counts, gradle };
  const [files, licences] = counts.web;
  const same = Object.values(counts).every(([f, l]) => f === files && l === licences);
  t.summary = `${same ? `each host takes ${files} font files and ${licences} licences` : `web ${counts.web}, apple ${counts.apple}, android ${counts.android}`}; web-host and apple-host's copy step refuse a changed digest, and apple-host and android-host the web records; `
    + (gradle.ran ? `the Gradle check passes ${gradle.passed} cases and refuses ${gradle.refused} changed digest` : "the Gradle check skipped: kotlinc is missing");
}
