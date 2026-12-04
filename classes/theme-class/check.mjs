import { readFileSync } from "node:fs";
import { assert, load } from "./runtime.mjs";
import * as reference from "./reference.mjs";

const fixtures = JSON.parse(readFileSync(new URL("./fixtures/shared.json", import.meta.url), "utf8"));
const candidate = await load("server/index.ts");
let checks = 0;
const outcome = call => {
  try { return { result: call() }; }
  catch (error) { return { error: { name: error.name, code: error.code, data: error.data } }; }
};
const rules = problems => [...new Set(problems.map(problem => {
  assert.match(problem, /^Rule [1-8]: /);
  return Number(problem[5]);
}))].sort();
for (const item of fixtures.resolutions) {
  const file = structuredClone(item.file), original = structuredClone(file);
  assert.deepEqual(outcome(() => candidate.resolveTokens(file, item.settings)), item.expected, item.name);
  assert.deepEqual(file, original, item.name);
  checks += 2;
  if (item.expected.result) {
    const tokens = item.expected.result;
    assert.deepEqual(candidate.validateTokenFile(file), [], item.name);
    const palette = reference.shellPalette(tokens);
    assert.deepEqual(candidate.shellPalette(tokens), { dark: palette.dark, ...palette.numbers }, item.name);
    assert.deepEqual(candidate.colourTable(tokens), reference.colourTable(tokens), item.name);
    assert.deepEqual(candidate.shellAppearance(tokens), reference.shellAppearance(tokens), item.name);
    assert.deepEqual(candidate.readablePairs(tokens), reference.pairsFor(tokens), item.name);
    for (const [name, colour] of Object.entries(tokens.colour.extra)) assert.equal(candidate.extraColour(tokens, name), colour);
    assert.equal(candidate.extraColour(tokens, "absentExtra"), null);
    const assigned = {};
    candidate.applyTokens(tokens, { style: { setProperty(key, value) { assigned[key] = value; } } });
    assert.deepEqual(assigned, { ...candidate.cssVariables(tokens), "color-scheme": tokens.scheme });
    assert.ok(Object.keys(assigned).length > 40);
    checks += 8;
  }
}
for (const item of fixtures.invalid) {
  const problems = candidate.validateTokenFile(structuredClone(item.file));
  assert.deepEqual(rules(problems), item.rules, item.name);
  const result = outcome(() => candidate.resolveTokens(structuredClone(item.file)));
  assert.equal(result.error?.name, "InvalidTokenFile", item.name);
  assert.equal(result.error?.code, 1, item.name);
  assert.deepEqual(result.error?.data, problems, item.name);
  checks += 4;
}
for (const item of fixtures.colours) {
  assert.equal(candidate.colourOver(item.first, item.second), item.over);
  assert.equal(candidate.colourMix(item.second, item.third, item.amount), item.mix);
  assert.equal(candidate.adjustLightness(item.second, item.delta), item.adjust);
  assert.equal(candidate.withLightness(item.second, item.lightness), item.with);
  assert.equal(candidate.contrastRatio(item.first, item.second), item.contrast);
  assert.deepEqual(reference.parse(candidate.moreReadable(item.first, item.third, item.second)), reference.parse(item.moreReadable));
  checks += 6;
}
for (const item of fixtures.settings) {
  assert.deepEqual(outcome(() => candidate.parseColourSetting(item.value)), item.expected);
  checks++;
}
for (let alpha = 0; alpha <= 1000; alpha++) {
  assert.equal(candidate.alphaByte(alpha / 1000), Math.floor(alpha / 1000 * 255 + 0.5));
  checks++;
}
const file = candidate.tokenFile(), original = structuredClone(file);
assert.deepEqual(candidate.validateTokenFile(file), []);
assert.deepEqual(reference.ruleProblems(file), []);
const expected = reference.resolveChecked(file, candidate.installedSettings());
assert.deepEqual(candidate.tokens(), expected);
file.colour.surface.base.$value.hex = "#ffffff";
assert.deepEqual(candidate.tokenFile(), original);
const resolved = candidate.tokens();
resolved.colour.extra.classCheckMutation = "#ffffff";
assert.deepEqual(candidate.tokens(), expected);
checks += 6;
console.log(`${checks} independent theme assertions passed`);
