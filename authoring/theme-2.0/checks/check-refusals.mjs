// The primary colour fixtures of fixtures/refusals.json against the reference: each setting's colour or InvalidColour, and each
// resolution's resolved colours or error, its name, code and data (for InvalidTokenFile, the rules its sentences name);
// UnreadableTheme's pairs against theme.json's ReadablePair; with each accepted setting, the palette's 7 pairs reach 4.5 and every
// derived colour but text.secondary is opaque.
import { CHECKS, applyPatch, componentValidator, look, read, themeDocument, validateShape } from "./lib.mjs";
import * as R from "./reference.mjs";

const outcome = (run) => {
  try {
    return { result: run() };
  } catch (error) {
    if (!(error instanceof R.ThemeError)) throw error;
    return { error: { name: error.name, code: error.code, data: error.data } };
  }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function check(t) {
  const fixtures = read(`${CHECKS}/fixtures/refusals.json`);
  const pairValid = componentValidator(themeDocument, "ReadablePair");
  for (const item of fixtures.settings) {
    const { result, error } = outcome(() => R.parseColourSetting(item.value));
    t.ok(error ? same(error, item.error) : !item.error && result === item.colour, `the setting ${JSON.stringify(item.value)}: ${JSON.stringify(error ?? result)}`);
  }
  let accepted = 0, refused = 0;
  const refusedPairs = {};
  for (const item of fixtures.resolutions) {
    const file = item.patch ? applyPatch(look(item.look), item.patch) : look(item.look);
    const { result, error } = outcome(() => R.resolveTokens(file, { primaryColour: item.primaryColour }, validateShape));
    const label = `${item.look}${item.patch ? " changed" : ""} with ${item.primaryColour ?? "no setting"}`;
    if (error?.name === "InvalidTokenFile") {
      refused++;
      const rules = [...new Set(error.data.map((sentence) => Number(/^Rule (\d+): /.exec(sentence)?.[1])))].sort();
      t.ok(item.error?.name === error.name && item.error.code === error.code && JSON.stringify(rules) === JSON.stringify(item.error.rules)
        && (!item.error.data || same(error.data, item.error.data)), `${label}: InvalidTokenFile ${JSON.stringify(error.data)}`);
      t.ok(same(error.data, R.validateTokenFile(file, validateShape)) && error.data.every((s) => /^Rule \d+: /.test(s)), `${label}: InvalidTokenFile's data is not validateTokenFile's sentences`);
      t.detail(`${label}: InvalidTokenFile, rule ${rules.join(" and ")}`);
      continue;
    }
    if (error) {
      refused++;
      t.ok(same(error, item.error), `${label}: ${error.name} ${JSON.stringify(error.data)}`);
      if (error.name === "UnreadableTheme") {
        t.ok(error.data.every((p) => pairValid(p)), `${label}: pairs against ReadablePair`);
        refusedPairs[label] = error.data.length;
      }
      t.detail(`${label}: ${error.name}${Array.isArray(error.data) ? `, ${error.data.length} items` : ` ${JSON.stringify(error.data)}`}`);
      continue;
    }
    accepted++;
    t.ok(!item.error && same(result.colour, item.colour) && same(result.derived, item.derived), `${label}: accepted, unlike the fixture, or with other colours`);
    const palette = R.shellPalette(result);
    t.ok(R.PALETTE_PAIRS.every(([on, ground]) => R.contrast(palette.colours[on], palette.colours[ground]) >= 4.5), `${label}: a palette pair falls short`);
    for (const path of result.derived) if (path !== "colour.text.secondary") t.ok(/^#[0-9a-f]{6}$/.test(R.get(result.colour, path.slice(7))), `${label}: derived ${path} is not opaque`);
    t.detail(`${label}: accepted, onPrimary ${result.colour.action.onPrimary}, hover ${result.colour.action.primaryHover}, pressed ${result.colour.action.primaryPressed}`);
  }

  // The numbers README 1.5 and section 5 quote: the shop accent refused, the test looks' derived colours, the onPrimary choice.
  const fills = ["action.primary", "action.primaryHover", "action.primaryPressed"];
  const ratiosOn = (text, tokens) => fills.map((g) => Math.floor(R.contrast(text, R.get(tokens.colour, g)) * 100) / 100);
  const sage = outcome(() => R.resolveTokens(look("sage"), { primaryColour: "hex 2F7F86" }, validateShape)).error;
  const blackProblems = R.ruleProblems(look("black")).map((p) => p.text);
  const stated = R.resolve(look("black-stated"), { primaryColour: "hex 767676" });
  const grey = R.resolve(look("grey"), { primaryColour: "hex 000000" });
  const greyRefusal = outcome(() => R.resolveTokens(look("grey"), { primaryColour: "hex 000000" }, validateShape)).error;
  const ratioOf = (text) => Number(/: (\d+\.?\d*) below/.exec(text)?.[1]);
  const shopLooks = ["ivory", "noir", "sage"];
  const refusalsByLook = (looks) => [...new Set(Object.entries(refusedPairs).filter(([label]) => looks.includes(label.split(" ")[0]) && /hex (1D2B53|F5E6C8)$/.test(label)).map(([, n]) => n))];
  t.facts = {
    settings: fixtures.settings.length, resolutions: fixtures.resolutions.length, accepted, refused,
    shopRefusedPairs: refusalsByLook(shopLooks), otherRefusedPairs: refusalsByLook(["contrast-night", "daylight", "night"]),
    sageRatio: sage?.data.find((p) => p.foreground === "colour.action.primary" && p.background === "colour.surface.base")?.ratio,
    blackHover: ratioOf(blackProblems.find((p) => p.includes("primaryHover"))), blackPressed: ratioOf(blackProblems.find((p) => p.includes("primaryPressed"))),
    statedWhite: ratiosOn("#ffffff", stated), statedBlack: ratiosOn("#000000", stated), statedOnPrimary: stated.colour.action.onPrimary,
    greyOnPrimary: Math.min(...ratiosOn(grey.colour.action.onPrimary, grey)),
    greyHover: greyRefusal?.data.find((p) => p.foreground === "colour.action.primaryHover")?.ratio,
    greyPressed: greyRefusal?.data.find((p) => p.foreground === "colour.action.primaryPressed")?.ratio,
  };
  t.ok(blackProblems.length === 2 && blackProblems.every((p) => p.includes("(derived)")), "the black test look's problems are not its derived hover and pressed");
  t.summary = `${fixtures.settings.length} settings and ${fixtures.resolutions.length} resolutions give the fixtures' outcomes, ${accepted} accepted and ${refused} refused; the schemes' refused colours fail ${t.facts.shopRefusedPairs.join(" or ")} pairs on the shop looks and ${t.facts.otherRefusedPairs.join(" or ")} on the others`;
}
