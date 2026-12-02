// Rules 2 to 8 of README 1.12, block by block (reference.mjs, ruleProblems): no problems in the examples and the valid test looks, and
// each case of fixtures/rule-cases.json, valid in shape, breaks exactly the rules it names, validateTokenFile's sentences starting Rule N:.
import { CHECKS, applyPatch, examples, look, read, validateShape } from "./lib.mjs";
import { ruleProblems, validateTokenFile } from "./reference.mjs";

export async function check(t) {
  const valid = ["black-stated", "grey", "translucent"];
  for (const [name, file] of [...Object.entries(examples), ...valid.map((name) => [name, look(name)])]) {
    const problems = ruleProblems(file);
    t.ok(problems.length === 0, `${name}: ${problems.map((p) => p.text).join("; ")}`);
  }
  const { cases } = read(`${CHECKS}/fixtures/rule-cases.json`);
  let exact = 0;
  for (const item of cases) {
    const file = applyPatch(look(item.look), item.patch);
    const shapeValid = validateShape(file);
    const problems = shapeValid ? ruleProblems(file) : [];
    const broken = [...new Set(problems.map((p) => p.rule))].sort();
    if (t.ok(shapeValid && JSON.stringify(broken) === JSON.stringify(item.rules), `${item.name}: expected rule ${item.rules.join(" and ")}, got ${shapeValid ? broken.join(" and ") || "none" : "a shape error"}`)) exact++;
    const sentences = validateTokenFile(file, validateShape);
    t.ok(sentences.length === problems.length && sentences.every((s) => item.rules.includes(Number(/^Rule (\d+): /.exec(s)?.[1]))), `${item.name}: a sentence does not start Rule N: with its rule`);
    t.detail(`rule ${item.rules.join(" and ")}: ${item.name}: ${problems.map((p) => p.text).join("; ")}`);
  }
  t.ok([2, 3, 4, 5, 6, 7, 8].every((n) => cases.some((c) => c.rules.includes(n))), "a rule without a case");
  t.facts = { cases: cases.length, exact };
  t.summary = `no problems in the ${Object.keys(examples).length} examples and the ${valid.length} valid test looks; ${exact} of ${cases.length} rule cases break exactly the rules they name, each sentence starting Rule N:, at least one case for each of rules 2 to 8`;
}
