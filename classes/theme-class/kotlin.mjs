import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { assert, load, manifest, source } from "./runtime.mjs";
import * as reference from "./reference.mjs";

const candidate = await load("server/index.ts");
const file = candidate.tokenFile();
const current = reference.resolveChecked(file, candidate.installedSettings());
const fixtures = JSON.parse(readFileSync(new URL("./fixtures/shared.json", import.meta.url), "utf8"));
const string = value => value === null ? "null" : '"' + [...value].map(character => {
  if (character === "\\") return "\\\\";
  if (character === '"') return '\\"';
  if (character === "$") return "\\$";
  const scalar = character.codePointAt(0);
  return scalar < 32 || scalar === 127 ? `\\u${scalar.toString(16).padStart(4, "0")}` : character;
}).join("") + '"';
const groups = [];
let lines = [], serial = 0;
const emit = line => lines.push(line);
function group(body) {
  lines = [];
  body();
  groups.push(`fun check${groups.length}() {\n${lines.join("\n")}\n}`);
}
function values(expression, expected, key = "") {
  if (expected === null) {
    emit(`expect(${expression} == null, ${string(expression)})`);
  } else if (typeof expected === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(expected)) {
    emit(`checkColour(${expression}, ${string(expected)})`);
  } else if (typeof expected === "string" || typeof expected === "boolean") {
    emit(`expect(${expression} == ${typeof expected === "string" ? string(expected) : expected}, ${string(expression)})`);
  } else if (typeof expected === "number") {
    emit(`checkNumber(${expression}, ${expected}, ${string(expression)})`);
  } else if (Array.isArray(expected)) {
    if (key === "axes") {
      const local = `axes${serial++}`;
      emit(`val ${local} = requireNotNull(${expression})`);
      values(local, expected);
    } else {
      emit(`expect(${expression}.size == ${expected.length}, ${string(expression)})`);
      expected.forEach((value, index) => values(`${expression}[${index}]`, value));
    }
  } else if (key === "extra") {
    const keys = Object.keys(expected);
    emit(`expect(${expression}.keys == setOf<String>(${keys.map(string).join(",")}), ${string(expression)})`);
    for (const [name, value] of Object.entries(expected)) values(`${expression}.getValue(${string(name)})`, value);
  } else {
    for (const [name, value] of Object.entries(expected)) values(`${expression}.${name}`, value, name);
  }
}
group(() => {
  for (const text of ["literal \\u0041", "\\(not interpolation)", "$notInterpolation", "\b\f\0", "é e\u0301 中 😀"]) {
    emit(`expect(${string(text)}.encodeToByteArray().map { it.toInt() and 255 } == listOf(${[...Buffer.from(text, "utf8")]}), "String bytes")`);
  }
});
group(() => {
  emit("val current = ThemeTokens.current");
  values("current", current);
});
for (const primaryColour of [null, "", "none", "{{primaryColour}}", "hex C9A84C", "#000000", "#ffffff", "#2f7f86", "bad"]) {
  let expected, failure;
  try { expected = reference.resolveChecked(file, { primaryColour }); }
  catch (error) { failure = { name: error.name, code: error.code, data: error.data }; }
  group(() => {
    emit("try {");
    emit(`val resolved = ThemeTokens.resolved(primaryColour = ${string(primaryColour)})`);
    if (failure) emit('error("Accepted an invalid primary colour")');
    else values("resolved", expected);
    emit("} catch (exception: ThemeException) {");
    if (!failure) emit('error("Refused a valid primary colour: $exception")');
    else {
      emit(`expect(exception.error.name == ${string(failure.name)} && exception.error.code == ${failure.code}, "Primary colour refusal")`);
      if (failure.code === 2) {
        emit("val invalid = exception.error as ThemeError.InvalidColour");
        emit(`expect(invalid.value == ${string(failure.data)}, "Invalid value")`);
      } else {
        emit("val invalid = exception.error as ThemeError.UnreadableTheme");
        values("invalid.pairs", failure.data);
      }
    }
    emit("}");
  });
}
for (const [offset] of fixtures.settings.entries()) {
  const item = fixtures.settings[offset];
  group(() => {
    emit("try {");
    emit(`val colour = parseColourSetting(${string(item.value)})`);
    if (item.expected.error) emit('error("Accepted an invalid setting")');
    else if (item.expected.result === null) emit('expect(colour == null, "Absent setting")');
    else emit(`checkColour(requireNotNull(colour), ${string(item.expected.result)})`);
    emit("} catch (exception: ThemeException) {");
    if (!item.expected.error) emit('error("Refused a valid setting")');
    else {
      emit("val invalid = exception.error as ThemeError.InvalidColour");
      emit(`expect(invalid.name == "InvalidColour" && invalid.code == 2 && invalid.value == ${string(item.value)}, "Setting refusal")`);
    }
    emit("}");
  });
}
group(() => {
  const palette = reference.shellPalette(current).numbers;
  const panel = reference.over(current.colour.surface.default, current.colour.surface.base);
  const error = reference.over(current.colour.status.error, panel);
  const argb = colour => ((255 << 24) | (colour.r << 16) | (colour.g << 8) | colour.b) >>> 0;
  palette.error = argb(error);
  palette.onError = argb(reference.moreReadable("#ffffff", "#000000", error));
  emit("val palette = ThemeTokens.current.shellPalette()");
  emit(`expect(palette.dark == ${current.scheme === "dark"}, "Palette scheme")`);
  for (const [key, number] of Object.entries(palette)) emit(`expect(palette.${key} == ${number}L, "Palette ${key}")`);
});
let fontChecks = 0;
for (const asset of candidate.fontFiles(current, "android")) {
  for (const record of [asset, asset.licence]) {
    const path = source(record.source.replace(/^components\/[^/]+\//, ""));
    assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"), record.digest);
    fontChecks++;
  }
}
group(() => {
  for (const delta of [-1, 1]) {
    const expected = reference.hexOf(reference.adjustLightness("#282828", delta));
    emit(`checkColour(adjustLightness(parseColour("#282828")!!, ${delta}.0), ${string(expected)})`);
  }
  emit('checkColour(withLightness(parseColour("#282828")!!, 0.0), "#000000")');
  emit('checkColour(withLightness(parseColour("#282828")!!, 1.0), "#ffffff")');
  for (const delta of ["-1.0000000000000002", "1.0000000000000002", "Double.NEGATIVE_INFINITY", "Double.POSITIVE_INFINITY", "Double.NaN"]) {
    emit("run {");
    emit("var refused = false");
    emit(`try { adjustLightness(parseColour("#282828")!!, ${delta}) }`);
    emit("catch (exception: IllegalArgumentException) { refused = true }");
    emit(`expect(refused, ${string("Accepted invalid delta " + delta)})`);
    emit("}");
  }
});
const main = `
import com.clodhub.theme.*
import java.io.File
var checks = 0
fun expect(condition: Boolean, label: String) { check(condition) { label }; checks++ }
fun checkNumber(actual: Number, expected: Number, label: String) {
    expect(if (actual is Float) actual == expected.toFloat() else actual.toDouble() == expected.toDouble(), label)
}
fun checkColour(actual: Long, text: String) { expect(actual == parseColour(text), "Colour $text") }
${groups.join("\n")}
fun main(args: Array<String>) {
    File(args[0]).forEachLine { line ->
        val row = line.split("\\t")
        val first = parseColour(row[0])!!; val second = parseColour(row[1])!!; val third = parseColour(row[2])!!
        checkColour(colourOver(first, second), row[6])
        checkColour(colourMix(second, third, row[3].toDouble()), row[7])
        checkColour(adjustLightness(second, row[4].toDouble()), row[8])
        checkColour(withLightness(second, row[5].toDouble()), row[9])
        expect(contrastRatio(first, second) == row[10].toDouble(), "Contrast")
        checkColour(moreReadable(first, third, second), row[11])
    }
    ${groups.map((_, index) => `check${index}()`).join("\n    ")}
    println("$checks independent Kotlin theme assertions passed")
}
`;
const prefix = `components/${manifest.identity.name.slice(manifest.identity.name.lastIndexOf("/") + 1)}/`;
const modules = JSON.parse(process.env.CLOD_MODULE_MAP);
const paths = Object.keys(modules).filter(path => path.startsWith(prefix + "android/src/") && path.endsWith(".kt"))
  .sort().map(path => source(path.slice(prefix.length)));
const files = paths.filter(path => !/^\s*import\s+(?:android|androidx)\./m.test(readFileSync(path, "utf8")));
assert.ok(files.length > 0, "Missing portable Kotlin theme sources");
const directory = mkdtempSync(join(tmpdir(), "shared-theme-kotlin-"));
try {
  const entry = join(directory, "Main.kt"), data = join(directory, "colours.tsv"), archive = join(directory, "check.jar");
  writeFileSync(entry, main);
  writeFileSync(data, fixtures.colours.map(item => [
    item.first, item.second, item.third, item.amount, item.delta, item.lightness,
    item.over, item.mix, item.adjust, item.with, item.contrast, item.moreReadable,
  ].join("\t")).join("\n") + "\n");
  const built = spawnSync("kotlinc", [...files, entry, "-include-runtime", "-d", archive],
    { encoding: "utf8", timeout: 120000 });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const checked = spawnSync("java", ["-jar", archive, data], { encoding: "utf8", timeout: 30000 });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  process.stdout.write(checked.stdout);
  process.stdout.write(`${fontChecks} Android font/licence byte checks passed; Android drawing adapters are separate\n`);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
