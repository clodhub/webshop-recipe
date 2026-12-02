// The animated background: its colours for every example, from the extras or from the defaults of README 1.13; and
// examples/ourpoker-background.json, its scenes and settings against animated-background.json's schemas, its settings against
// recipe-selection.json and today's numbers in both OurPoker providers; animated-background.json names no OurPoker screen or look.
import { DRAFTS, backgroundDocument, bare, componentValidator, examples, read } from "./lib.mjs";
import * as R from "./reference.mjs";
import { backgroundColours } from "./consumers.mjs";
import { contrastThemes, pokerThemes } from "./sources.mjs";

export async function check(t) {
  for (const [name, file] of Object.entries(examples)) {
    for (const [variant, input] of [["as written", file], ["with core colours only", bare(file)]]) {
      const tokens = R.resolve(input), c = tokens.colour, base = R.parse(c.surface.base), dark = tokens.scheme === "dark";
      const over = (hex) => R.hexOf(R.over(hex, base));
      const extra = (key, fallback) => over(R.extraColour(tokens, key) ?? fallback);
      const expected = {
        fill: c.surface.base, glyph: extra("backgroundGlyph", c.action.primary),
        glow: extra("backgroundGlow", R.hexOf(R.adjustLightness(c.action.primary, dark ? 0.1 : -0.1))), speck: extra("backgroundSpeck", c.text.primary),
        vignette: dark ? "#000000" : over(c.text.primary), vignetteAlpha: dark ? 0.75 : 0.15,
      };
      const drawn = backgroundColours(tokens);
      t.ok(JSON.stringify(drawn) === JSON.stringify(expected), `${name} ${variant}: the background's colours ${JSON.stringify(drawn)}`);
      t.detail(`${name} ${variant}: ${JSON.stringify(drawn)}`);
    }
  }

  const usage = read(`${DRAFTS}/examples/ourpoker-background.json`);
  const sceneValid = componentValidator(backgroundDocument, "Scene");
  const settingsValid = componentValidator(backgroundDocument, "BackgroundSettings");
  const scenes = Object.values(usage.scenes).flatMap((room) => Object.values(room));
  t.ok(scenes.length === 6 && scenes.every((scene) => sceneValid(scene)), `scenes against Scene: ${JSON.stringify(sceneValid.errors)}`);
  t.ok(Object.values(usage.settings).every((settings) => settingsValid(settings)), "settings against BackgroundSettings");
  const findKey = (node, key) => (node && typeof node === "object" ? (Object.hasOwn(node, key) ? node[key] : Object.values(node).map((v) => findKey(v, key)).find((v) => v !== undefined)) : undefined);
  const selection = read(`${DRAFTS}/examples/recipe-selection.json`);
  for (const setting of ["style", "density", "speed"]) {
    const map = findKey(selection, `background.${setting}`)?.map;
    t.ok(map && Object.entries(usage.settings).every(([lookName, settings]) => map[lookName] === settings[setting]), `${setting} differs from recipe-selection.json`);
  }
  for (const [provider, source] of [["theme", pokerThemes], ["theme-high-contrast", contrastThemes]]) {
    for (const lookName of ["night", "lounge"]) {
      const today = source.themes.find((x) => x.name === lookName).background;
      const settings = usage.settings[lookName];
      t.ok(today.glowFromTop === (settings.style === "settling") && today.speckUp === (settings.style === "rising") && today.specks === Math.min(120, Math.round(0.8 * settings.density))
        && Math.abs(today.suitAlpha - (0.2 + 0.003 * settings.density)) < 1e-9 && today.speed === settings.speed / 100, `${provider} ${lookName}: the settings do not draw today's numbers`);
      t.ok(scenes.every((scene) => scene.glyphs === today.glyphs), `${provider} ${lookName}: glyphs`);
    }
  }
  const named = JSON.stringify(backgroundDocument).match(/OurPoker|lobby|\bhome\b|\bend screen|\btable\b|\bnight\b|\blounge\b/gi);
  t.ok(!named, `animated-background.json names OurPoker's screens or looks: ${named}`);
  t.facts = { scenes: scenes.length };
  t.summary = `the background's colours follow 1.13 for every example, as written and with core colours only; ourpoker-background.json's ${scenes.length} scenes and its settings are valid, equal to recipe-selection.json's and draw today's numbers; animated-background.json names no OurPoker screen or look`;
}
