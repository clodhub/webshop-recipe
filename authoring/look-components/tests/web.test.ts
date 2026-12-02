// The look's package checks: its token file is valid and the installed look resolves from it, every readable pair passes,
// the font records name the packaged files, licences and notices with their digests on every platform, the primary colour
// setting is taken or refused as theme-class 2.0.0 says, and the web views cover every token. The class's own suites check
// the runtime against its reference. Run: node --test tests/web.test.ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as look from "../implementation/server/index.ts";
import { fontStylesheet, previewStyle, tailwindConfig, themeStylesheet } from "../examples/consumer.ts";
import { scenes } from "../examples/images.ts";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root));
const sha256 = (path: string) => createHash("sha256").update(read(path)).digest("hex");
const file = JSON.parse(read("implementation/theme.tokens.json").toString("utf8")) as look.TokenFile;
const tokens = look.tokens();
const dark = tokens.scheme === "dark";

test("the token file is valid, and the installed look is the file resolved with no setting", () => {
  assert.deepEqual(look.validateTokenFile(file), []);
  assert.deepEqual(look.tokenFile(), file);
  assert.deepEqual(tokens, look.resolveTokens(file, {}));
  assert.deepEqual(look.installedSettings(), { primaryColour: null });
  assert.equal(tokens.name, file.$extensions["com.clodhub.theme"].name);
});

test("every readable pair passes, at 4.5:1", () => {
  const pairs = look.readablePairs(tokens);
  assert.equal(pairs.length, 29);
  for (const pair of pairs) assert.ok(pair.passes && pair.ratio >= 4.5, `${pair.foreground} on ${pair.background}: ${pair.ratio}`);
});

test("the settings template names only primaryColour, and an unrendered one changes nothing", () => {
  const template = read("implementation/web/settings.ts").toString("utf8");
  assert.deepEqual([...template.matchAll(/\{\{([A-Za-z][A-Za-z0-9_.-]*)\}\}/g)].map((match) => match[1]), ["primaryColour"]);
  for (const native of ["implementation/apple/Sources/ThemeInstalled.swift", "implementation/android/src/main/java/com/clodhub/theme/ThemeInstalled.kt"]) {
    assert.deepEqual([...read(native).toString("utf8").matchAll(/\{\{([A-Za-z][A-Za-z0-9_.-]*)\}\}/g)].map((match) => match[1]), ["primaryColour"], native);
  }
  for (const unchanged of ["none", "", "{{primaryColour}}"]) assert.deepEqual(look.resolveTokens(file, { primaryColour: unchanged }), tokens);
});

test("the primary colour setting: a readable colour replaces the primary and derives its hover and pressed colours; others are refused", () => {
  const accepted = look.resolveTokens(file, { primaryColour: dark ? "hex D4A843" : "hex 1D4ED8" });
  assert.equal(accepted.colour.action.primary, dark ? "#d4a843" : "#1d4ed8");
  assert.ok(accepted.derived.includes("colour.action.primaryHover") && accepted.derived.includes("colour.action.primaryPressed"));
  assert.ok(look.readablePairs(accepted).every((pair) => pair.passes));
  const refused = (value: string, name: string, code: number) =>
    assert.throws(() => look.resolveTokens(file, { primaryColour: value }), (error: unknown) =>
      error instanceof look.ThemeError && error.name === name && error.code === code, value);
  for (const value of ["hex C9A84", "None", " none", "{{ primaryColour }}"]) refused(value, "InvalidColour", 2);
  refused(dark ? "hex 1D2B53" : "hex F5E6C8", "UnreadableTheme", 3);
});

test("the font records name the packaged files, licences and notices, with their digests, for every platform", () => {
  // A look with no packaged fonts (none of its records) draws each stack's generic family.
  for (const role of ["heading", "body"] as const) assert.ok(["serif", "sans-serif", "monospace", "cursive", "system-ui"].includes(tokens.font[role].at(-1) ?? ""), role);
  for (const record of tokens.fonts) {
    for (const font of record.files) {
      assert.equal(sha256(font.packaged), font.sha256, font.packaged);
      assert.equal(font.packaged, `implementation/${font.installed}`);
    }
    assert.equal(sha256(record.licence.packaged), record.licence.sha256);
    assert.equal(sha256(record.licence.notice), record.licence.sha256, record.licence.notice);
    assert.ok(read(record.licence.packaged).toString("utf8").includes(record.licence.copyright));
  }
  const installed = new Map(tokens.fonts.flatMap((record) => [...record.files.map((font) => [font.installed, font.sha256]), [record.licence.installed, record.licence.sha256]]));
  for (const platform of ["web", "apple", "android"] as const) {
    const assets = look.fontFiles(tokens, platform);
    assert.equal(assets.length > 0, tokens.fonts.length > 0, platform);
    for (const asset of assets) {
      for (const entry of [asset, asset.licence]) {
        const path = entry.source.replace(/^components\/[a-z][a-z0-9-]*\//, "");
        assert.equal(installed.get(path), entry.digest, entry.source);
        assert.equal(entry.destination, platform === "web" ? `theme-${path}` : path);
      }
    }
  }
});

test("the web views: every token as a variable, the compact and reduced-motion blocks, the Tailwind preset and the font faces", () => {
  const css = themeStylesheet();
  for (const [name, value] of Object.entries(look.cssVariables(tokens))) assert.ok(css.includes(`${name}: ${value};`), name);
  assert.match(css, /@media \(width < 600px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  const preset = tailwindConfig.presets[0].theme.extend;
  for (const step of ["display", "title", "heading", "subheading", "label", "body-large", "body", "body-small", "caption"]) assert.ok(step in (preset.fontSize as object), step);
  for (const name of Object.values(preset.colors as Record<string, string>)) {
    const variable = /var\((--[a-z0-9-]+)\)/.exec(name)?.[1] ?? "";
    assert.ok(variable in look.cssVariables(tokens), variable);
  }
  const faces = fontStylesheet("/");
  for (const asset of look.fontFiles(tokens, "web")) assert.ok(faces.includes(`url("/${asset.destination}")`), asset.destination);
  assert.equal(previewStyle(null)["--colour-action-primary"], tokens.colour.action.primary);
});

test("the example images are this look's", () => {
  assert.deepEqual(scenes.map((scene) => scene.name), [`${tokens.name}-storefront`, `${tokens.name}-palette`]);
  for (const scene of scenes) assert.ok(scene.html().includes(look.renderCss(tokens)), scene.name);
});
