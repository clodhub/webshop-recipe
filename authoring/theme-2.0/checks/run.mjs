// Runs every check of the theme 2.0.0 drafts and prints a line per script with the results README section 5 gives; --verbose adds
// the details. Run from the workspace root: node recipes/webshop/authoring/theme-2.0/checks/run.mjs
// Each run works in a temporary folder of its own, removed at the end, and writes nothing else. Exits with 1 when a check fails.
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHECKS, Tally } from "./lib.mjs";

const verbose = process.argv.includes("--verbose");
const CHECK_MODULES = [
  ["schema", "check-schema.mjs"], ["rules", "check-rules.mjs"], ["contrast", "check-contrast.mjs"], ["refusals", "check-refusals.mjs"],
  ["alpha", "check-alpha.mjs"], ["fontFiles", "check-font-files.mjs"], ["sources", "check-sources.mjs"], ["background", "check-background.mjs"],
  ["colours", "check-colours.mjs"], ["web", "check-web.mjs"], ["hosts", "check-hosts.mjs"],
];

function selection() {
  const t = new Tally("selection.py");
  const run = spawnSync("python3.12", ["-B", `${CHECKS}/selection.py`], { encoding: "utf8" });
  const outcomes = (run.stdout ?? "").split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
  const matched = outcomes.filter((o) => o.matches).length;
  t.ok(run.status === 0 && outcomes.length > 0 && matched === outcomes.length, `selection.py: ${run.stderr || run.error?.message || `${outcomes.length - matched} outcomes differ`}`);
  for (const o of outcomes) t.detail(`${o.recipe} ${JSON.stringify(o.answers)}${o.substitute ? ` substitute ${JSON.stringify(o.substitute)}` : ""}: ${o.matches ? "matches" : "DIFFERS"}`);
  t.facts = { outcomes: outcomes.length, matched };
  t.summary = `${matched} of ${outcomes.length} outcomes match through clod's World, select and settings`;
  return t;
}

const temp = realpathSync(mkdtempSync(join(realpathSync(tmpdir()), "theme-2.0-checks-")));
const tallies = [];
const facts = {};
try {
  for (const [key, file] of CHECK_MODULES) {
    const t = new Tally(file);
    try {
      await (await import(`./${file}`)).check(t, { temp, facts });
    } catch (error) {
      t.fail(`stopped: ${error.stack ?? error}`);
    }
    facts[key] = t.facts;
    tallies.push(t);
  }
  const selected = selection();
  facts.selection = selected.facts;
  tallies.push(selected);
  const readme = new Tally("check-readme.mjs");
  try {
    await (await import("./check-readme.mjs")).check(readme, { temp, facts });
  } catch (error) {
    readme.fail(`stopped: ${error.stack ?? error}`);
  }
  tallies.push(readme);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

const width = Math.max(...tallies.map((t) => t.name.length));
let failed = 0, passed = 0, skipped = 0;
console.log("Theme 2.0.0 and animated background 1.0.0 drafts: checks");
for (const t of tallies) {
  passed += t.passed;
  failed += t.failures.length;
  skipped += t.skipped.length;
  console.log(`${t.failures.length ? "FAIL" : "pass"}  ${t.name.padEnd(width)}  ${t.summary || "(no summary)"}`);
  for (const message of t.skipped) console.log(`      skipped: ${message}`);
  for (const message of t.failures.slice(0, 20)) console.log(`      ${message}`);
  if (t.failures.length > 20) console.log(`      and ${t.failures.length - 20} more`);
  if (verbose) for (const line of t.details) console.log(`        ${line}`);
}
console.log(`${failed ? "FAIL" : "pass"}  ${passed} checks passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ""}`);
process.exit(failed ? 1 : 0);
