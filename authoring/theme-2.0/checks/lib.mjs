// Shared by the checks: the workspace's paths, the drafts and the fixtures, Ajv from tools/standards, JSON Patch for the fixtures,
// and the tally each check keeps.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { OPTIONAL } from "./reference.mjs";

const folder = (relative) => fileURLToPath(new URL(relative, import.meta.url)).replace(/\/$/, "");
export const CHECKS = folder(".");
export const DRAFTS = folder("..");
export const ROOT = folder("../../../../../");
export const read = (path) => JSON.parse(readFileSync(path, "utf8"));

const { default: Ajv2020 } = await import(pathToFileURL(`${ROOT}/tools/standards/node_modules/ajv/dist/2020.js`).href);
const { default: addFormats } = await import(pathToFileURL(`${ROOT}/tools/standards/node_modules/ajv-formats/dist/index.js`).href);
// strict, as theme.tokens.schema.json is checked; loose, for schemas taken from the OpenRPC documents' components.
export function ajv(strict = true) {
  const instance = new Ajv2020({ strict, allErrors: true, ...(strict ? { keywords: ["x-version"] } : {}) });
  addFormats(instance);
  return instance;
}
export const schema = read(`${DRAFTS}/theme.tokens.schema.json`);
export const themeDocument = read(`${DRAFTS}/theme.json`);
export const backgroundDocument = read(`${DRAFTS}/animated-background.json`);
export const validateShape = ajv(true).compile(schema);
// One schema of an OpenRPC document's components, compiled with the components beside it.
export const componentValidator = (document, name) => ajv(false).compile({ $ref: `#/components/schemas/${name}`, components: document.components });

// The examples and the test looks of fixtures/looks, by look name.
const tokenFiles = (dir) => Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".tokens.json")).sort().map((f) => [f.slice(0, -".tokens.json".length), read(`${dir}/${f}`)]));
export const examples = tokenFiles(`${DRAFTS}/examples`);
export const testLooks = tokenFiles(`${CHECKS}/fixtures/looks`);
export function look(name) {
  const file = examples[name] ?? testLooks[name];
  if (!file) throw new Error(`no look named ${name}`);
  return structuredClone(file);
}

// A look with no extras and no optional general roles: only what every look must carry.
export function bare(file) {
  const copy = structuredClone(file);
  for (const path of OPTIONAL) { const [group, role] = path.split("."); delete copy.colour[group][role]; }
  delete copy.colour.extra;
  return copy;
}

// JSON Patch (RFC 6902) as the fixtures use it: add, remove, replace and copy on object members and array items.
const pointer = (path) => (path === "" ? [] : path.slice(1).split("/").map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~")));
export function applyPatch(document, patch) {
  const out = structuredClone(document);
  const at = (parts) => parts.reduce((node, key) => {
    if (node === null || typeof node !== "object" || !(key in node)) throw new Error(`no /${parts.join("/")}`);
    return node[key];
  }, out);
  for (const op of patch) {
    const parts = pointer(op.path);
    const parent = at(parts.slice(0, -1)), key = parts.at(-1);
    if ((op.op === "remove" || op.op === "replace") && !(key in parent)) throw new Error(`${op.op}: no ${op.path}`);
    if (op.op === "remove") {
      if (Array.isArray(parent)) parent.splice(Number(key), 1); else delete parent[key];
      continue;
    }
    if (!["add", "replace", "copy"].includes(op.op)) throw new Error(`unknown operation ${op.op}`);
    const value = structuredClone(op.op === "copy" ? at(pointer(op.from)) : op.value);
    if (op.op !== "replace" && Array.isArray(parent)) parent.splice(key === "-" ? parent.length : Number(key), 0, value);
    else parent[Array.isArray(parent) ? Number(key) : key] = value;
  }
  return out;
}

// What a check keeps: checks passed, failures with their messages, what it skipped and why, detail lines (shown with --verbose),
// its one-line summary, and facts the README check compares with the text.
export class Tally {
  constructor(name) {
    Object.assign(this, { name, passed: 0, failures: [], skipped: [], details: [], summary: "", facts: {} });
  }
  ok(condition, message) {
    if (condition) this.passed++; else this.failures.push(message);
    return Boolean(condition);
  }
  fail(message) { this.failures.push(message); }
  skip(message) { this.skipped.push(message); }
  detail(line) { this.details.push(line); }
}
