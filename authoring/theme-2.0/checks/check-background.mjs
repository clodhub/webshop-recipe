// The animated background: its colours for every example, from the extras or from the defaults of README 1.13; and
// examples/ourpoker-background.json, its scenes and settings against animated-background.json's schemas, its settings the defaults
// that OurPoker's recipe in recipe-selection.json leaves, drawing today's night in both OurPoker providers; animated-background.json
// names no OurPoker screen or look.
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
  const settings = usage.settings, defaults = backgroundDocument.components.schemas.BackgroundSettings.properties;
  t.ok(settingsValid(settings), "settings against BackgroundSettings");
  t.ok(["style", "density", "speed"].every((name) => settings[name] === defaults[name].default), "the settings are not BackgroundSettings' defaults");
  const ourPoker = read(`${DRAFTS}/examples/recipe-selection.json`).ourPoker;
  const slot = ourPoker.components.find((c) => c.class.name.endsWith("/animated-background-class"));
  const sets = ourPoker.questions.flatMap((q) => q.effects.flatMap((effect) => Object.keys(effect.sets)));
  t.ok(slot && !Object.keys(slot.configuration).length && !sets.some((name) => name.startsWith(`${slot.id}.`)), "recipe-selection.json's OurPoker recipe sets a background setting");
  // Today's night look in both providers, which keep it (README 1.1).
  for (const [provider, source] of [["theme", pokerThemes], ["theme-high-contrast", contrastThemes]]) {
    const today = source.themes.find((x) => x.name === "night").background;
    t.ok(today.glowFromTop === (settings.style === "settling") && today.speckUp === (settings.style === "rising") && today.specks === Math.min(120, Math.round(0.8 * settings.density))
      && Math.abs(today.suitAlpha - (0.2 + 0.003 * settings.density)) < 1e-9 && today.speed === settings.speed / 100, `${provider} night: the settings do not draw today's numbers`);
    t.ok(scenes.every((scene) => scene.glyphs === today.glyphs), `${provider} night: glyphs`);
  }
  const named = JSON.stringify(backgroundDocument).match(/OurPoker|lobby|\bhome\b|\bend screen|\btable\b|\bnight\b|\blounge\b/gi);
  t.ok(!named, `animated-background.json names OurPoker's screens or looks: ${named}`);
  t.facts = { scenes: scenes.length };
  t.summary = `the background's colours follow 1.13 for every example, as written and with core colours only; ourpoker-background.json's ${scenes.length} scenes are valid, and its settings are the defaults OurPoker's recipe leaves, drawing today's night; animated-background.json names no OurPoker screen or look`;
}
