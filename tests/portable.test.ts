// The package-root suite: what can be checked from the package alone, without installing the shop.
// Content, texts in every language, the stand-ins beside their adapters, where components are imported, the settings
// template and the files the manifest lists.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fillPage } from "../implementation/scripts/page-fill.ts";
import { positionRule } from "../implementation/scripts/position-rule.ts";
import { priceRule } from "../implementation/scripts/price-rule.ts";

const root = new URL("../", import.meta.url).pathname;
const app = join(root, "implementation");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const json = (path: string) => JSON.parse(read(path));
const LANGUAGES = ["en", "es", "fr", "de"];

function walk(directory: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(directory).sort()) {
    if ([".DS_Store", "node_modules", ".next", "generated"].includes(name)) continue;
    const full = join(directory, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(relative(root, full).split("\\").join("/"));
  }
  return out;
}

function keys(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) => keys(item, prefix ? `${prefix}.${key}` : key));
}

function at(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((node, key) => (node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), value);
}

const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)/g)].map((match) => match[1]))].sort();

test("every text area has the same keys and placeholders in every language", () => {
  const areas = readdirSync(join(app, "messages/en")).filter((name) => name.endsWith(".json"));
  assert.ok(areas.length > 0);
  for (const area of areas) {
    const english = json(`implementation/messages/en/${area}`);
    const englishKeys = keys(english).sort();
    for (const language of LANGUAGES.slice(1)) {
      const path = `implementation/messages/${language}/${area}`;
      if (!existsSync(join(root, path))) continue;
      const other = json(path);
      assert.deepEqual(keys(other).sort(), englishKeys, `${path} keys differ from English`);
      for (const key of englishKeys) {
        assert.deepEqual(placeholders(String(at(other, key))), placeholders(String(at(english, key))), `${path} ${key}: placeholders`);
      }
    }
  }
});

test("the shop's content file has what the site reads", () => {
  const shop = json("implementation/content/shop.json");
  assert.equal(shop.format, 1);
  for (const field of ["name", "email", "timeZone", "tagline", "description", "hours"]) assert.ok(shop[field], field);
  assert.ok(Intl.supportedValuesOf("timeZone").includes(shop.timeZone) || shop.timeZone === "UTC", "timeZone is an IANA zone");
  const ids = shop.hours.schedules.map((schedule: { id: string }) => schedule.id);
  assert.ok(ids.includes(shop.hours.defaultSchedule));
  for (const schedule of shop.hours.schedules) {
    assert.deepEqual(Object.keys(schedule.hours).sort(), ["0", "1", "2", "3", "4", "5", "6"]);
    for (const windows of Object.values(schedule.hours) as Array<Array<{ open: string; close: string }>>) {
      for (const window of windows) {
        assert.match(window.open, /^\d{2}:\d{2}$/);
        assert.match(window.close, /^\d{2}:\d{2}$/);
        assert.ok(window.open < window.close);
      }
    }
  }
});

test("the example content installs under examples/content/, and nothing installs into the shop's own content/", () => {
  if (!existsSync(join(root, "component.json"))) return;
  const artefacts: Array<{ source: string; destination: string }> = json("component.json").artefacts;
  const content = artefacts.filter((item) => item.source.startsWith("implementation/content/"));
  assert.ok(content.length > 0);
  for (const item of content) assert.equal(item.destination, `examples/${item.source.slice("implementation/".length)}`);
  assert.deepEqual(artefacts.filter((item) => item.destination.startsWith("content/")).map((item) => item.destination), []);
});

test("catalogue and pages are Markdown with a title, and pages exist in English", () => {
  const files = walk(join(app, "content")).filter((path) => path.endsWith(".md"));
  assert.ok(files.some((path) => path.includes("/catalogue/")));
  for (const path of files) assert.match(read(path), /^# \S/m, `${path} has no title`);
  for (const folder of ["pages", "legal"]) {
    const names = new Set(readdirSync(join(app, "content", folder)).map((name) => name.split(".")[0]));
    for (const name of names) assert.ok(existsSync(join(app, "content", folder, `${name}.en.md`)), `${folder}/${name}.en.md`);
  }
});

test("the content step refuses a price that is not in the shop's currency, naming the file and the row", () => {
  const catalogues = (options: unknown[]) => ({ en: { categories: [{ slug: "facials", items: [{ slug: "deep-facial", options }] }] } });
  const icon = "Facials/Deep Facial.md: no icon deep-facial (.png .svg .jpg .jpeg .webp) in public/images/catalogue/icons";
  const { warnings, refusal } = priceRule({
    catalogues: catalogues([]),
    warnings: [
      "Facials/Deep Facial.md: price table 1 row 2 has no price in CHF: 60 minutes | €95",
      "Facials/Deep Facial.md: no price in the price tables",
      icon,
      "Massage/Aromatherapy Massage.md: no price table under a details heading",
    ],
  }, "CHF");
  assert.deepEqual(warnings, [icon]);
  assert.deepEqual(refusal, [
    "content: no price in CHF, the shop's currency, in:",
    "  content/catalogue/Facials/Deep Facial.md, price table 1, row 2: 60 minutes | €95",
    "  content/catalogue/Massage/Aromatherapy Massage.md: no price table",
    `Write every price in CHF ("Writing the shop's content" in the web shop recipe's INSTRUCTIONS.md), then build again.`,
  ]);
  // An item left without a price is refused even when no warning names it; prices in the currency pass.
  assert.deepEqual(priceRule({ catalogues: catalogues([]), warnings: [] }, "EUR").refusal.slice(1, 2), ["  facials/deep-facial in the en catalogue: no price"]);
  assert.deepEqual(priceRule({ catalogues: catalogues([{ minutes: 60, price: 9500 }]), warnings: [icon] }, "EUR"), { warnings: [icon], refusal: [] });
  // The section the refusal points to says the rule.
  const section = read("INSTRUCTIONS.md").split("### Writing the shop's content")[1]?.split("\n### ")[0] ?? "";
  assert.match(section, /every price in the shop's currency/);
  assert.match(read("implementation/scripts/build-content.ts"), /priceRule\(built, currency\)[\s\S]*prices\.refusal\.length \|\| position\.length\) \{[\s\S]*process\.exit\(1\)/);
});

test("the content step refuses a shop that offers home visits without its map position, or a position that does not read", () => {
  const fix = `Write geo from the position answer, as {"lat": 40.4168, "lng": -3.7038} ("Writing the shop's content" in the web shop recipe's INSTRUCTIONS.md), then build again.`;
  assert.deepEqual(positionRule({}, true), ["content: the shop offers home visits, but content/shop.json has no map position:", "  geo is missing", fix]);
  assert.deepEqual(positionRule({ geo: { lat: 95, lng: 8.5 } }, true).slice(0, 2),
    ["content: the map position in content/shop.json does not read:", '  geo is {"lat":95,"lng":8.5}, not a latitude and a longitude in degrees']);
  assert.equal(positionRule({ geo: { lat: "47.3769", lng: 8.5417 } }, true).length, 3);
  assert.equal(positionRule({ geo: null }, true).length, 3);
  // Without home visits a position that does not read is refused too, since the pages' structured data carries it.
  assert.equal(positionRule({ geo: { lat: 40.4, lng: 200 } }, false).length, 3);
  // A position passes, and a shop without home visits needs none.
  assert.deepEqual(positionRule({ geo: { lat: 47.3769, lng: 8.5417 } }, true), []);
  assert.deepEqual(positionRule({ geo: { lat: 47.3769, lng: 8.5417 } }, false), []);
  assert.deepEqual(positionRule({}, false), []);
  // The section the refusal points to says where geo comes from, and the build stops at the refusal.
  const section = read("INSTRUCTIONS.md").split("### Writing the shop's content")[1]?.split("\n### ")[0] ?? "";
  assert.match(section, /`geo` from `position`/);
  assert.match(read("implementation/scripts/build-content.ts"), /positionRule\(shop, settings\.homeVisits && existsSync\(join\(root, 'components', 'home-visits'\)\)\)/);
});

test("a page's line whose shop detail is empty is left out, with a heading left empty, so no page shows an empty contact detail", () => {
  const full = { name: "Example Studio", legalName: "Example Studio Ltd", email: "hello@example.com", phone: "+34 600 000 000", address: "Calle Ejemplo 1, 28001 Madrid" };
  const empty = { ...full, email: "", phone: " ", address: "" };
  const page = "# About\n\n%shop.name% is a studio.\n\n## Visit us\n\n- Address: %shop.address%\n- Email: %shop.email%\n\n## Hours\n\nTuesday to Saturday.";
  assert.equal(fillPage(page, full, "about.en.md"),
    "# About\n\nExample Studio is a studio.\n\n## Visit us\n\n- Address: Calle Ejemplo 1, 28001 Madrid\n- Email: hello@example.com\n\n## Hours\n\nTuesday to Saturday.");
  assert.equal(fillPage(page, empty, "about.en.md"), "# About\n\nExample Studio is a studio.\n\n\n\n## Hours\n\nTuesday to Saturday.");
  assert.equal(fillPage("# Contact\n\n## Write\n\n%shop.email%\n\n## Call\n\n%shop.phone%\n", empty, "x.md"), "# Contact\n\n\n\n\n");
  assert.throws(() => fillPage("%shop.fax%", full, "x.md"), /x\.md: unknown placeholder %shop\.fax%/);
  // Every example page, with no email, phone or address: no line keeps the punctuation an empty detail would leave.
  for (const path of walk(join(app, "content")).filter((file) => /\/(pages|legal)\/[^/]+\.md$/.test(file))) {
    const text = fillPage(read(path), empty, path);
    assert.doesNotMatch(text, /\s[.,](\s|$)|\(\s*[,)]|[:,]\s*[.,)]|:\s*$/m, path);
    assert.equal(fillPage(read(path), full, path).split("\n").length, read(path).split("\n").length, `${path} keeps every line with every detail`);
  }
  assert.match(read("implementation/scripts/build-content.ts"), /fillPage\(readFileSync\(join\(directory, file\), 'utf8'\), details, `\$\{folder\}\/\$\{file\}`\)/);
});

test("components are imported only by the feature adapters and the build files", () => {
  const allowed = /^implementation\/(src\/features\/|scripts\/|next\.config\.mjs$|tailwind\.config\.ts$|apple\/generate-project\.ts$|android\/generate-project\.ts$)/;
  for (const path of walk(app).filter((path) => /\.(ts|tsx|mjs)$/.test(path))) {
    const text = read(path);
    if (/from ['"][./]*components\//.test(text)) assert.match(path, allowed, `${path} imports a component directly`);
  }
});

test("every stand-in exports what its adapter exports", () => {
  const exported = (text: string) =>
    [...text.matchAll(/^export (?:async )?(?:const|function|type|interface|class) ([A-Za-z_$][\w$]*)/gm)].map((match) => match[1]).sort();
  const standIns = walk(join(root, "stand-ins"));
  assert.ok(standIns.length > 0);
  for (const path of standIns) {
    const adapter = `implementation/${path.slice("stand-ins/".length)}`;
    assert.ok(existsSync(join(root, adapter)), `${path} stands in for ${adapter}, which is missing`);
    const missing = exported(read(adapter)).filter((name) => !exported(read(path)).includes(name));
    assert.deepEqual(missing, [], `${path} lacks ${missing.join(", ")}`);
    assert.doesNotMatch(read(path), /from ['"][./]*components\//, `${path} imports a component`);
  }
});

test("the settings template names only the application's settings, each inside quotes", () => {
  const text = read("implementation/src/settings.ts");
  const names = [...text.matchAll(/"\{\{([A-Za-z][\w.-]*)\}\}"/g)].map((match) => match[1]).sort();
  assert.deepEqual(names, ["booking", "defaultLanguage", "giftCards", "homeVisits", "live", "memberPricing", "promotions", "siteAddress"]);
  assert.equal([...text.matchAll(/\{\{/g)].length, names.length);
});

test("no em dash in any text the shop shows", () => {
  for (const path of walk(app).filter((path) => /\.(json|md|tsx?|css)$/.test(path))) {
    assert.ok(!read(path).includes("\u2014"), `${path} contains an em dash`);
  }
});

test("the manifest lists every packaged file and every listed file exists", () => {
  if (!existsSync(join(root, "component.json"))) return;
  const manifest = json("component.json");
  const listed = new Set(manifest.files.map((item: { path: string }) => item.path));
  for (const path of listed) assert.ok(existsSync(join(root, path as string)), `listed but missing: ${path}`);
  const packaged = walk(root).filter((path) => !/^(authoring|scripts|proof|upstream|\.git|\.opencode)\//.test(path) &&
    !["component.json", "AGENTS.md", ".gitignore", ".gitattributes", "library.json"].includes(path));
  for (const path of packaged) assert.ok(listed.has(path), `on disk but not listed: ${path}`);
});
