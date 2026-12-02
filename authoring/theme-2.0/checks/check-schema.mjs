// The shape: the examples and test looks against theme.tokens.schema.json (Ajv 2020, strict); the malformed files of
// fixtures/malformed.json; the three documents with tools/standards/validate-interface.mjs; every $ref and method name of the two
// OpenRPC documents; theme.json's TokenFile against the schema; every resolved example against theme.json's Tokens.
import { spawnSync } from "node:child_process";
import { CHECKS, DRAFTS, ROOT, ajv, applyPatch, backgroundDocument, bare, examples, look, read, schema, testLooks, themeDocument, validateShape } from "./lib.mjs";
import { resolve, validateTokenFile } from "./reference.mjs";

export async function check(t) {
  for (const [name, file] of Object.entries({ ...examples, ...testLooks })) t.ok(validateShape(file), `${name} against the schema: ${JSON.stringify(validateShape.errors)}`);

  const { files } = read(`${CHECKS}/fixtures/malformed.json`);
  let refused = 0;
  for (const item of files) {
    const file = applyPatch(look(item.look), item.patch);
    const valid = validateShape(file);
    if (t.ok(!valid, `the schema accepts ${item.name}`)) refused++;
    const sentences = validateTokenFile(file, validateShape);
    t.ok(sentences.length > 0 && sentences.every((s) => s.startsWith("Rule 1: ")), `${item.name}: a sentence does not start Rule 1:`);
    t.detail(`refused: ${item.name}`);
  }

  const documents = ["theme.json", "animated-background.json", "theme.tokens.schema.json"];
  const tool = spawnSync(process.execPath, [`${ROOT}/tools/standards/validate-interface.mjs`, ...documents.map((f) => `${DRAFTS}/${f}`)], { cwd: ROOT, encoding: "utf8" });
  const reports = tool.stdout.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
  const validDocuments = reports.filter((r) => r.ok).length;
  t.ok(tool.status === 0 && validDocuments === documents.length, `validate-interface.mjs: ${tool.stdout}${tool.stderr}`);

  const methods = {};
  for (const [label, doc] of [["theme.json", themeDocument], ["animated-background.json", backgroundDocument]]) {
    const missing = [];
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === "object") {
        if (typeof node.$ref === "string" && (!node.$ref.startsWith("#/") || node.$ref.slice(2).split("/").reduce((n, k) => n?.[k], doc) === undefined)) missing.push(node.$ref);
        Object.values(node).forEach(walk);
      }
    };
    walk(doc);
    const names = doc.methods.map((m) => m.name);
    t.ok(missing.length === 0, `${label}: unresolved references ${missing}`);
    t.ok(new Set(names).size === names.length, `${label}: method names repeat`);
    methods[label] = names.length;
  }
  t.ok(!/"(table|paper)"\s*:\s*\{\s*"type"/.test(JSON.stringify(themeDocument)), "theme.json names table or paper roles");

  const rewrite = (node) => JSON.parse(JSON.stringify(node).replaceAll("#/components/schemas/", "#/$defs/"));
  const { $schema, title, "x-version": version, description, $defs, ...root } = schema;
  const sameRoot = JSON.stringify(rewrite({ ...themeDocument.components.schemas.TokenFile, description: undefined })) === JSON.stringify({ ...root, description: undefined });
  const sameParts = Object.entries($defs).every(([k, v]) => JSON.stringify(rewrite(themeDocument.components.schemas[k])) === JSON.stringify(v));
  t.ok(sameRoot && sameParts, "theme.json's token file schemas differ from theme.tokens.schema.json");

  const tokensValid = ajv(false).compile({ ...themeDocument.components.schemas.Tokens, components: { schemas: themeDocument.components.schemas } });
  for (const [name, file] of Object.entries(examples)) for (const input of [file, bare(file)]) t.ok(tokensValid(resolve(input)), `${name} resolved against Tokens: ${JSON.stringify(tokensValid.errors)}`);

  const parts = Object.keys($defs).length;
  t.facts = { examples: Object.keys(examples).length, malformed: files.length, refused, documents: validDocuments, parts, methods };
  t.summary = `${Object.keys(examples).length} examples and ${Object.keys(testLooks).length} test looks valid; ${refused} of ${files.length} malformed files refused; ${validDocuments} documents valid by validate-interface.mjs, every reference resolved; TokenFile and its ${parts} parts equal the schema; every resolved example matches Tokens`;
}
