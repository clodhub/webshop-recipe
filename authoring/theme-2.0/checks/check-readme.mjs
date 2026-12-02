// The README's statements, read from its text and compared with the drafts and with what the other checks found: the providers and
// the default of 1.1 against ClodHub's classes/prepare_theme_candidates.py, the tables of 1.3, 1.4, 1.6, 1.8, 1.9, 1.11 and section 3, the
// values, rules and ratios quoted, and section 5's results; then no long dashes or abbreviations in any draft.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { CHECKS, DRAFTS, ROOT, applyPatch, bare, examples, look, read, themeDocument, validateShape } from "./lib.mjs";
import * as R from "./reference.mjs";
import * as W from "./web.mjs";
import { cardColours, tableColours } from "./consumers.mjs";

const floor2 = (x) => (Math.floor(x * 100) / 100).toFixed(2);

export async function check(t, { facts }) {
  const readme = readFileSync(`${DRAFTS}/README.md`, "utf8");
  const section = (from, to) => readme.slice(readme.indexOf(from), to ? readme.indexOf(to) : undefined);
  const claim = (pattern, text = readme) => { const m = pattern.exec(text); t.ok(m, `the README no longer states ${pattern}`); return m ?? []; };
  let statements = 0, notChecked = 0;
  const check = (condition, message) => { statements++; return t.ok(condition, `README: ${message}`); };

  // 1.1: the providers and the setting's default, as ClodHub's candidate preparation fixes them.
  const candidates = readFileSync(`${ROOT}/classes/prepare_theme_candidates.py`, "utf8");
  const fixed = Object.fromEntries([...(/^LOOKS = \{([^}]+)\}/m.exec(candidates)?.[1] ?? "").matchAll(/"([\w-]+)": "([\w-]+)"/g)].map((m) => [m[1], m[2]]));
  const [providersLine] = claim(/^- The providers, as `classes\/prepare_theme_candidates\.py` names them: .+$/m);
  const stated = Object.fromEntries([...(providersLine ?? "").matchAll(/`(theme[\w-]*)`(?: \(([\w-]+)\))?/g)].map((m) => [m[1], m[2] ?? m[1].replace(/^theme-/, "")]));
  check(Object.keys(stated).length === 6 && JSON.stringify(stated) === JSON.stringify(fixed) && Object.values(stated).every((name) => examples[name]), "1.1: the providers");
  const collect = /collect=\[\{"id": "primaryColour"[^}]*\}\]/.exec(candidates)?.[0] ?? "";
  const [, stateDefault] = claim(/Each provider declares its default, `(\w+)`, in its manifest/);
  check(collect.includes('"required": False') && collect.includes(`"default": "${stateDefault}"`), "1.1: primaryColour's default");
  // 1.13 and section 3: OurPoker's background defaults, its look and cardBack questions, as recipe-selection.json has them.
  const ourPoker = read(`${DRAFTS}/examples/recipe-selection.json`).ourPoker;
  const backgroundDefaults = read(`${DRAFTS}/animated-background.json`).components.schemas.BackgroundSettings.properties;
  const [, defaultStyle, defaultDensity, defaultSpeed] = claim(/OurPoker's sets none, so every look runs with the defaults, `(\w+)`, (\d+) and (\d+)/);
  const runsWith = read(`${DRAFTS}/examples/ourpoker-background.json`).settings;
  check([defaultStyle, Number(defaultDensity), Number(defaultSpeed)].join() === ["style", "density", "speed"].map((k) => backgroundDefaults[k].default).join()
    && [defaultStyle, Number(defaultDensity), Number(defaultSpeed)].join() === [runsWith.style, runsWith.density, runsWith.speed].join(), "1.13: OurPoker's background defaults");
  const [, cardBackOptions, cardBackSets] = claim(/a separate `cardBack` question, (\w+ or \w+), setting (`[\w.-]+` and `[\w.-]+`)/);
  const lookQuestion = ourPoker.questions.find((q) => q.id === "look"), cardBack = ourPoker.questions.find((q) => q.id === "cardBack");
  check(JSON.stringify(lookQuestion?.options) === JSON.stringify(Object.values(stated)) && !lookQuestion.effects.length
    && cardBack?.options.join(" or ") === cardBackOptions && Object.keys(cardBack.effects[0].sets).map((k) => `\`${k}\``).join(" and ") === cardBackSets, "section 3: OurPoker's look and cardBack questions");
  // 1.3: the extras kept, the names the consumers read and the OurPoker looks carry.
  const kept = [...section("### 1.3", "### 1.4").matchAll(/^\| (`\w+`(?:, `\w+`)*) \| [\w-]+ \| [^|]+ \|$/gm)].flatMap((m) => [...m[1].matchAll(/`(\w+)`/g)].map((x) => x[1])).sort();
  const consumerNames = [...new Set([...readFileSync(`${CHECKS}/consumers.mjs`, "utf8").matchAll(/(?:extraColour\(tokens, |pick\()"(\w+)"/g)].map((m) => m[1]))].sort();
  check(kept.length === 8 && kept.join() === consumerNames.join() && ["night", "contrast-night"].every((name) => Object.keys(examples[name].colour.extra).filter((k) => !k.startsWith("$")).sort().join() === kept.join()), "1.3: the extras kept");
  // 1.4: the derived roles of each example, and secondary and info where derived.
  const ROLE_NAMES = { raised: "surface.raised", hover: "action.primaryHover", pressed: "action.primaryPressed" };
  const listed = (cell) => (cell === "none" ? {} : Object.fromEntries([...cell.matchAll(/(raised|hover|pressed) `(#[0-9a-f]{6})`/g)].map((m) => [ROLE_NAMES[m[1]], m[2]])));
  const derivedOf = (tokens) => Object.fromEntries(tokens.derived.map((p) => p.slice(7)).filter((p) => Object.values(ROLE_NAMES).includes(p)).map((p) => [p, R.get(tokens.colour, p)]));
  const derivedRows = [...section("### 1.4", "### 1.5").matchAll(/^\| ([a-z-]+) \| (.+?) \| (.+?) \|$/gm)].filter((m) => examples[m[1]]);
  check(derivedRows.length === Object.keys(examples).length, "1.4's table does not list every example");
  for (const [, name, written, core] of derivedRows) {
    const asWritten = listed(written);
    check(JSON.stringify(derivedOf(R.resolve(examples[name]))) === JSON.stringify(asWritten), `1.4: ${name} as written`);
    check(JSON.stringify(derivedOf(R.resolve(bare(examples[name])))) === JSON.stringify(core === "the same" ? asWritten : listed(core)), `1.4: ${name} with core colours only`);
    for (const tokens of [R.resolve(examples[name]), R.resolve(bare(examples[name]))]) {
      if (tokens.derived.includes("colour.text.secondary")) check(tokens.colour.text.secondary === tokens.colour.text.primary, `1.4: ${name}'s secondary`);
      if (tokens.derived.includes("colour.status.info")) check(tokens.colour.status.info === tokens.colour.action.primary, `1.4: ${name}'s info`);
    }
  }
  // 1.4: the grey of the lightness terms.
  const [, greyFrom, greyDelta, greyTo] = claim(/Greys take the same path as every other colour: `(#[0-9a-f]{6})` lowered by (0\.\d) gives `(#[0-9a-f]{6})`/);
  const hsl = read(`${CHECKS}/fixtures/hsl.json`);
  check(R.hexOf(R.adjustLightness(greyFrom, -Number(greyDelta))) === greyTo && hsl.greys.find((g) => g.colour === greyFrom)?.[`-${greyDelta}`] === greyTo, "1.4: the grey lowered");
  // 1.5: the values that are none, and none written otherwise.
  const settingsFixture = read(`${CHECKS}/fixtures/refusals.json`).settings;
  const outcomeOf = (value) => settingsFixture.find((x) => x.value === value);
  const [noneLine, noneValues, refusedLine] = claim(/^- Exactly (`none`, the empty value or `\{\{primaryColour\}\}`).+?, so (.+?) are refused/m);
  const nones = [...(noneValues ?? "").matchAll(/`([^`]*)`/g)].map((m) => m[1]).concat(noneValues?.includes("the empty value") ? [""] : []);
  const refusedNones = [...(refusedLine ?? "").matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  check(noneLine && nones.length === 3 && nones.every((v) => outcomeOf(v)?.colour === null), "1.5: the values that are none");
  check(refusedNones.length === 3 && refusedNones.every((v) => outcomeOf(v)?.error?.name === "InvalidColour"), "1.5: none written otherwise");
  // 1.6: the luminance table.
  const [, threshold] = claim(/`v ≤ (0\.\d+)`/);
  const [, tablePath, digits] = claim(/The 256 values are in `([^`]+)`, computed once and written with (\d+) significant digits/);
  const table = existsSync(`${DRAFTS}/${tablePath}`) ? read(`${DRAFTS}/${tablePath}`) : {};
  check(Number(threshold) === table.threshold && table.values?.length === 256 && facts.colours.linear === 256 && digits === "17", "1.6: the luminance table");
  // 1.7: durations as whole milliseconds, against the web fixture's cases.
  const [durationCell] = claim(/^\| Duration \| .+$/m);
  const web = read(`${CHECKS}/fixtures/web.json`);
  check(durationCell?.includes("`floor(value + 0.5)` from `ms`, `floor(value × 1000 + 0.5)` from `s`") && web.durations.patch.every((p) => {
    const v = p.value.value;
    return web.durations.milliseconds[p.path.split("/")[3]] === Math.floor((p.value.unit === "s" ? v * 1000 : v) + 0.5);
  }), "1.7: durations as whole milliseconds");
  // 1.6: the pairs' table, in readablePairs' order, and their count.
  const pairRows = [...section("### 1.6", "### 1.7").matchAll(/^\| (`[^|]+) \| (`[^|]+) \| ([\d.]+) \|$/gm)];
  const names = (cell) => { let group = ""; return [...cell.matchAll(/`([\w.]+)`/g)].map((m) => (m[1].startsWith(".") ? group + m[1] : ((group = m[1].split(".")[0]), m[1]))); };
  const tabled = pairRows.flatMap(([, fores, grounds, minimum]) => names(fores).flatMap((fore) => names(grounds).map((ground) => [fore, ground, Number(minimum)])));
  check(pairRows.length === 3 && JSON.stringify(tabled) === JSON.stringify(R.PAIRS), "1.6: the pairs' table");
  const [, pairCount] = claim(/That is (\d+) pairs, all passing/);
  check(Number(pairCount) === R.PAIRS.length, "1.6: the pairs' count");
  // 1.3 and 1.11: the role that marks a control's boundary is the palette's outline; the decorative border is outlineVariant only.
  const [, boundaryPath] = claim(/^\| `colour\.([\w.]+)` \| core \| [^|]*the boundary that identifies a control[^|]*\|$/m);
  const [, decorativePath] = claim(/^\| `colour\.([\w.]+)` \| core \| Decorative only[^|]*\|$/m);
  const [, outlineFrom, variantFrom] = claim(/^\| `outline`, `outlineVariant` \| `([\w.]+)`; `([\w.]+)` \| the panel \|$/m);
  const others = [...section("### 1.11", "### 1.12").matchAll(/^\| (`\w+`(?:, `\w+`)*) \| (.+?) \| (.+?) \|$/gm)].filter((m) => !m[1].startsWith("`outline`")).map((m) => m[2]);
  check(outlineFrom === boundaryPath && boundaryPath === "text.muted" && variantFrom === decorativePath && decorativePath === "border.default"
    && others.every((cell) => !cell.includes(`\`${decorativePath}\``)), "1.3 and 1.11: the control boundary and the decorative border");
  // 1.5 and 1.6: sage's accent today, the lowest pair.
  const [, sageRatio] = claim(/`hex 2F7F86` on sage, accepted today, now reads at (\d\.\d\d):1/);
  check(facts.refusals.sageRatio?.toFixed(2) === sageRatio, "1.5: sage's hex 2F7F86");
  const [, lowLook, lowRole, lowRatio] = claim(/lowest: ([a-z-]+)'s `([\w.]+)` on the base, (\d\.\d\d)\)/);
  const { lowest, lowestConsumer } = facts.contrast;
  const shown = (p) => R.floor2(p.ratio).toFixed(2);
  check(lowest.look === lowLook && lowest.foreground === `colour.${lowRole}` && lowest.background === "colour.surface.base" && shown(lowest) === lowRatio, "1.6: the lowest pair");
  // 1.8: the steps OurPoker lacks, and no compact sizes in its looks.
  const lacking = Object.fromEntries([...section("### 1.8", "### 1.9").matchAll(/^\| `(\w+)` \|.*\(none: ([^)]+)\) \|$/gm)].map((m) => [m[1], m[2]]));
  check(Object.keys(lacking).join() === "heading,label,bodyLarge", "1.8: the steps OurPoker lacks");
  for (const name of ["night", "contrast-night", "daylight"]) {
    const type = examples[name].type;
    for (const [step, cell] of Object.entries(lacking)) {
      const v = type[step].$value, rem = /^([\d.]+)rem$/.exec(cell);
      check(rem ? v.fontSize.value === Number(rem[1]) : cell === "body size, 600" && v.fontSize.value === type.body.$value.fontSize.value && v.fontWeight === 600, `1.8: ${name}'s ${step}`);
    }
    check(Object.values(type).every((token) => !token.$extensions), `1.8: ${name} sets a compact size`);
  }
  // 1.7 and 1.8: the Apple text styles, the same as theme.json's ThemeFonts.font names them, and display's on Apple TV.
  const styles = Object.fromEntries([...section("### 1.8", "### 1.9").matchAll(/^\| `(\w+)` \| [^|]+ \| ([^|]+?) \| [^|]+ \| [^|]+ \|$/gm)].map((m) => [m[1], m[2]]));
  const fontDescription = themeDocument.methods.find((m) => m.name === "ThemeFonts.font").description;
  for (const step of R.STEPS) check(styles[step]?.split(" ")[0] === new RegExp(`\\b${step} \\.(\\w+)`).exec(fontDescription)?.[1], `1.8 and theme.json: ${step}'s text style`);
  const tvStyle = /\((\w+) on Apple TV\)/.exec(styles.display ?? "")?.[1];
  check(tvStyle === "title1" && fontDescription.includes(`.${tvStyle} on Apple TV`) && section("### 1.7", "### 1.8").includes(`on Apple TV, display's is ${tvStyle}`), "1.7, 1.8 and theme.json: display's text style on Apple TV");
  // 1.9: spacing, motion and shadows.
  for (const m of section("### 1.9", "### 1.10").matchAll(/^\| `space\.([\w.]+)` \| .+? \| spacing\.\w+ (\d+) \| (\d+) \|$/gm)) {
    for (const [name, file] of Object.entries(examples)) check(R.get(file.space, m[1]).$value.value === Number(["noir", "ivory", "sage"].includes(name) ? m[3] : m[2]), `1.9: ${name}'s space.${m[1]}`);
  }
  const durations = [...(claim(/^  - durations .+$/m)[0] ?? "").matchAll(/(\d+)ms\)/g)].map((m) => Number(m[1]));
  const easings = [...(claim(/^  - easings .+$/m)[0] ?? "").matchAll(/\(([\d., ]+)\)/g)].map((m) => m[1].split(", ").map(Number));
  for (const [name, file] of Object.entries(examples)) {
    check(JSON.stringify(["short", "medium", "long"].map((k) => R.resolve(file).motion.duration[k])) === JSON.stringify(durations), `1.9: ${name}'s durations`);
    check(JSON.stringify(["standard", "enter", "exit"].map((k) => file.motion.easing[k].$value)) === JSON.stringify(easings), `1.9: ${name}'s easings`);
  }
  claim(/The night and contrast-night looks get noir's dark shadows, since OurPoker's looks had none; daylight gets the light looks' shadows in its own text colour/);
  for (const name of ["night", "contrast-night"]) check(JSON.stringify(examples[name].shadow) === JSON.stringify(examples.noir.shadow), `1.9: ${name}'s shadows`);
  check(Object.entries(examples.daylight.shadow).every(([k, token]) => token.$value.every((shadow, i) => {
    const light = examples.ivory.shadow[k].$value[i];
    return shadow.color.hex === examples.daylight.colour.text.primary.$value.hex && shadow.color.alpha === light.color.alpha
      && JSON.stringify([shadow.offsetX, shadow.offsetY, shadow.blur, shadow.spread]) === JSON.stringify([light.offsetX, light.offsetY, light.blur, light.spread]);
  })), "1.9: daylight's shadows");
  // 1.10 and 1.11: the default instances, the palette's roles and the colour table's entries.
  const [, w1, w2, w3] = claim(/default instances of Cormorant Garamond, Fraunces and Nunito Sans are weights (\d+), (\d+) and (\d+)/);
  const wghtDefault = (family) => Object.values(examples).flatMap((f) => f.$extensions["com.clodhub.theme"].fonts).find((r) => r.family === family).files[0].axes.find((a) => a.tag === "wght").default;
  check([wghtDefault("Cormorant Garamond"), wghtDefault("Fraunces"), wghtDefault("Nunito Sans")].join() === [w1, w2, w3].join(), "1.10: the default instances");
  const fontFilesParams = themeDocument.methods.find((m) => m.name === "fontFiles").params.map((q) => q.name).join(", ");
  check(readme.includes(`\`fontFiles(${fontFilesParams})\` gives each host its records`) && fontFilesParams === "tokens, platform, slot", "1.10 and theme.json: fontFiles' parameters");
  // 1.11: each palette role from the table's colour and ground, against the reference for every look of palette.json.
  const paletteRows = [...section("### 1.11", "### 1.12").matchAll(/^\| (`\w+`(?:, `\w+`)*) \| (.+?) \| (.+?) \|$/gm)];
  const cells = (cell, n) => { const parts = cell.split("; "); return parts.length === n ? parts : Array(n).fill(parts[0]); };
  const argb = (c) => ((255 << 24) | (c.r << 16) | (c.g << 8) | c.b) >>> 0;
  for (const item of read(`${CHECKS}/fixtures/palette.json`).looks) {
    const tokens = R.resolve(look(item.look));
    const base = R.parse(tokens.colour.surface.base), panel = R.over(tokens.colour.surface.default, base);
    const drawn = {};
    for (const [, rolesCell, fromCell, groundCell] of paletteRows) {
      const roles = [...rolesCell.matchAll(/`(\w+)`/g)].map((m) => m[1]);
      const froms = cells(fromCell, roles.length), grounds = cells(groundCell, roles.length);
      roles.forEach((role, i) => {
        const ground = grounds[i].startsWith("the base") ? base : grounds[i].startsWith("the panel") ? panel : drawn[/^`(\w+)`$/.exec(grounds[i])?.[1]];
        const path = /^`([\w.]+)`$/.exec(froms[i])?.[1], on = /^black or white, whichever reads better on `(\w+)`$/.exec(froms[i])?.[1];
        const colour = path ? R.get(tokens.colour, path) : on && drawn[on] ? R.moreReadable("#ffffff", "#000000", drawn[on]) : undefined;
        drawn[role] = colour !== undefined && ground ? R.over(colour, ground) : undefined;
      });
    }
    const roles = Object.keys(item.numbers);
    check(Object.keys(drawn).length === roles.length && roles.every((role) => drawn[role] && argb(drawn[role]) === item.numbers[role]), `1.11: ${item.look}'s palette from the table`);
  }
  // 1.12: rule 2's bound, rule 8's sentences.
  const [, bound] = claim(/agree with its hex: `\|component × 255 - byte\| ≤ (0\.5)` for each channel/);
  const breaksRule2 = (component) => R.ruleProblems(applyPatch(examples.noir, [{ op: "replace", path: "/colour/text/primary/$value/components", value: [component, 1, 1] }])).some((p) => p.rule === 2);
  check(examples.noir.colour.text.primary.$value.hex === "#ffffff" && [254.4, 254.49, 254.5, 254.51, 255].every((x) => breaksRule2(x / 255) === Math.abs((x / 255) * 255 - 255) > Number(bound)), "1.12: rule 2's bound");
  const [, rule8Form] = claim(/A pair's sentences read `(Rule 8: [^`]+)`/);
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const colourName = "colour\\.[\\w.]+(?: \\(derived\\))?";
  const rule8 = new RegExp(`^${escape(rule8Form ?? "").replace("<foreground>", colourName).replace("<ground>", colourName).replace("<ratio>", "\\d+(?:\\.\\d{1,2})?")}$`);
  const blackSentences = R.validateTokenFile(look("black"), validateShape);
  check(blackSentences.length === 2 && blackSentences.every((sentence) => rule8.test(sentence) && sentence.includes("(derived)")), "1.12: rule 8's sentences");
  // 1.6, 1.11 and 1.12: the outline's minimum and sentence, against the reference and the outline test look's refusal.
  const [, outlineForm, outlineMinimum] = claim(/The outline's read `(Rule 8: shellPalette\.outline on <surface>: <ratio> below (\d+))`/);
  const [, checkedAt] = claim(/is not a pair: rule 8 checks it at (\d+):1 \(1\.12\)/);
  const [, checkedOn] = claim(/differs by design; rule 8 checks it at (\d+):1 on the base, the panel and the raised colour \(1\.12\)/);
  const outlineRefusal = read(`${CHECKS}/fixtures/refusals.json`).resolutions.find((r) => r.look === "outline")?.error;
  const outlineSentence = (outlineForm ?? "").replace("<surface>", "surface.raised").replace("<ratio>", "2.99");
  check([outlineMinimum, checkedAt, checkedOn].every((m) => Number(m) === R.OUTLINE_MINIMUM) && JSON.stringify(outlineRefusal?.data) === JSON.stringify([outlineSentence])
    && JSON.stringify(R.validateTokenFile(look("outline"), validateShape)) === JSON.stringify([outlineSentence]), "1.6, 1.11 and 1.12: the outline's check");
  // 1.14: a font stack, the duration variable and the Tailwind font sizes.
  const [, stackLook, stackRole, stackCss] = claim(/ ([a-z-]+)'s (body|heading): `([^`]+)`\.$/m);
  check(examples[stackLook] && W.fontStack(examples[stackLook].font[stackRole].$value) === stackCss
    && W.cssVariables(R.resolve(examples[stackLook]))[`--font-${stackRole}`] === stackCss, "1.14: the font stack");
  const [, shortMs] = claim(/`--motion-duration-short: (\d+)ms`/);
  check(Object.values(examples).every((file) => W.cssVariables(R.resolve(file))["--motion-duration-short"] === `${shortMs}ms`), "1.14: the duration variable");
  const [tailwindLine] = claim(/^- `tailwindPreset\(\)` has a font size per type step.+$/m);
  const tailwindNames = [...(tailwindLine ?? "").matchAll(/`(text-[a-z-]+)`/g)].map((m) => m[1]);
  check(JSON.stringify(tailwindNames) === JSON.stringify(Object.keys(W.tailwindFontSizes()).map((name) => `text-${name}`)), "1.14: the Tailwind font sizes");
  const [, paletteRoles] = claim(/from all (\d+) roles/);
  const [, tableEntries] = claim(/`colourTable` has (\d+) opaque entries/);
  check(Number(paletteRoles) === facts.contrast.paletteRoles && Number(tableEntries) === facts.contrast.tableEntries, "1.11: the palette's roles or the colour table's entries");
  // Section 3: the consumers' defaults, their lowest pair, and the shop's readability numbers.
  const consumerRows = [...section("## 3.", "## 4.").matchAll(/^  \| (noir|ivory|sage|daylight) \| (`#[0-9a-f]{6}`(?:, `#[0-9a-f]{6}`){4}) \|$/gm)];
  check(consumerRows.length === 4, "section 3's table does not list four looks");
  for (const [, name, cell] of consumerRows) {
    const tokens = R.resolve(bare(examples[name]));
    const table = tableColours(tokens), cards = cardColours(tokens);
    check([table.table, table.tableEdge, cards.paper, cards.paperText, cards.paperAccent].map((c) => `\`${c}\``).join(", ") === cell, `section 3: ${name}'s defaults`);
  }
  const [, consumerLook, consumerColour, consumerRatio] = claim(/lowest: ([a-z-]+) without extras, `(\w+)` at (\d\.\d\d)\)/);
  check(lowestConsumer.look === consumerLook && lowestConsumer.variant === "with core colours only" && lowestConsumer.foreground === consumerColour && shown(lowestConsumer) === consumerRatio, "section 3: the consumers' lowest pair");
  const on = (colour, name, ground) => floor2(R.contrast(colour, R.grounds(R.resolve(examples[name]))[ground]));
  const [, ivOld, ivOldR, ivNew, ivNewR] = claim(/ivory's hover `(#\w{6})` \((\d\.\d\d):1 as link text\) becomes `(#\w{6})` \((\d\.\d\d):1\)/);
  check(on(ivOld, "ivory", "surface.base") === ivOldR && on(ivNew, "ivory", "surface.base") === ivNewR && R.resolve(examples.ivory).colour.action.primaryHover === ivNew, "section 3: ivory's hover");
  const [, sgOld, sgOldR, sgNew, sgNewR] = claim(/sage's hover `(#\w{6})` \((\d\.\d\d):1\) becomes `(#\w{6})` \((\d\.\d\d):1\)/);
  check(on(sgOld, "sage", "surface.base") === sgOldR && on(sgNew, "sage", "surface.base") === sgNewR && R.resolve(examples.sage).colour.action.primaryHover === sgNew, "section 3: sage's hover");
  const [, nrOld, nrPanel, nrRaised, nrNew, nrNewPanel, nrNewRaised] = claim(/noir's pressed `(#\w{6})` \((\d\.\d\d):1 on panels, (\d\.\d\d):1 on raised areas\) becomes `(#\w{6})` \((\d+\.\d\d):1 and (\d\.\d\d):1\)/);
  check(on(nrOld, "noir", "surface.default") === nrPanel && on(nrOld, "noir", "surface.raised") === nrRaised && on(nrNew, "noir", "surface.default") === nrNewPanel
    && on(nrNew, "noir", "surface.raised") === nrNewRaised && R.resolve(examples.noir).colour.action.primaryPressed === nrNew, "section 3: noir's pressed");
  const [, badgeIvory, badgeSage] = claim(/reads at (\d\.\d\d):1 on ivory and (\d\.\d\d):1 on sage/);
  check(on(R.resolve(examples.ivory).colour.status.success, "ivory", "surface.raised") === badgeIvory && on(R.resolve(examples.sage).colour.status.success, "sage", "surface.raised") === badgeSage, "section 3: the badge");

  // Section 5: each script's results, and the details the checks confirm.
  const results = section("## 5.");
  const row = (script) => claim(new RegExp(`^\\| \`${script.replace(".", "\\.")}\` \\| .+ \\| (.+) \\|$`, "m"), results)[1] ?? "";
  const numbers = (cell, pattern) => (pattern.exec(cell) ?? []).slice(1);
  const f = facts;
  const [ex, refused, malformed, documents, parts] = numbers(row("check-schema.mjs"), /(\d+) examples valid; (\d+) of (\d+) malformed files refused; (\d+) documents valid; `TokenFile` and its (\d+) parts/);
  check(Number(ex) === f.schema.examples && Number(refused) === f.schema.refused && Number(malformed) === f.schema.malformed && Number(documents) === f.schema.documents && Number(parts) === f.schema.parts, "section 5: check-schema.mjs");
  const [exact, cases] = numbers(row("check-rules.mjs"), /(\d+) of (\d+) rule cases/);
  check(Number(exact) === f.rules.exact && Number(cases) === f.rules.cases, "section 5: check-rules.mjs");
  const [low1, low1Look, low1Role, low2, low2Look, low2Colour] = numbers(row("check-contrast.mjs"), /lowest (\d\.\d\d) \(([a-z-]+)'s `([\w.]+)` on the base\) and (\d\.\d\d) \(([a-z-]+) without extras, `(\w+)`\)/);
  check(low1 === shown(lowest) && low1Look === lowest.look && `colour.${low1Role}` === lowest.foreground && low2 === shown(lowestConsumer) && low2Look === lowestConsumer.look && low2Colour === lowestConsumer.foreground, "section 5: check-contrast.mjs");
  const [settings, resolutions, accepted, refusedResolutions] = numbers(row("check-refusals.mjs"), /(\d+) settings and (\d+) resolutions: (\d+) accepted, (\d+) refused/);
  check(Number(settings) === f.refusals.settings && Number(resolutions) === f.refusals.resolutions && Number(accepted) === f.refusals.accepted && Number(refusedResolutions) === f.refusals.refused, "section 5: check-refusals.mjs");
  const [byteFixtures, alphas] = numbers(row("check-alpha.mjs"), /(\d+) fixtures; (\d+) alphas/);
  check(Number(byteFixtures) === f.alpha.fixtures && Number(alphas) === f.alpha.alphas, "section 5: check-alpha.mjs");
  const [fontCount, licenceCount] = numbers(row("check-font-files.mjs"), /(\d+) font files, (\d+) licences/);
  check(Number(fontCount) === f.fontFiles.files && Number(licenceCount) === f.fontFiles.licences, "section 5: check-font-files.mjs");
  const [shopValues, pokerValues] = numbers(row("check-sources.mjs"), /(\d+) values in each shop look, (\d+) in each OurPoker look/);
  check(["noir", "ivory", "sage"].every((k) => f.sources.values[k] === Number(shopValues)) && ["night", "contrast-night"].every((k) => f.sources.values[k] === Number(pokerValues)), "section 5: check-sources.mjs");
  const [linearValues, greyResults, halfCases, roundedDown, ratios, palettes] = numbers(row("check-colours.mjs"), /(\d+) values; (\d+) grey results and (\d+) half cases, (\d+) halves rounded down; (\d+) ratios; (\d+) palettes/);
  check([linearValues, greyResults, halfCases, roundedDown, ratios, palettes].map(Number).join() === [f.colours.linear, f.colours.greys, f.colours.halves, f.colours.roundedDown, f.colours.ratios, f.colours.palettes].join(), "section 5: check-colours.mjs");
  const [stacks, removed] = numbers(row("check-web.mjs"), /(\d+) font stacks; (\d+) variables removed/);
  check(Number(stacks) === f.web.stacks && Number(removed) === f.web.removed, "section 5: check-web.mjs");
  const [scenes] = numbers(row("check-background.mjs"), /(\d+) scenes/);
  check(Number(scenes) === f.background.scenes, "section 5: check-background.mjs");
  const [hostFonts, hostLicences, gradlePassed, gradleRefused] = numbers(row("check-hosts.mjs"), /(\d+) font files and (\d+) licences for each host; the Gradle check passes (\d+) cases and refuses (\d+) changed digest/);
  check(Object.values(f.hosts.counts).every(([files, licences]) => files === Number(hostFonts) && licences === Number(hostLicences)), "section 5: check-hosts.mjs, the records");
  if (f.hosts.gradle.ran) check(Number(gradlePassed) === f.hosts.gradle.passed && Number(gradleRefused) === f.hosts.gradle.refused, "section 5: check-hosts.mjs, the Gradle check");
  else { notChecked++; t.skip("section 5's Gradle numbers: the Gradle check did not run"); }
  const [matched, outcomes] = numbers(row("selection.py"), /(\d+) of (\d+) outcomes/);
  check(Number(matched) === f.selection.matched && Number(outcomes) === f.selection.outcomes, "section 5: selection.py");
  const [shopPairs, otherPairs] = numbers(results, /fail (\d+) pairs on the shop looks and (\d+) on the others/);
  check(f.refusals.shopRefusedPairs.join() === shopPairs && f.refusals.otherRefusedPairs.join() === otherPairs, "section 5: the refused colours' pairs");
  const [blackHover, blackPressed] = numbers(results, /derived hover \((\d\.\d\d):1 under onPrimary\) and pressed \((\d\.\d\d):1\)/);
  check(blackHover === f.refusals.blackHover.toFixed(2) && blackPressed === f.refusals.blackPressed.toFixed(2), "section 5: the black test look");
  const statedNumbers = numbers(results, /accepted with onPrimary `(#[0-9a-f]{6})`: the look's white reads at (\d\.\d\d), (\d\.\d\d) and (\d\.\d\d) on the primary, hover and pressed colours, black at (\d\.\d\d), (\d\.\d\d) and (\d\.\d\d)/);
  check(JSON.stringify(statedNumbers) === JSON.stringify([f.refusals.statedOnPrimary, ...f.refusals.statedWhite.map((x) => x.toFixed(2)), ...f.refusals.statedBlack.map((x) => x.toFixed(2))]), "section 5: hex 767676 on the black test look");
  const [muted, panelHex, outlineHex, outlineRatio, raisedHex] = numbers(results, /its `text\.muted` `(#[0-9a-f]{8})` drawn over the panel `(#[0-9a-f]{6})` gives the outline `(#[0-9a-f]{6})`, which reads (\d\.\d\d):1 on raised areas \(`(#[0-9a-f]{6})`\)/);
  const counter = R.resolve(look("outline")), counterGrounds = R.grounds(counter), counterOutline = R.shellPalette(counter).colours.outline;
  check(counter.colour.text.muted === muted && R.hexOf(counterGrounds["surface.default"]) === panelHex && R.hexOf(counterOutline) === outlineHex && R.hexOf(counterGrounds["surface.raised"]) === raisedHex
    && R.floor2(R.contrast(counterOutline, counterGrounds["surface.raised"])).toFixed(2) === outlineRatio && R.pairsFor(counter).every((p) => p.passes), "section 5: the outline test look");
  const [translucentAlpha, panelError, baseError] = numbers(results, /night with `text\.primary` and `status\.error` at alpha (0\.\d+), shows the palette's grounds: its `error` is `(#[0-9a-f]{6})` drawn over the panel, where the base would give `(#[0-9a-f]{6})`/);
  const translucent = R.resolve(look("translucent")), translucentFile = look("translucent");
  check([translucentFile.colour.text.primary.$value.alpha, translucentFile.colour.status.error.$value.alpha].every((a) => a === Number(translucentAlpha))
    && R.hexOf(R.shellPalette(translucent).colours.error) === panelError && R.hexOf(R.over(translucent.colour.status.error, R.parse(translucent.colour.surface.base))) === baseError, "section 5: the translucent test look");
  const [greyOnPrimary, greyHover, greyPressed] = numbers(results, /keeps the look's white onPrimary \((\d+\.\d\d):1 or more\) and is refused for its derived hover \((\d\.\d\d):1 as text on the surfaces\) and pressed \((\d\.\d\d):1\)/);
  check(greyOnPrimary === f.refusals.greyOnPrimary.toFixed(2) && greyHover === f.refusals.greyHover.toFixed(2) && greyPressed === f.refusals.greyPressed.toFixed(2), "section 5: hex 000000 on the grey test look");

  // Text: no long dashes and no abbreviations in any draft, the checks included.
  const files = [...["theme.json", "animated-background.json", "theme.tokens.schema.json", "README.md"].map((f) => `${DRAFTS}/${f}`),
    ...readdirSync(`${DRAFTS}/examples`).map((f) => `${DRAFTS}/examples/${f}`),
    ...readdirSync(CHECKS, { recursive: true }).filter((f) => /\.(mjs|py|json)$/.test(f)).map((f) => `${CHECKS}/${f}`)];
  for (const path of files) {
    const text = readFileSync(path, "utf8");
    t.ok(!/[\u2014\u2013]/.test(text), `${path} has a long dash`);
    t.ok(!/\b(e\.g\.|i\.e\.)/.test(text), `${path} has an abbreviation`);
  }

  // Last: the count of statements this table gives, against the count checked and the count that could not be.
  const [statementClaim] = numbers(row("check-readme.mjs"), /(\d+) statements/);
  t.ok(Number(statementClaim) === statements + notChecked, `README: section 5 gives ${statementClaim} statements; ${statements} were checked and ${notChecked} could not be`);
  t.facts = { statements, notChecked, files: files.length };
  t.summary = `${statements} statements of the README checked as written${notChecked ? ` and ${notChecked} not checked` : ""}, section 5's results among them; ${files.length} files without long dashes or abbreviations`;
}
