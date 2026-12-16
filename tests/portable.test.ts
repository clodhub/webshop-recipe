// The package-root suite: what can be checked from the package alone, without installing the shop.
// Content, texts in every language, the stand-ins beside their adapters, where components are imported, the settings
// template and the files the manifest lists.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fillPage } from "../implementation/scripts/page-fill.ts";
import { CLIENTS, clientsOf } from "../implementation/tests/e2e-shop.ts";
import { imageMarked, placeholderFiles, placeholderImages, placeholderRule } from "../implementation/scripts/placeholder-rule.ts";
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
    if (directory === root && ["authoring", "scripts", "proof", "upstream", ".git", ".opencode"].includes(name)) continue;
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

test("the example content and its images install under examples/, and nothing installs into the shop's own content/ or public/images/", () => {
  if (!existsSync(join(root, "component.json"))) return;
  const artefacts: Array<{ source: string; destination: string }> = json("component.json").artefacts;
  for (const folder of ["content/", "public/images/"]) {
    const examples = artefacts.filter((item) => item.source.startsWith(`implementation/${folder}`));
    assert.ok(examples.length > 0, folder);
    for (const item of examples) assert.equal(item.destination, `examples/${item.source.slice("implementation/".length)}`);
    assert.deepEqual(artefacts.filter((item) => item.destination.startsWith(folder)).map((item) => item.destination), []);
  }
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
  const catalogues = (options: unknown[]) => ({ en: { categories: [{ slug: "example-category-2", items: [{ slug: "example-service-4", options }] }] } });
  const icon = "Example category 2/Example service 4.md: no icon example-service-4 (.png .svg .jpg .jpeg .webp) in public/images/catalogue/icons";
  const { warnings, refusal } = priceRule({
    catalogues: catalogues([]),
    warnings: [
      "Example category 2/Example service 4.md: price table 1 row 2 has no price in CHF: 60 minutes | €95",
      "Example category 2/Example service 4.md: no price in the price tables",
      icon,
      "Example category 1/Example service 3.md: no price table",
    ],
  }, "CHF");
  assert.deepEqual(warnings, [icon]);
  assert.deepEqual(refusal, [
    "content: no price in CHF, the shop's currency, in:",
    "  content/catalogue/Example category 2/Example service 4.md, price table 1, row 2: 60 minutes | €95",
    "  content/catalogue/Example category 1/Example service 3.md: no price table",
    `Write every price in CHF ("Writing the shop's content" in the web shop recipe's INSTRUCTIONS.md), then build again.`,
  ]);
  // An item left without a price is refused even when no warning names it; prices in the currency pass.
  assert.deepEqual(priceRule({ catalogues: catalogues([]), warnings: [] }, "EUR").refusal.slice(1, 2), ["  example-category-2/example-service-4 in the en catalogue: no price"]);
  assert.deepEqual(priceRule({ catalogues: catalogues([{ minutes: 60, price: 9500 }]), warnings: [icon] }, "EUR"), { warnings: [icon], refusal: [] });
  // The section the refusal points to says the rule.
  const section = read("INSTRUCTIONS.md").split("### Writing the shop's content")[1]?.split("\n### ")[0] ?? "";
  assert.match(section, /every price in the shop's currency/);
  assert.match(read("implementation/scripts/build-content.ts"), /priceRule\(built, currency\)[\s\S]*prices\.refusal\.length \|\| position\.length[^)]*\) \{[\s\S]*process\.exit\(1\)/);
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

// A PNG without its text chunks: the shop's own image in place of an example one.
function withoutText(png: Buffer): Buffer {
  const parts = [png.subarray(0, 8)];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) !== "tEXt") parts.push(png.subarray(at, at + 12 + length));
    at += 12 + length;
  }
  return Buffer.concat(parts);
}

test("every example file carries its placeholder marker: a comment line in Markdown, a field in JSON, a text chunk in each image", () => {
  const files = walk(join(app, "content"));
  assert.ok(files.length > 0);
  for (const path of files) {
    if (path.endsWith(".md")) assert.match(read(path), /^<!-- placeholder: /, path);
    else if (path.endsWith(".json")) assert.ok(Object.hasOwn(json(path), "_placeholder"), path);
    else assert.fail(`${path}: not Markdown or JSON`);
  }
  const images = walk(join(app, "public/images"));
  assert.ok(images.length >= 12);
  for (const path of images) assert.ok(path.endsWith(".png") && imageMarked(join(root, path)), path);
});

test("a live shop refuses example text and example images it would show, and accepts them once replaced", () => {
  const shopRoot = mkdtempSync(join(tmpdir(), "webshop-placeholders-"));
  const put = (path: string, text: string | Buffer) => {
    mkdirSync(dirname(join(shopRoot, path)), { recursive: true });
    writeFileSync(join(shopRoot, path), text);
  };
  try {
    cpSync(join(app, "content"), join(shopRoot, "content"), { recursive: true });
    const hero = readFileSync(join(app, "public/images/example/hero.png"));
    put("public/images/example/hero.png", hero);
    put("public/images/catalogue/items/example-service-1/image.png", readFileSync(join(app, "public/images/catalogue/items/example-service-1/image.png")));
    const languages = { languages: ["en", "fr"], fileLanguage: "en", defaultLanguage: "en" };
    const images = ["/images/example/hero.png", "/images/catalogue/items/example-service-1/image.png", "https://cdn.example.com/a.png", null];
    // Every file the shop reads in its languages is still the example; a Spanish or German file is not read.
    const found = placeholderFiles(shopRoot, languages);
    assert.ok(found.includes("content/shop.json") && found.includes("content/catalogue/categories.json"));
    assert.ok(found.includes("content/catalogue/Example category 1/Example service 1.fr.md"));
    assert.ok(found.includes("content/legal/privacy.fr.md") && found.includes("content/pages/about.en.md"));
    assert.equal(found.some((path) => /\.(es|de)\.md$/.test(path)), false);
    assert.deepEqual(placeholderImages(shopRoot, images), ["public/images/catalogue/items/example-service-1/image.png", "public/images/example/hero.png"]);
    const refusal = placeholderRule(found, placeholderImages(shopRoot, images));
    assert.equal(refusal[0], "content: the shop is live, and these files are still the recipe's example content:");
    assert.ok(refusal.includes("  content/shop.json") && refusal.includes("  public/images/example/hero.png (an example image)"));
    assert.match(refusal.at(-1) as string, /"Writing the shop's content" in the web shop recipe's INSTRUCTIONS\.md/);

    // The shop's own text, with every marker gone: only the images are left to refuse.
    for (const path of found) {
      const full = join(shopRoot, path);
      if (path.endsWith(".json")) {
        const { _placeholder, ...rest } = JSON.parse(readFileSync(full, "utf8"));
        writeFileSync(full, JSON.stringify(rest));
      } else writeFileSync(full, readFileSync(full, "utf8").replace(/^<!-- placeholder: [^\n]*\n/, ""));
    }
    assert.deepEqual(placeholderFiles(shopRoot, languages), []);
    assert.deepEqual(placeholderRule([], placeholderImages(shopRoot, images)).slice(1, -1),
      ["  public/images/catalogue/items/example-service-1/image.png (an example image)", "  public/images/example/hero.png (an example image)"]);
    // A page in a language the shop does not offer counts only when the shop falls back to it.
    put("content/legal/returns.es.md", "<!-- placeholder: example -->\n# Devoluciones\n");
    assert.deepEqual(placeholderFiles(shopRoot, languages), ["content/legal/returns.es.md"]);
    rmSync(join(shopRoot, "content/legal/returns.es.md"));

    // The shop's own images in place of the examples: nothing is refused.
    put("public/images/example/hero.png", withoutText(hero));
    put("public/images/catalogue/items/example-service-1/image.png", withoutText(hero));
    assert.equal(imageMarked(join(shopRoot, "public/images/example/hero.png")), false);
    assert.deepEqual(placeholderRule(placeholderFiles(shopRoot, languages), placeholderImages(shopRoot, images)), []);
  } finally {
    rmSync(shopRoot, { recursive: true, force: true });
  }
  // The content step applies the rule to a live shop only, with the images its content refers to, and stops at a refusal.
  const step = read("implementation/scripts/build-content.ts");
  assert.match(step, /const placeholders = settings\.live \? placeholderRule\(examples, exampleImages\) : \[\];/);
  assert.match(step, /placeholderImages\(root, \[shop\.images\?\.logo, shop\.images\?\.hero, [\s\S]*item\.image, item\.icon/);
  assert.match(step, /\|\| placeholders\.length\) \{[\s\S]*process\.exit\(1\)/);
  const section = read("INSTRUCTIONS.md").split("### Writing the shop's content")[1]?.split("\n### ")[0] ?? "";
  assert.match(section, /placeholder/);
});

test("a page's line whose shop detail is empty is left out, with a heading left empty, so no page shows an empty contact detail", () => {
  const full = { name: "Example Shop", legalName: "Example Shop Ltd", email: "hello@example.com", phone: "+1 202 555 0123", address: "1 Example Street, Example Town 00000" };
  const empty = { ...full, email: "", phone: " ", address: "" };
  const page = "# About\n\n%shop.name% is a shop.\n\n## Visit us\n\n- Address: %shop.address%\n- Email: %shop.email%\n\n## Hours\n\nTuesday to Saturday.";
  assert.equal(fillPage(page, full, "about.en.md"),
    "# About\n\nExample Shop is a shop.\n\n## Visit us\n\n- Address: 1 Example Street, Example Town 00000\n- Email: hello@example.com\n\n## Hours\n\nTuesday to Saturday.");
  assert.equal(fillPage(page, empty, "about.en.md"), "# About\n\nExample Shop is a shop.\n\n\n\n## Hours\n\nTuesday to Saturday.");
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
  assert.deepEqual(names, ["booking", "defaultLanguage", "giftCards", "homeVisitFee", "homeVisitRadiusKm", "homeVisits", "live", "memberPricing", "promotions", "siteAddress"]);
  assert.equal([...text.matchAll(/\{\{/g)].length, names.length);
});

test("no em dash in any text the shop shows", () => {
  for (const path of walk(app).filter((path) => /\.(json|md|tsx?|css)$/.test(path))) {
    assert.ok(!read(path).includes("\u2014"), `${path} contains an em dash`);
  }
});

test("each end-to-end file has client addresses of its own: no two rows of CLIENTS overlap, and no file writes one itself", () => {
  const files = readdirSync(join(app, "tests")).filter((name) => name.endsWith(".e2e.test.ts")).map((name) => name.slice(0, -".e2e.test.ts".length)).sort();
  assert.deepEqual(Object.keys(CLIENTS).sort(), files, "one row of CLIENTS (implementation/tests/e2e-shop.ts) for each end-to-end file");
  const ipv4 = (address: string) => address.split(".").reduce((value, octet) => value * 256n + BigInt(octet), 0n);
  const ipv6 = (address: string) => {
    const [head, tail] = address.split("::").map((part) => (part ? part.split(":") : []));
    const groups = tail === undefined ? head : [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail];
    return groups.reduce((value, group) => value * 65536n + BigInt(`0x${group}`), 0n);
  };
  const block = (cidr: string, bits: number, parse: (address: string) => bigint): [bigint, bigint] => {
    const [address, length] = cidr.split("/");
    const size = 1n << BigInt(bits - Number(length));
    const start = parse(address);
    assert.equal(start % size, 0n, `${cidr} is not the start of its block`);
    return [start, start + size - 1n];
  };
  const inside = (value: bigint, [low, high]: [bigint, bigint]) => low <= value && value <= high;
  const rows = Object.entries(CLIENTS).map(([file, row]) => ({ file, row, v4: block(row.ipv4, 32, ipv4), v6: block(row.ipv6, 128, ipv6) }));
  for (const [index, one] of rows.entries()) {
    for (const other of rows.slice(index + 1)) {
      for (const kind of ["v4", "v6"] as const) {
        assert.ok(one[kind][1] < other[kind][0] || other[kind][1] < one[kind][0], `${one.file} and ${other.file}: their ${kind} ranges overlap`);
      }
      assert.ok(!one.row.name.startsWith(other.row.name) && !other.row.name.startsWith(one.row.name), `${one.file} and ${other.file}: their name prefixes overlap`);
    }
    const clients = clientsOf(one.file);
    for (let draw = 0; draw < 300; draw++) assert.ok(inside(ipv4(clients.next()), one.v4), `${one.file}: an ordinary client outside ${one.row.ipv4}`);
    const fresh = [...Array.from({ length: 100 }, () => clients.fresh()), ...Array.from({ length: 20 }, () => `${clients.network()}::1`)];
    for (const address of fresh) assert.ok(inside(ipv6(address), one.v6), `${one.file}: ${address} is outside ${one.row.ipv6}`);
    assert.equal(new Set(fresh.map((address) => address.split("::")[0])).size, fresh.length, `${one.file}: a /64 drawn twice`);
    assert.ok(clients.named("guessing").startsWith(one.row.name), `${one.file}: a named client without its prefix`);
  }
  // A client header in quotes, an IPv4 address other than this machine's or a piece of one, an IPv6 documentation or mapped
  // address, or a client named by hand.
  const written = [/['"`](x-forwarded-for|x-real-ip|x-nf-client-connection-ip)['"`]/i, /\b(?!127\.)\d{1,3}(\.\d{1,3}){3}\b/, /\b\d{1,3}(\.\d{1,3}){1,2}\.\$\{/,
    /2001:db8|::ffff:/i, /guessing-/];
  for (const file of files) {
    const text = read(`implementation/tests/${file}.e2e.test.ts`);
    for (const pattern of written) assert.doesNotMatch(text, pattern, `${file}.e2e.test.ts writes a client address of its own: take it from clientsOf('${file}')`);
    const taken = [...text.matchAll(/clientsOf\(['"]([^'"]+)['"]\)/g)].map((match) => match[1]);
    assert.ok(taken.every((name) => name === file), `${file}.e2e.test.ts takes another file's clients: ${taken.join(", ")}`);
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
