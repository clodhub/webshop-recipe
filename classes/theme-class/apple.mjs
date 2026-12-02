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
const swiftString = value => {
  if (typeof value !== "string") return JSON.stringify(value);
  return '"' + [...value].map(character => {
    if (character === "\\") return "\\\\";
    if (character === '"') return '\\"';
    const scalar = character.codePointAt(0);
    return scalar < 32 || scalar === 127 ? `\\u{${scalar.toString(16)}}` : character;
  }).join("") + '"';
};
const lines = [];
let serial = 0;
const emit = line => lines.push(line);
for (const text of ["literal \\u0041", "\\(not interpolation)", "\b\f\0", "é e\u0301 中 😀"]) {
  emit(`precondition(Array(${swiftString(text)}.utf8) == ${JSON.stringify([...Buffer.from(text, "utf8")])} as [UInt8]); checks += 1`);
}
function values(expression, expected, key = "") {
  if (expected === null) {
    emit(`if let _ = ${expression} { fatalError("Expected no ${key}") }; checks += 1`);
  } else if (typeof expected === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(expected)) {
    emit(`checkColour(${expression}, ${swiftString(expected)})`);
  } else if (typeof expected === "string" || typeof expected === "boolean") {
    emit(`precondition(${expression} == ${swiftString(expected)}, ${swiftString(expression)}); checks += 1`);
  } else if (typeof expected === "number") {
    emit(`precondition(Double(${expression}) == ${JSON.stringify(expected)}, ${swiftString(expression)}); checks += 1`);
  } else if (Array.isArray(expected)) {
    if (key === "axes") {
      const local = `axes${serial++}`;
      emit(`if let ${local} = ${expression} {`);
      values(local, expected);
      emit('} else { fatalError("Missing font axes") }');
    } else {
      emit(`precondition(${expression}.count == ${expected.length}); checks += 1`);
      expected.forEach((value, index) => values(`${expression}[${index}]`, value));
    }
  } else if (key === "extra") {
    emit(`precondition(Set(${expression}.keys) == Set(${JSON.stringify(Object.keys(expected))} as [String])); checks += 1`);
    for (const [name, value] of Object.entries(expected)) values(`${expression}[${swiftString(name)}]!`, value);
  } else {
    for (const [name, value] of Object.entries(expected)) values(`${expression}.${name}`, value, name);
  }
}
emit("let current = ThemeTokens.current");
values("current", current);
for (const delta of [-1, 1]) {
  const expected = reference.hexOf(reference.adjustLightness("#282828", delta));
  emit(`checkColour(adjustLightness(ThemeColour(hex: "#282828")!, ${delta}.0), ${swiftString(expected)})`);
}
emit('checkColour(withLightness(ThemeColour(hex: "#282828")!, 0), "#000000")');
emit('checkColour(withLightness(ThemeColour(hex: "#282828")!, 1), "#ffffff")');
for (const primaryColour of [null, "", "none", "{{primaryColour}}", "hex C9A84C", "#000000", "#ffffff", "#2f7f86", "bad"]) {
  let expected, failure;
  try { expected = reference.resolveChecked(file, { primaryColour }); }
  catch (error) { failure = { name: error.name, code: error.code, data: error.data }; }
  emit("do {");
  emit(`let resolved = try ThemeTokens.resolved(primaryColour: ${primaryColour === null ? "nil" : swiftString(primaryColour)})`);
  if (failure) emit('fatalError("Accepted an invalid primary colour")');
  else values("resolved", expected);
  emit("} catch let error {");
  if (!failure) emit('fatalError("Refused a valid primary colour: \\(error)")');
  else {
    emit(`precondition(error.name == ${swiftString(failure.name)} && error.code == ${failure.code}); checks += 2`);
    if (failure.code === 2) {
      emit(`guard case .invalidColour(let value) = error else { fatalError("Wrong error") }`);
      emit(`precondition(value == ${swiftString(failure.data)}); checks += 1`);
    } else {
      emit('guard case .unreadableTheme(let pairs) = error else { fatalError("Wrong error") }');
      values("pairs", failure.data);
    }
  }
  emit("}");
}
for (const item of fixtures.settings) {
  emit("do {");
  emit(`let colour = try ThemeColour.setting(${swiftString(item.value)})`);
  if (item.expected.error) emit('fatalError("Accepted an invalid setting")');
  else if (item.expected.result === null) emit('if let _ = colour { fatalError("Expected absent colour") }; checks += 1');
  else emit(`checkColour(colour!, ${swiftString(item.expected.result)})`);
  emit("} catch let error {");
  if (!item.expected.error) emit('fatalError("Refused a valid setting")');
  else {
    emit('guard case .invalidColour(let value) = error else { fatalError("Wrong setting error") }');
    emit(`precondition(error.name == "InvalidColour" && error.code == 2 && value == ${swiftString(item.value)}); checks += 3`);
  }
  emit("}");
}
const fontPaths = [];
for (const asset of candidate.fontFiles(current, "apple")) {
  for (const record of [asset, asset.licence]) {
    const path = source(record.source.replace(/^components\/[^/]+\//, ""));
    assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"), record.digest);
  }
  fontPaths.push(source(asset.source.replace(/^components\/[^/]+\//, "")));
}
for (const path of new Set(fontPaths)) {
  emit(`precondition(CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: ${swiftString(path)}) as CFURL, .process, nil)); checks += 1`);
}
for (const [step, value] of Object.entries(current.type)) {
  const record = current.fonts.find(record => record.family === current.font[value.family][0]);
  const selected = record?.files.find(file => file.platforms.includes("apple") && value.weight >= file.weight.min && value.weight <= file.weight.max);
  for (const compact of [false, true]) {
    emit("do {");
    emit(`let font = ThemeFonts.platformFont(.${step}, compact: ${compact})`);
    emit(`precondition(CTFontGetSize(font) == ${(compact ? value.compactSize : value.size) * 16}); checks += 1`);
    if (selected) {
      emit(`precondition((CTFontCopyFamilyName(font) as String) == ${swiftString(record.family)}); checks += 1`);
      const axis = selected.axes?.find(axis => axis.tag === "wght");
      if (axis) {
        const tag = [...axis.tag].reduce((value, character) => (value * 256) + character.charCodeAt(0), 0);
        emit("let axes = CTFontCopyVariation(font) as! [NSNumber: NSNumber]");
        emit(`precondition((axes[NSNumber(value: ${tag})]?.doubleValue ?? ${axis.default}) == ${value.weight}); checks += 1`);
      } else {
        emit(`precondition((CTFontCopyPostScriptName(font) as String) == ${swiftString(selected.postScriptName)}); checks += 1`);
      }
    }
    emit("}");
  }
}
const main = `
import Foundation
import CoreText
if CommandLine.arguments.count == 3 && CommandLine.arguments[1] == "--invalid-delta" {
    _ = adjustLightness(ThemeColour(hex: "#282828")!, Double(CommandLine.arguments[2])!)
    exit(0)
}
var checks = 0
func checkColour(_ actual: ThemeColour, _ text: String) {
    let expected = ThemeColour(hex: text)!
    precondition(actual.red == expected.red && actual.green == expected.green &&
        actual.blue == expected.blue && actual.alpha == expected.alpha, "Colour \\(text)")
    checks += 4
}
let book = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))) as! [String: Any]
for item in book["colours"] as! [[String: Any]] {
    let first = ThemeColour(hex: item["first"] as! String)!, second = ThemeColour(hex: item["second"] as! String)!
    let third = ThemeColour(hex: item["third"] as! String)!
    checkColour(colourOver(first, second), item["over"] as! String)
    checkColour(colourMix(second, third, item["amount"] as! Double), item["mix"] as! String)
    checkColour(adjustLightness(second, item["delta"] as! Double), item["adjust"] as! String)
    checkColour(withLightness(second, item["lightness"] as! Double), item["with"] as! String)
    precondition(contrastRatio(first, second) == item["contrast"] as! Double); checks += 1
    checkColour(moreReadable(first, third, second), item["moreReadable"] as! String)
}
${lines.join("\n")}
print("\\(checks) independent Apple theme assertions passed")
`;
const prefix = `components/${manifest.identity.name.slice(manifest.identity.name.lastIndexOf("/") + 1)}/`;
const modules = JSON.parse(process.env.CLOD_MODULE_MAP);
const files = Object.keys(modules).filter(path => path.startsWith(prefix + "apple/Sources/") && path.endsWith(".swift"))
  .sort().map(path => source(path.slice(prefix.length)));
assert.ok(files.length > 0);
const directory = mkdtempSync(join(tmpdir(), "shared-theme-apple-"));
try {
  const entry = join(directory, "main.swift"), data = join(directory, "fixtures.json"), executable = join(directory, "check");
  writeFileSync(entry, main);
  writeFileSync(data, JSON.stringify(fixtures));
  const built = spawnSync("swiftc", [...files, entry, "-module-cache-path", join(directory, "modules"), "-o", executable],
    { encoding: "utf8", timeout: 120000 });
  assert.equal(built.status, 0, built.stdout + built.stderr);
  const checked = spawnSync(executable, [data], { encoding: "utf8", timeout: 30000 });
  assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  process.stdout.write(checked.stdout);
  for (const delta of ["-1.0000000000000002", "1.0000000000000002", "-inf", "inf", "nan"]) {
    const refused = spawnSync(executable, ["--invalid-delta", delta], {
      encoding: "utf8", timeout: 30000, env: { ...process.env, SWIFT_BACKTRACE: "enable=no" },
    });
    assert.equal(refused.error, undefined);
    assert.ok(["SIGILL", "SIGTRAP", "SIGABRT"].includes(refused.signal), "Accepted invalid delta " + delta);
  }
  process.stdout.write("5 native adjustment range refusals passed\n");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
