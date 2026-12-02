# Web shop recipe: design

The contract every builder works to. Package `pkg:clod/com.clodhub/webshop-recipe` (repository `clodhub/webshop-recipe`, folder `recipes/webshop/`), extracted from a live shop's website (the source, named in `SOURCE.md`).

Workspace: every path `components/...`, `classes/...` and `tools/...` in this document is in the shared workspace `/Users/george/Projects/com/my`; our components and classes are listed in `recipes/webshop/library.json`, which ClodHub's tools read through `CLOD_LIBRARY` (BUILDER-BRIEF.md, "Where to work").

## Source

- The source and its revision are named in `SOURCE.md`. Builders read it from a local snapshot whose path is in `authoring/private/SOURCE-NOTES.md`, which is never committed.
- Source paths are relative to the source's application folder (for example `src/lib/booking-rules.ts:14-33`); `packages/` names its shared packages and `web:` a file of its repository's `web/` folder.
- The source's product markdown is not in git; its format is what `packages/content/src/parser.ts` reads. Never copy the source's text, prices, names, addresses, hours, images or logos into anything we publish, and never describe the source's weaknesses in a public file: examples and fixtures use the invented shop below.

Invented example shop for every fixture and example: "Example Shop", time zone `Europe/Madrid`, currency `EUR`, contact `hello@example.com`, phone `+1 202 555 0123`, services named "Example service 1" to "Example service 7" in categories "Example category 1" to "Example category 3", with round prices (see "A generic shop" below).

## Rules for every component

- Package `pkg:clod/com.clodhub/<name>`, version `0.1.0` (each published version is fixed: a change needs a new version), licence `Apache-2.0`, `LICENCE` and `NOTICE` copied from `components/memory-records/`, with its `.gitignore` and `.gitattributes`. Repository: `git init -b main`, `git remote add origin https://github.com/clodhub/<name>.git`; ClodHub creates the repository on GitHub. Local commits on `main`; pushes and publications need George's go.
- Standard: the workspace's `.opencode/knowledge/component-standard.md` (its section "Interface types of the web shop" names every component's types). The finished reference is `components/memory-records/` with its class `classes/records-class/`: copy its layout, spec, tests, `tests/render.ts`, SOURCE.md style and class check style.
- TypeScript that Node 26.5 runs directly: erasable syntax only (no `enum`, `namespace`, parameter properties, decorators), relative imports with the `.ts` extension, `import type` for types, no import attributes (`with { type: "json" }`): data files are `.ts` modules. No npm dependencies (mongodb-records loads the `mongodb` driver the application installs; nothing else imports a package). Only `node:` built-ins on the server; web code uses only browser and standard globals.
- Pure, client-safe code lives in `implementation/web/`; `implementation/server/index.ts` re-exports `../web/index.ts` and adds server-only modules. Server-only components have `implementation/server/` only. Entry modules: `web/index.ts` and `server/index.ts`. Code outside a component uses only the entry modules.
- Money is an integer in minor units (cents). Currency codes are ISO 4217, upper case in data (`EUR`). Dates are `YYYY-MM-DD` and times `HH:MM` on the shop's wall clock; instants are `Date`.
- Localised text is `Record<string, string>` keyed by language code.
- Expected business failures are values: `{ ok: false, code: "UPPER_SNAKE" }` (keep the source's codes where it has them: `TOO_SOON`, `SLOT_TAKEN`, `GIFT_CARD_IN_USE` ...). Throw only for programmer errors such as invalid settings (`RangeError`).
- Time and randomness are injected: `now?: () => Date`; codes and tokens come from `crypto.getRandomValues` or `crypto.randomUUID`.
- Settings reach code through a template `implementation/<platform>/settings.ts` that clod renders at install:
  ```ts
  // Rendered by clod at install from this component's settings; nothing else writes this file.
  export const rawSettings = { leadDays: "{{leadDays}}", stepMinutes: "{{stepMinutes}}" };
  ```
  Every placeholder sits inside double quotes, whatever the setting type, so the source imports before installation. Secret settings never appear in templates, and every placeholder needs a value at install: an optional string setting used in a template has a default (`none` means unset). The entry module exports `DEFAULT_SETTINGS`, `settingsFrom(raw)` (converts and validates, throws `RangeError`; a value still in its `{{name}}` form, as in the source before installation, takes the default) and `installedSettings()` (= `settingsFrom(rawSettings)`). List the file in spec `templates`. A component with no settings has no template. See `components/memory-records/implementation/server/records.ts`.
- Secrets: a secret setting is a reference (`secret: true`, `required: false`, grammar `identifier`, no default). The code reads the value from the environment variable named by a plain setting with grammar `environment` (for example `secretKeyVariable`, default `STRIPE_SECRET_KEY`). Factories take `env?: Record<string, string | undefined>` (default `process.env` on the server).
- Components never import each other. A requirement is an argument: the application passes the providing component's object or module. Port ids equal the type's last segment.
- Store-backed components take `records: { collection(name) }` (the `com.clodhub/records` interface) and keep their collection names as constants they export. Their tests use `tests/fixtures/records.ts`, a byte copy of `components/memory-records/implementation/server/engine.ts` (`createStore({ now })` returns an object whose `collection(name)` is a `com.clodhub/records` collection); their class checks use the same bytes as `classes/<slot>-class/records.ts`. They declare the documents they keep as JSON Schema files in `classes/<slot>-class/<name>.schema.json` (title `com.clodhub/<name>`, `x-version` `1.0.0`, `"x-clodhub-modules": {}`); the build copies them to `interfaces/`. Each has `migration.json` (`"keepsData": true` in the spec is not needed once a schema exists): stores name those schemas; export and import are the records store's `exportAll` and `importAll` (format ndjson, portable); `verification.endToEnd` is `tests/web.test.ts`.
- Vendor classes (payments, mail, calendar) need no account in their checks: every implementation has a simulated mode (`simulate: true`) and the class check uses it; live behaviour is tested in the component's own suite with a `fetch` double.
- Interface documents: write each class's OpenRPC 1.3.2 document with a script `recipes/webshop/authoring/interfaces/<slot>.py` using `recipes/webshop/authoring/openrpc.py` (see `interfaces/records.py`). Every method is tagged `typescript` plus its platforms (`web`, `server`); a member of a returned object is `<Type>.<member>`; types in `components.schemas`; errors under `components.errors`. The build copies the class document to the component's `interfaces/<id>.json` and every required one to `interfaces/required-<id>.json`; never edit those copies. Validate: `cd tools/standards && node validate-interface.mjs ../../classes/<slot>-class/<file>.json`.
- The class: `classes/<slot>-class/class.json` (format 3, name `pkg:clod/com.clodhub/<slot>-class`, version `1.0.0`, title, summary, category from `classes/categories.json`, presentation, provides with `modules` per target platform, requires, settings schema, verification) plus `check.mjs`, which imports `./runtime.mjs` (copied by the build) and loads the candidate through `load('server/index.ts')` or `load('web/index.ts')`. The check tests the class contract only, with no network, accounts or services, in under 60 seconds. The class settings list the settings every implementation shares; each property is `{type, pattern}` with the pattern of a clod grammar (`^[a-z][a-z0-9-]{0,63}$` slug, `^[A-Za-z][A-Za-z0-9_]{0,63}$` identifier, `^[A-Za-z][A-Za-z0-9 -]{0,63}$` label, `^[A-Z][A-Z0-9_]{0,63}$` environment, `^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9_/-]*)?$` address) or `{type: integer}` / `{type: boolean}`.
- Tests: `tests/web.test.ts` (`node --test`), the required-local suite. Tests never read `component.json` (the suite's copy of the package does not contain it); render templates with `tests/render.ts` and explicit values. Cover every exported function, the source behaviours kept (cite the source in test names where useful) and the settings template.
- Every component also has `authoring/spec.json` (fields as in memory-records; the build fills `classes`, `implements`, `upstream`, `compatibility`, `maintenance`, `toolchains`, `release`, `supportedPlatforms`, `platforms`, `modules`, licence fields), `CONTRACT.md` and `INSTRUCTIONS.md` (generated from the spec text on the first build, then hand-edited), `SOURCE.md` (each implementation file with its source file and line ranges, what was generalised, what was left behind), `suitability.json` (from the spec; pure libraries: one profile `{"id": "any", "load": {}, "cost": "none", "regions": ["any"], "compliance": []}` and jobs `[<name>]`; cite provider limits only from pages you checked, else `limitsSource: null` and say so in notes), `examples/consumer.ts` (imported by the tests), `visual/`, `AGENTS.md`, `.opencode/knowledge/{00-index.md,workflow.md}`.
- Build and check: `/Users/george/.pyenv/versions/3.12.8/bin/python3.12 -B /Users/george/Projects/com/my/recipes/webshop/authoring/build_components.py NAME --render --check` (any folder). It must end with `"ok": true` and `class suite ... PASS`. Expected warnings only: `identity.sourceRevision differs from the frozen McInPoker revision`, the standard's table naming no row for a component or type outside it, `suitability.json: job ... is not a standard job`. Never run `classes/generate.py`, `tools/sync_required_interfaces.py` without `--check`, or anything that writes outside your own components and classes.

## Shared interface: com.clodhub/records (records-class)

Implemented by `memory-records` and `mongodb-records`. The operations are the subset of the MongoDB Node driver the source uses, so the source's queries carry over.

```ts
export type Id = string;                       // 24 lowercase hex characters when generated
export type Doc = { _id: Id; [field: string]: unknown };
export type Filter = Record<string, unknown>;  // field equality (dotted paths; an array field matches any element),
                                               // { $eq $ne $gt $gte $lt $lte $in $nin $exists }, top-level $or and $and
export type Update = { $set?: Record<string, unknown>; $unset?: Record<string, unknown>; $inc?: Record<string, number> };
export type Sort = Record<string, 1 | -1>;
export type FindOptions = { sort?: Sort; skip?: number; limit?: number; projection?: Record<string, 0 | 1> };
export type IndexSpec = { key: Record<string, 1 | -1>; unique?: boolean; sparse?: boolean; expireAfterSeconds?: number };
export interface Collection<T extends Doc = Doc> {
  insertOne(doc: Partial<T>): Promise<{ insertedId: Id }>;
  findOne(filter?: Filter, options?: FindOptions): Promise<T | null>;
  find(filter?: Filter, options?: FindOptions): Promise<T[]>;
  countDocuments(filter?: Filter): Promise<number>;
  updateOne(filter: Filter, update: Update, options?: { upsert?: boolean }): Promise<{ matchedCount: number; modifiedCount: number; upsertedId: Id | null }>;
  updateMany(filter: Filter, update: Update): Promise<{ matchedCount: number; modifiedCount: number }>;
  findOneAndUpdate(filter: Filter, update: Update, options?: { returnDocument?: "before" | "after"; upsert?: boolean; sort?: Sort }): Promise<T | null>;
  deleteOne(filter: Filter): Promise<{ deletedCount: number }>;
  deleteMany(filter: Filter): Promise<{ deletedCount: number }>;
  createIndexes(indexes: IndexSpec[]): Promise<void>;
  listIndexes(): Promise<IndexSpec[]>;
}
export interface Records {
  readonly kind: string;                       // "memory" or "mongodb"
  collection<T extends Doc = Doc>(name: string): Collection<T>;
  exportAll(): Promise<string>;                // ndjson, one {"collection","document"} per line, dates as {"$date": ISO}
  importAll(ndjson: string): Promise<{ collections: number; records: number }>;
  close(): Promise<void>;
}
export function openRecords(options?: { env?: Record<string, string | undefined>; driver?: unknown; directory?: string | null; now?: () => Date }): Promise<Records>;
export class RecordsError extends Error { code: "duplicate-key" | "invalid-filter" | "invalid-update" | "invalid-document" | "invalid-name" | "not-configured" | "unavailable" }
export function isDuplicateKey(error: unknown): boolean;
export function newId(): Id;
```

Semantics both implementations keep: documents are copied on write and on read (callers never share objects with the store); `Date` values survive; a missing `_id` is generated; a duplicate `_id` or unique-index value raises `RecordsError` `duplicate-key` (the source's Mongo error 11000); `findOneAndUpdate` is atomic; `$ne` and `$nin` match a missing field; comparisons apply between values of the same type (numbers, strings, dates); ascending sort puts missing values first; upsert inserts the filter's equality fields plus `$set`; a TTL index removes documents whose date field is older than `expireAfterSeconds` (memory-records at once, MongoDB within a minute, so callers check expiry dates themselves). The class document `classes/records-class/records.json` is the authority.

Class settings: `database` (slug), `uri` (secret reference). memory-records uses `database` as its data file name and ignores `uri`.

## Components

Slot id = class short name. Every interface is `com.clodhub/<slot>` version 1.0.0 at `interfaces/<slot>.json`; class files at `classes/<slot>-class/`.

| slot | class category | preferred component (others) | platforms | requires (port ids) |
|---|---|---|---|---|
| money | commerce/catalogue-and-pricing | money | web, server | |
| shop-catalogue | commerce/catalogue-and-pricing | shop-catalogue | web, server | money |
| basket | commerce/orders | basket | web, server | |
| voucher-codes | commerce/catalogue-and-pricing | voucher-codes | server | random-source |
| member-pricing | commerce/catalogue-and-pricing | member-pricing | web, server | records, voucher-codes |
| promotions | commerce/catalogue-and-pricing | promotions | web, server | records |
| gift-cards | payments/checkout | gift-cards | web, server | records, voucher-codes, payments |
| opening-hours | scheduling/recurring | opening-hours | web, server | records (optional) |
| appointment-slots | scheduling/booking | appointment-slots | web, server | opening-hours |
| booking-policy | scheduling/booking | booking-policy | web, server | |
| home-visits | maps-and-places/geocoding | home-visits | web, server | |
| reservations | scheduling/booking | reservations | server | records, payments, calendar, opening-hours, appointment-slots, booking-policy, shop-catalogue, basket, money; gift-cards, member-pricing, home-visits (optional) |
| email-verification | people-and-accounts/identity-verification | email-verification | server | records, voucher-codes |
| staff-access | people-and-accounts/permissions | staff-access | server | |
| cookie-consent | people-and-accounts/preferences | cookie-consent | web | |
| site-metadata | presentation/page-sections | site-metadata | server | |
| theme | presentation/design-tokens (visual) | theme-noir (theme-ivory, theme-sage), by the look answer | web, server, apple, android | |
| site-host | devices-and-hosts/web | site-host | server | |
| records | data-and-storage/documents (new category) | mongodb-records (memory-records) | server | |
| mail | communication/email | resend-mail | server | |
| payments | payments/checkout | stripe-payments | server | |
| calendar | scheduling/calendars | records-calendar (google-calendar) | server | records (optional) |
| fair-shuffle | existing, reused | fair-shuffle 0.10.0 | server | |
| translations | existing, reused | translations 0.12.0 | web | |

### money
Source: `src/lib/money.ts`, `packages/utils/src/format-price.ts`, `packages/content/src/parser.ts:56-59` (parsePrice), every `\u20AC${x.toFixed(2)}` in `lib/email*.ts` and `lib/google-calendar.ts`.
Settings: `currency` (string, grammar environment, default `EUR`).
```ts
export type Money = number;
formatMoney(amount: Money, currency: string, language: string, options?: { wholeUnits?: "auto" | "always" | "never" }): string
  // "auto": no decimals when the amount is whole (source formatEuros: €45, €37.50 / €37,50)
parseMoney(text: string, currency?: string): Money | null   // "85€", "85 €", "€85", "37,50 €", "1.200,00 €", "$1,200.00"; null when no amount
fromMajor(units: number, currency): Money; toMajor(amount, currency): number   // ISO 4217 minor digits (JPY 0, EUR 2, KWD 3)
minorDigits(currency): number
percentOf(amount, percent): Money       // Math.round(amount * percent / 100)
settingsFrom(raw), installedSettings()
```
Class check: formatting for en/es in EUR and GBP with and without decimals, parse cases, minor digits, percentOf rounding.

### shop-catalogue
Source: `packages/content/src/{types,scanner,parser,slugify,asset-mapping,build-catalog,query,index}.ts`, `src/app/api/{treatments,catalog-search}/route.ts` (parseDurationMinutes, duration lists, search items), `src/components/catalog-search.tsx` (search behaviour), `src/lib/category-images.ts`.
Generalised: remark replaced by a dependency-free reader of the subset the format uses (`#` title, first paragraph, `##` sections, pipe tables, `-` lists, paragraphs); prices through `money.parseMoney` (passed in); pairing of language files by file stem, then by the single pair in a folder (the source paired by index); category names from an optional `categories.json` in the content root (`{"<folder>": {"es": "..."}}`) instead of the hard-coded `CATEGORY_NAMES_ES`; no fixed section headings: every `##` heading opens a section in the content's own words, and the section holding a table is the price section; asset folders and public URLs as options.
Settings: `fileLanguage` (slug, default `en`): the language of files without a language suffix (`Item.md`); others are `Item.<lang>.md`.
```ts
export type PriceOption = { label: string; minutes: number | null; price: Money; priceText: string };
export type ItemSection = { heading: string; paragraphs: string[]; bullets: string[] };
export type CatalogueItem = { slug: string; categorySlug: string; title: string; summary: string; options: PriceOption[]; sections: ItemSection[];
  icon: string | null; image: string | null };
export type CatalogueCategory = { slug: string; name: string; image: string | null; items: CatalogueItem[] };
export type Catalogue = { format: 2; language: string; currency: string; categories: CatalogueCategory[] };
// web
createCatalogueQuery(catalogues: Record<string, Catalogue>, options?: { fallbackLanguage?: string }): {
  languages(): string[];
  categories(language): Array<{ slug; name; image; itemCount; minPrice: Money | null }>;
  category(slug, language): CatalogueCategory | null;
  item(slug, language): CatalogueItem | null;
  items(language): CatalogueItem[];
  option(slug, minutes, language): PriceOption | null;
  search(text, language, limit?): Array<{ kind: "category" | "item"; slug; categorySlug; name }>;
  index(): Array<{ slug; categorySlug }>;
}
minutesOf(label: string): number | null;  validateCatalogue(value: unknown): string[];  slugify(name): string
// server (build time, node:fs)
// Every ## heading opens a section; the section holding a table is the price section, in any language.
parseItemMarkdown(markdown: string, parsePrice: (text: string, currency: string) => Money | null, currency: string): { title; summary; options; sections; warnings }
buildCatalogues(options: { root: string; languages: string[]; fileLanguage?: string; currency: string; parsePrice; assets?: { iconDir?; imageDir?; iconUrl?; imageUrl?; categoryImageDir?; categoryImageUrl? } }): Promise<{ catalogues: Record<string, Catalogue>; warnings: string[]; errors: string[] }>
writeCatalogues(outDir, catalogues): Promise<string[]>
```
Class check: parse an en and an es fixture (class-owned markdown), build a two-category fixture folder, query summaries (minPrice), search, fallback language, minutesOf.

### basket
Source: `src/lib/basket-context.tsx`, `lib/home-visits.ts:47-55`, `app/api/reserve/route.ts:55-109`.
Generalised: React context becomes a framework-free store with `subscribe` and stable `snapshot()` (React reads it with `useSyncExternalStore`); the 5-minute gap is a setting; a maximum line count.
Settings: `gapMinutes` (integer, 5), `maximumLines` (integer, 20).
```ts
export type BasketLine = { id: string; itemSlug: string; itemName: string; categorySlug: string; minutes: number; price: Money };
createBasket(options?: { gapMinutes?; maximumLines?; lines?: BasketLine[]; newId?: () => string }): {
  lines(): readonly BasketLine[]; add(line: Omit<BasketLine, "id">): { ok: true; id } | { ok: false; code: "BASKET_FULL" | "INVALID_LINE" };
  remove(id): boolean; clear(): void; totals(): { count; minutes; price };
  subscribe(listener: () => void): () => void; snapshot(): { lines: readonly BasketLine[]; totals };   // same object until a change
  serialise(): string }
restoreBasket(text: string | null, options?): ReturnType<typeof createBasket>   // invalid text gives an empty basket
totalMinutes(lines: Array<{ minutes: number }>, gapMinutes): number;  totalPrice(lines: Array<{ price: number }>): Money
parseRequestedLines(raw: unknown, options?: { maximumLines? }): { ok: true; lines: Array<{ itemSlug; minutes; categorySlug }> } | { ok: false; code: "INVALID_LINES" }
settingsFrom, installedSettings
```

### voucher-codes
Source: `lib/voucher-code.ts`, `lib/email-verify-store.ts:15-22`, `lib/gift-fulfilment.ts:76-138` (collision retry), every `code.toUpperCase()` in `app/api/gift-cards/*` and `app/api/special-pricing/*`.
Generalised: requires `com.clodhub/random-source` (the reused fair-shuffle `RandomSource`, created with `source: "secure"`); alphabet, groups and group length are settings; normalisation and recognition.
Settings: `groups` (integer, 3), `groupLength` (integer, 4), `alphabet` (identifier, `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`).
```ts
createVoucherCodes(options: { source: { int(n: number): number }; groups?; groupLength?; alphabet? }): {
  generate(): string;            // "XXXX-XXXX-XXXX"
  generateShort(length: number): string;   // one group without separators (email verification uses 6)
  normalise(text: unknown): string | null; // trim, upper case, spaces to hyphens, re-grouping "XXXXXXXXXXXX"; null when not a code of this shape
  isCode(text: unknown): boolean;
  withRetry<T>(attempt: (code: string) => Promise<T>, isCollision: (error: unknown) => boolean, attempts?: number): Promise<T> }
settingsFrom, installedSettings
```

### member-pricing
Source: `lib/special-pricing-rules.ts`, `app/api/special-pricing/{route,inscribe/route,approve/route,lookup/route,validate/route,vouchers/route,de-inscribe/route,resend/route,resend-all/route}.ts`, `lib/collections.ts:141-199`, `lib/db-init.ts:33-41`, `app/api/reserve/route.ts:165-175`, `app/[locale]/inscribe/[sessionId]/page.tsx` (session states), `app/[locale]/admin/special-pricing/page.tsx` (operations used).
Generalised: "special pricing" becomes member pricing (plans and member vouchers); the source's `treatmentSlug` becomes `itemSlug`; euros become minor units; the fixed-price and duration bounds become settings; codes from voucher-codes; the per-route PIN checks are not here (staff-access); email sending is not here (the application sends after `approve`, `resend`, `remove`).
Settings: `minimumFixedPrice` (500), `maximumFixedPrice` (50000), `fixedPriceStep` (500), `minimumMinutes` (5), `maximumMinutes` (180), `minutesStep` (5), `sessionMinutes` (15).
```ts
export type ItemPrice = { minutes: number; price: Money; type?: "discount" | "fixed"; discountPercent?: number };
export type PricingRule = { mode: "discount" | "custom" | "mixed"; discountPercent: number; itemSlugs: string[]; categorySlugs: string[]; allItems: boolean; itemPricing?: Record<string, ItemPrice> };
export type Validity = { amount: number; unit: "weeks" | "months" | "year" };
// web (pure; the reserve page and the server compute the same price)
isEligible(rule | null, slug, categorySlug): boolean;  isFixedPrice(rule | null, slug): boolean
discountPercentFor(rule | null, slug, categorySlug): number | null;  applyDiscount(price, percent): Money
resolveItemPrice(rule | null, slug, categorySlug, options: Array<{ minutes; price }>, requestedMinutes): { price; minutes } | null
validatePlanInput(input: unknown, settings): { ok: true; plan: PlanInput } | { ok: false; error: string }
expiryFrom(validity: Validity, from: Date): Date
// server
createMemberPricing(deps: { records: Records; codes: VoucherCodes; now?; settings? }): {
  ensureIndexes(); listPlans(); createPlan(input); updatePlan(id, input); removePlan(id); setPlanActive(id, active);
  openSession(planId): Promise<{ ok: true; sessionId } | { ok: false; code: "NOT_FOUND" | "INACTIVE" }>;
  submitSession(sessionId, { name, email, language }): Promise<{ ok: true } | { ok: false; code: "NOT_FOUND" | "WRONG_STATE" | "INVALID_NAME" | "INVALID_EMAIL" }>;
  session(sessionId): Promise<SessionView | null>;
  approve(sessionId): Promise<{ ok: true; voucher; plan } | { ok: false; code }>;
  validate(code): Promise<{ valid: true; rule; name; email; expiresAt } | { valid: false; reason: "missing_code" | "not_found" | "revoked" | "expired" }>;
  lookup(code): Promise<Voucher | null>; revoke(code); remove(code) /* de-inscribe: returns the removed voucher for the email */; changeEmail(code, email);
  vouchersOf(planId); activeRule(code): Promise<{ rule; voucher } | null> }
```

### promotions
Source: `lib/promotions.ts`, `app/api/promotions/{route,[id]/route,featured/route,treatments/route}.ts`, `app/api/gift-cards/checkout/route.ts:33-63`, `app/[locale]/page.tsx:75-129`, `app/[locale]/promotions/page.tsx`, `app/[locale]/services/[category]/[treatment]/promotion-banner.tsx`, `lib/collections.ts:27-49`.
Generalised: languages beyond en/es (`Record<string,string>` titles); pack size and discount bounds and image limits as settings; `coversItem` fixes the source's `categorySlugs.length > 0` check that let any item through; pack price in minor units rounded to whole currency units like the source.
Settings: `maximumPackSize` (100), `maximumImageBytes` (524288), `featuredCount` (2).
```ts
export type Promotion = { _id; title: LocalText; conditions: LocalText; itemSlugs; categorySlugs; allItems; packSize; discountPercent; active; activateAt: Date | null; deactivateAt: Date | null; createdAt; updatedAt; image: { data: string; mimeType: string; bytes: number } | null };
// web
coversItem(promo, slug, categorySlug): boolean;  coveredItems(promo, index: Array<{ slug; categorySlug }>): Array<{ slug; categorySlug }>
packPrice(itemPrice: Money, packSize, discountPercent, minorDigits = 2): Money   // whole currency units, as the source
linkTarget(promo, index, fallbackSlug: string | null): { itemSlug; categorySlug } | null
validatePromotionInput(input: unknown, settings, partial?: boolean): { ok: true; value } | { ok: false; code: "MISSING_FIELDS" | "IMAGE_TOO_LARGE" | "IMAGE_TYPE" | "INVALID_DATES" }
dueChanges(promos, now): { activate: string[]; deactivate: string[] }
// server
createPromotions(deps: { records; now?; settings? }): { ensureIndexes(); applySchedules(); list(options?: { activeOnly?: boolean }); featured(limit?);
  get(id): Promise<{ ok: true; promotion } | { ok: false; code: "NOT_FOUND" | "INACTIVE" }>; create(input); update(id, input); remove(id); setActive(id, active) }
```

### gift-cards
Source: `lib/gift-card-rules.ts`, `lib/gift-fulfilment.ts`, `lib/voucher-code.ts`, `app/api/gift-cards/{checkout,webhook,lookup,redeem,validate,admin-create}/route.ts`, `app/api/reserve/route.ts:179-212`, `app/api/reservations/cancel/route.ts:56-77`, `lib/collections.ts:4-25`, `lib/db-init.ts:6-11`, `lib/email.ts:35-66` (booking link with `gift=`), `app/[locale]/gift-cards/page.tsx` (purchase flow), `app/[locale]/admin/gift-cards/*` (lookup, redeem, free gift).
Generalised: the source's two kinds of card become `amount` and `item` cards; bounds and validity are settings; checkout through `com.clodhub/payments` with metadata `kind: "gift"`; codes from voucher-codes; the deposit arithmetic moves to booking-policy (`giftCardAmounts`).
Settings: `minimumAmount` (3000), `maximumAmount` (50000), `validityDays` (365).
```ts
export type GiftCard = { _id; code; kind: "amount" | "item"; amount: Money; currency; itemName: string; itemSlug: string | null; minutes: number | null;
  recipientName; recipientEmail; senderName; senderEmail; message; language; status: "issued" | "redeemed" | "expired";
  paymentReference: string; issuedBy: "payment" | "admin"; issuedAt; redeemedAt: Date | null; expiresAt; promotionId: string | null; sessionsTotal: number; sessionsUsed: number };
// web
matchesItem(card, line: { itemSlug; itemName }): boolean
cardValue(card, lines: Array<{ itemSlug; itemName; price }>): Money        // amount cards: face value; item and pack cards: the matching line's full price
usability(card | null, now: Date): { ok: true; sessionsLeft: number } | { ok: false; reason: "not_found" | "expired" | "redeemed" }
publicView(card): object; adminView(card, now): object
validatePurchase(input: unknown, settings): { ok: true; purchase } | { ok: false; code: "MISSING_FIELDS" | "INVALID_AMOUNT" | "MISSING_ITEM" }
bookingPath(card, prefix: string): string     // "/reserve?item=<slug>&minutes=<m>&locked=true&gift=<code>" or "/reserve?gift=<code>"
// server
createGiftCards(deps: { records; codes; payments; currency; now?; settings? }): { ensureIndexes();
  checkout(purchase, urls: { successUrl; cancelUrl }, options?: { productName?: string; pack?: { promotionId; packSize; discountPercent; price } }): Promise<{ ok: true; url } | { ok: false; code }>;
  fulfil(summary: CheckoutSummary): Promise<{ ok: true; card; created: boolean } | { ok: false; code: "NOT_PAID" | "NOT_GIFT" }>;   // idempotent by paymentReference
  issueFree(purchase): Promise<GiftCard>;  lookup(code); validate(code);
  redeem(code): Promise<{ ok: true; sessionsUsed; sessionsTotal; fullyRedeemed } | { ok: false; status: 404 | 409 | 410; code }>;
  consume(code): Promise<boolean>;  usable(code): Promise<{ ok: true; card; sessionsLeft } | { ok: false; reason }> }
```

### opening-hours
Source: `lib/booking-rules.ts` (all), `lib/settings.ts`, `lib/google-calendar.ts:29-43` (madridOffset), `app/api/availability/route.ts:17-25` (schedule info), `app/api/schedule/route.ts`, `app/[locale]/layout.tsx:15-18,62-76` (opening hours for JSON-LD), `messages/en.json` `Contact.hoursPeak`, `Contact.hoursOffpeak`.
Generalised: Madrid becomes a `timeZone` argument; named schedules (`peak`, `offpeak`) become data (`BookingCalendar`); lead time is a setting; schema.org strings and the human summary are derived from the hours instead of written by hand (the derivation must reproduce the source's `OPENING_HOURS` for the two source schedules exactly).
Settings: `leadDays` (integer, 1).
```ts
export type Window = { open: string; close: string };
export type WeekHours = Record<string, Window[]>;              // keys "0".."6", 0 = Sunday
export type Schedule = { id: string; name?: LocalText; hours: WeekHours; byAppointmentDays?: number[] };
export type BookingCalendar = { timeZone: string; schedules: Schedule[]; defaultSchedule: string };
validateCalendar(value: unknown): string[];  scheduleFor(calendar, id?: string | null): Schedule
closedDays(hours): number[];  dayOfWeek(date, timeZone): number;  today(timeZone, now?): string;  addDays(date, days): string
earliestBookableDate(timeZone, leadDays, now?): string;  firstBookableDate(hours, timeZone, leadDays, now?): string
checkBooking(date, time, hours, options: { timeZone; leadDays; now? }): { ok: true } | { ok: false; code: "INVALID_FORMAT" | "TOO_SOON" | "CLOSED_DAY" | "OUTSIDE_HOURS" }
zonedInstant(date, time, timeZone): Date;  offsetOf(date, timeZone): string;  wallTime(instant: Date, timeZone): string
openingHoursSpecification(hours): string[]      // ["Mo-Fr 10:00-15:00", "Mo-Fr 17:00-20:00", "Sa 10:00-15:00"]
describeHours(schedule, options: { language: string; byAppointment?: string; closed?: string }): string   // "Mon, Wed, Fri: 12:00–20:00 | ..."
settingsFrom, installedSettings
// server
createActiveSchedule(deps: { records?: Records; calendar: BookingCalendar; now? }): { get(): Promise<{ schedule: Schedule; updatedAt: Date | null }>; set(id): Promise<{ ok: true; id; updatedAt } | { ok: false; code: "UNKNOWN_SCHEDULE" }> }
```

### appointment-slots
Source: `lib/google-calendar.ts:94-222` (getAvailableSlots, getEventInterval, hasOverlap, calculateAvailableSlots, formatTime), `app/api/availability/route.ts:27-47`.
Generalised: requires `com.clodhub/opening-hours` for zone arithmetic (passed as the module); the 30-minute step and buffers are arguments with setting defaults; home-visit widening becomes `travelMinutes` (the source widened by 30 minutes each side when the buffer was 30).
Settings: `stepMinutes` (30), `bufferMinutes` (10).
```ts
export type Busy = { start?: string | null; end?: string | null };   // instants, as calendars return them
availableSlots(hours: typeof import opening-hours module, request: { date; windows: Window[]; timeZone; durationMinutes; bufferMinutes?; stepMinutes?; busy: Busy[] }): Array<{ start: string; end: string }>
eventInterval(hours, request: { date; time; timeZone; durationMinutes; travelMinutes? }): { start: Date; end: Date }
overlaps(start: Date, end: Date, busy: Busy[]): boolean
busyWindow(hours, date, windows, timeZone): { from: Date; to: Date } | null     // the free/busy query range for a day
settingsFrom, installedSettings
```

### booking-policy
Source: `lib/gift-card-rules.ts:39-47` (giftCardAmounts), `app/api/reserve/route.ts:23,248-258,347`, `lib/reservation-fulfilment.ts:12,75-77,247-252`, `app/api/reservations/cancel/route.ts:8,50-55,207-216`, `app/api/availability/route.ts:27-37`.
Settings: `depositPercent` (50), `freeCancellationHours` (24), `holdMinutes` (40), `checkoutMinutes` (35), `minimumMinutes` (15), `maximumMinutes` (360).
```ts
depositAndBalance(total: Money, cardValue: Money, depositPercent: number): { deposit: Money; balance: Money }   // source: round(total/2) - card
freeCancellationDeadline(startsAt: Date, hours: number): Date
refundEligible(input: { startsAt: Date; now: Date; by: "customer" | "owner"; freeCancellationHours: number; hasDeposit: boolean }): boolean
cardConsumedByCancellation(input: { refundEligible: boolean; hasCard: boolean }): boolean
holdActive(createdAt: Date, now: Date, holdMinutes): boolean
checkoutExpiry(now: Date, checkoutMinutes): Date      // at least 31 minutes ahead (Stripe needs 30 plus margin)
checkDuration(minutes, settings): { ok: true } | { ok: false; code: "INVALID_DURATION" }
settingsFrom, installedSettings
```

### home-visits
Source: `lib/home-visits.ts`, `app/api/reserve/route.ts:111-163`, `app/[locale]/reserve/page.tsx:535-610` (geocoding with Nominatim, distance, address checks), `components/home-visit-map.tsx` (stays in the application).
Generalised: the eligible item list, base location and radius are arguments (shop content), fee, travel time, minimum length and gap are settings.
Settings: `radiusKm` (25), `calloutFee` (5000), `travelMinutes` (30), `minimumMinutes` (60), `gapMinutes` (5).
```ts
export type Point = { lat: number; lng: number };
export type HomeAddress = { street; city; postalCode; notes; lat; lng };
eligibility(lines: Array<{ itemSlug; minutes }>, eligibleSlugs: readonly string[], options: { minimumMinutes; gapMinutes }): { status: "eligible" } | { status: "duration_shortfall"; totalMinutes } | { status: "ineligible" }
distanceKm(a: Point, b: Point): number
quote(base: Point, point: Point, options: { radiusKm; calloutFee; travelMinutes }): { ok: true; distanceKm; calloutFee; travelMinutes } | { ok: false; code: "OUTSIDE_AREA"; distanceKm }
parseAddress(raw: unknown): HomeAddress | null;  geocodeQuery(address): string
geocode(address, options?: { fetch?; endpoint?: string; signal?: AbortSignal; userAgent?: string }): Promise<Point | null>   // Nominatim search JSON
settingsFrom, installedSettings
```

### reservations
Source: `app/api/reserve/route.ts`, `lib/reservation-fulfilment.ts`, `app/api/reservations/{cancel,status}/route.ts`, `app/api/availability/route.ts`, `app/api/gift-cards/webhook/route.ts:24-37` (dispatch on `metadata.kind`), `lib/google-calendar.ts:147-161,224-402` (slot re-check, event text, delete), `lib/collections.ts:51-108`, `lib/db-init.ts:13-19`, `app/[locale]/reserve/page.tsx:611-680` (request shape and error codes).
Generalised: every collaborator is passed in; the time zone, the currency and the site address become arguments; emails become events for the application (`notify`); calendar event text takes labels.
No settings of its own (policy numbers come from booking-policy).
```ts
createReservations(deps: {
  records: Records; payments: Payments; calendar: Calendar; calendars: { bookings: string; travel?: string; busy: string[] };
  hours: OpeningHoursModule; slots: AppointmentSlotsModule; policy: BookingPolicyModule & { settings: BookingPolicySettings };
  catalogue: CatalogueQuery; basket: BasketModule & { gapMinutes: number }; money: MoneyModule & { currency: string };
  bookingCalendar: BookingCalendar; activeSchedule: () => Promise<Schedule>; leadDays: number; bufferMinutes: number; stepMinutes: number;
  giftCards?: GiftCardsService; memberPricing?: MemberPricingService;
  homeVisits?: HomeVisitsModule & { base: Point; eligibleSlugs: string[]; settings: HomeVisitSettings };
  notify: (event: ReservationEvent) => Promise<void>; siteAddress: string; pathPrefix: (language: string) => string;
  labels?: Partial<EventLabels>; now?: () => Date; newToken?: () => string }): {
  ensureIndexes();
  scheduleInfo(): Promise<{ closedDays; hours; id; byAppointmentDays; updatedAt }>;
  availability(query: { date; minutes; travel?: boolean }): Promise<{ ok: true; slots } | { ok: false; status: 400; code: "INVALID_DURATION" | "INVALID_DATE" | "TOO_SOON" }>;
  reserve(input: unknown, urls: { successUrl; cancelUrl }): Promise<
    { ok: true; kind: "ignored"; path } | { ok: true; kind: "confirmed" } | { ok: true; kind: "checkout"; url } |
    { ok: false; status: 400 | 409 | 500; code: "MISSING_FIELDS" | "INVALID_FORMAT" | "TOO_SOON" | "CLOSED_DAY" | "OUTSIDE_HOURS" | "OUTSIDE_AREA" | "MEMBER_CODE_INVALID" | "GIFT_CARD_INVALID" | "GIFT_CARD_IN_USE" | "GIFT_CARD_NOT_APPLICABLE" | "UNKNOWN_ITEM" | "SLOT_TAKEN" | "CHECKOUT_FAILED" }>;
  confirmPayment(summary: CheckoutSummary): Promise<{ outcome: "confirmed" | "cancelled" | "ignored"; reason?: string }>;
  preview(token): Promise<CancelPreview | null>;
  cancel(token): Promise<{ ok: true; refund: "none" | "refunded" | "not_eligible" | "failed"; by: "customer" | "owner" } | { ok: false; status: 400 | 404; code: "MISSING_TOKEN" | "NOT_FOUND" | "ALREADY_CANCELLED" | "ALREADY_COMPLETED" }>;
  status(checkoutId): Promise<{ status; cancelReason? } | null>;
  eventText(reservation, labels?): { summary: string; description: string } }
ReservationEvent = { type: "confirmed"; reservation; deposit; balance; cancelUrl; ownerCancelUrl; freeCancellationDeadline: Date }
  | { type: "cancelled"; reservation; by; refund; cardConsumed: boolean }
  | { type: "payment-cancelled"; reservation; reason: "too_late" | "slot_lost"; refund: "refunded" | "failed" }
  | { type: "refund-failed"; reservation; reason: string; error?: string }
```
Kept: the request shape of `POST /api/reserve` (with `itemSlug` for `treatmentSlug`), the honeypot, the slot re-check before checkout (409 `SLOT_TAKEN`) and after payment, the two cancel tokens, the idempotency key `refund:<id>`, `charge_already_refunded` counted as refunded, gift card holds (confirmed or a checkout younger than `holdMinutes`), fail-open on a calendar outage. Class check: a full booking with doubles of every collaborator: confirmed without deposit, checkout with deposit then `confirmPayment`, slot taken, cancellation by customer late and by owner.

### email-verification
Source: `lib/email-verify-store.ts`, `app/api/email-verify/{send,confirm}/route.ts`, `app/[locale]/gift-cards/page.tsx:110-140,295-320`.
Generalised: the in-process `Map` (lost between serverless instances) becomes a records collection with a TTL index; codes from voucher-codes.
Settings: `codeLength` (6), `expiryMinutes` (15), `cookieName` (identifier, `shop_email_verified`), `cookieDays` (90).
```ts
createEmailVerification(deps: { records; codes; now?; settings? }): { ensureIndexes();
  start(email: unknown): Promise<{ ok: true; email; code; expiresAt } | { ok: false; code: "INVALID_EMAIL" }>;
  confirm(email: unknown, code: unknown, options?: { secure?: boolean }): Promise<{ ok: true; email; setCookie: string } | { ok: false; code: "INVALID_CODE" }> }
normaliseEmail(text): string | null;  verifiedEmail(cookieHeader: string | null, cookieName): string | null
verificationPath(path: string, email, code): string
settingsFrom, installedSettings
```

### staff-access
Source: `lib/admin-auth.ts`, `app/api/auth/route.ts`, `app/api/promotions/auth/route.ts`, the per-route `isAuthed` copies in `app/api/promotions/route.ts`, `app/api/special-pricing/*.ts`, `app/[locale]/page-header.tsx:16-31`.
Generalised: two roles, `admin` and `staff`; admin passes every staff check; fail closed everywhere, with no default PIN; cookie names, lifetime and environment variable names are settings; sessions are HMAC-SHA-256 signatures keyed by the session secret together with the PIN (WebCrypto), so changing either ends them; wrong PINs are limited per role and client address in the records store; PINs of at least 6 characters; constant-time comparison.
Settings: `adminPinVariable` (environment, `ADMIN_PIN`), `staffPinVariable` (environment, `STAFF_PIN`), `adminCookie` (identifier, `shop_admin`), `staffCookie` (identifier, `shop_staff`), `sessionDays` (7), `adminPin`, `staffPin` (secret references).
```ts
export type Role = "admin" | "staff";
createStaffAccess(options?: { env?; settings?; secure?: boolean }): {
  login(role: Role, pin: unknown): Promise<{ ok: true; setCookie: string } | { ok: false; status: 401 | 503; code: "INVALID_PIN" | "NOT_CONFIGURED" }>;
  role(cookieHeader: string | null): Promise<Role | null>;
  allows(cookieHeader: string | null, needed: Role): Promise<boolean>;
  logout(role: Role): string; configured(role): boolean }
parseCookies(header: string | null): Record<string, string>
serialiseCookie(name, value, options: { maxAge?: number; secure?: boolean; httpOnly?: boolean; sameSite?: "Lax" | "Strict" | "None"; path?: string; domain?: string }): string
settingsFrom, installedSettings
```

### cookie-consent
Source: `packages/ui/src/components/cookie-consent.tsx`, `web:.env.example` (analytics only after consent), `app/[locale]/cookies/page.tsx` (categories).
Generalised: the cookie domain becomes the site's parent domain; categories are a setting; framework-free (the application renders the banner).
Settings: `cookieName` (identifier, `shop_cookie_consent`), `maxAgeDays` (365), `categories` (label, `analytics marketing`).
```ts
export type Consent = { essential: true } & Record<string, boolean>;
readConsent(cookieText: string | null, name): Consent | null
consentCookies(consent, options: { name; maxAgeDays; hostname?: string }): string[]   // one for the parent domain when there is one, one host-only
parentDomain(hostname): string | null;  acceptAll(categories): Consent;  rejectAll(categories): Consent;  allows(consent | null, category): boolean
createConsentStore(options: { document: { cookie: string }; name; categories; maxAgeDays; hostname?: string }): { current(); save(consent); subscribe(listener) }
settingsFrom, installedSettings
```

### site-metadata
Source: `app/[locale]/layout.tsx:20-91` (metadata, alternates, JSON-LD LocalBusiness), page `generateMetadata` functions under `app/[locale]/`.
Settings: `businessType` (identifier, `LocalBusiness`; for example `BeautySalon`, `HealthAndBeautyBusiness`, `Store`). `priceRange` (such as `€€`) is an argument: no clod grammar holds it.
```ts
localBusiness(shop: { name; url; telephone?; email?; address?: { street?; city?; postalCode?; country }; geo?: Point; priceRange?; openingHours: string[]; image?; sameAs?: string[] }, type?): object
pageMetadata(input: { title; description; siteName; siteAddress; path: string; language; languages: string[]; defaultLanguage: string; image?: string }): {
  title; description; alternates: { canonical; languages: Record<string, string> }; openGraph: object; twitter: object }
localisedPath(path, language, defaultLanguage): string      // "as-needed" prefix: default language at "/", others at "/<lang>/..."
sitemapXml(siteAddress, entries: Array<{ path; languages: string[]; changed?: Date }>, defaultLanguage): string
robotsTxt(siteAddress, disallow: string[]): string
jsonLdScript(value): string    // safe to embed: escapes "<"
settingsFrom, installedSettings
```

### theme (visual): theme-noir, theme-ivory, theme-sage
Each look is ClodHub's component of `theme-class` 2.0.0 (`com.clodhub/theme` 2.0.0, `authoring/theme-2.0/README.md`), not ours: its token file under `tokens/`, its two font families (SIL Open Font Licence) with their notices under `fonts/`, and web, server, Swift and Kotlin modules. The look answer picks one through the `look` job; the slot is `theme` whichever it is.
Settings: `primaryColour` (label, optional), set by the `accentColour` answer; an accent must read at 4.5:1, with its derived hover and pressed colours.
```ts
tokens(): Tokens;  renderCss(tokens): string;  tailwindPreset(): object;  colourTable(tokens): Record<string, string>
fontFiles(tokens, "web" | "apple" | "android"): { source; destination; digest; licence: { source; destination; digest } }[]
fontFaceRules(tokens, base?): string;  shellAppearance(tokens);  shellPalette(tokens)
```
Swift `ThemeTokens.current`, `Color(ThemeColour)`, `.shell`, `View.themeFont(_:)`, `ThemeFonts.missing()`; Kotlin `ThemeTokens.current`, `shellPalette()`, `ThemeFonts.style(step)`.

### site-host
Source: `next.config.mjs` (security headers), `web:README.md` (Vercel deployment), `web:turbo.json`, `package.json` (scripts), `web:.env.example`.
Settings: `provider` (slug; written by the hosting job: `own-hardware`, `netlify-free`, `netlify-personal`, `vercel-pro`), `siteAddress` (address, `http://localhost:3000`), `accountReference` (slug, `none`), `port` (integer, 3000).
```ts
securityHeaders(siteAddress): Array<{ key: string; value: string }>    // HSTS only for https addresses
nextConfig(base: Record<string, unknown>, options?: { siteAddress? }): Record<string, unknown>   // adds headers(), poweredByHeader false
checkEnvironment(declarations: Array<{ name; secret: boolean; required: boolean; description: string }>, env): { ok: boolean; missing: string[] }
deploySteps(provider, options: { siteAddress; accountReference }): Array<{ description: string; command: string[] }>
providerNotes(provider): string; health(): Response
settingsFrom, installedSettings
```
Suitability profiles (cite limits only from pages you check): `own-hardware` (none), `netlify-free` (free; commercial use allowed; 300 credits a month hard limit), `netlify-personal` (paid), `vercel-pro` (paid). Vercel Hobby is not offered: it is for non-commercial personal use only (https://vercel.com/docs/limits/fair-use-guidelines).

### memory-records (reference component, built first)
Implements records-class. Documents in process memory, one store per `database` per process (a `globalThis` registry, so every Next.js route handler shares it), written through to `<directory>/<database>.ndjson` (default directory `data`; `directory: null` keeps nothing on disk). For own hardware and local trials; not for serverless hosts.
Settings: `database` (slug, `shop`), `uri` (secret reference, not used), `persist` (boolean, true).

### mongodb-records
Implements records-class over the MongoDB Node driver 7 (the application installs `mongodb`; the component imports it lazily). One client per URI per process (`globalThis`, as the source's `mongodb.ts` did in development). String ids, never `ObjectId`. Duplicate key (11000) becomes `RecordsError` `duplicate-key`. `options.driver` (an object with `db(name)`) replaces the client in tests.
Settings: `database` (slug, `shop`), `uri` (secret reference), `uriVariable` (environment, `MONGODB_URI`).
Suites: required-local with the records-class driver double; a `platform` suite against a local `mongod` (`/usr/local/bin/mongod` exists here; run it and report).
Suitability: `atlas-free` (free, 512 MB, 100 operations a second, 500 connections: https://www.mongodb.com/docs/atlas/reference/free-shared-limitations), `atlas-flex` (paid), `own-hardware` (none).

### stripe-payments
Implements payments-class. The class contract is already written: `classes/payments-class/payments.json` (generator `interfaces/payments.py`) and `classes/payments-class/class.json`; the builder writes `classes/payments-class/check.mjs` (simulated mode only) and may refine wording, never the method names or shapes (gift-cards and reservations are built against them at the same time).
Stripe REST with `fetch` and form encoding (`https://api.stripe.com/v1/checkout/sessions`, `/v1/checkout/sessions/{id}`, `/v1/refunds` with the `Idempotency-Key` header); webhook signatures (`Stripe-Signature: t=..,v1=..`, HMAC-SHA-256 of `<t>.<body>`, 300-second tolerance, compared in constant time) with WebCrypto. The source used the `stripe` package. Keep from the source: card payments only, `adaptive_pricing` disabled, the page language, `customer_email`, `{CHECKOUT_ID}` in `successUrl` sent as Stripe's `{CHECKOUT_SESSION_ID}`, an expiry of at least 31 minutes (the source's 35-minute margin, `app/api/reserve/route.ts:347`), `charge_already_refunded` reported as `already: true`, a missing webhook secret refusing every event (`NOT_CONFIGURED`). Simulated mode (`simulate: true`): checkouts kept in the process, `simulated.complete(id)` marks one paid, events signed with the fixed secret `whsec_simulated` by the same scheme, refunds recorded by idempotency key.
Settings: `currency` (slug, `eur`), `secretKeyVariable` (environment, `STRIPE_SECRET_KEY`), `webhookSecretVariable` (environment, `STRIPE_WEBHOOK_SECRET`), `secretKey`, `webhookSecret` (secret references).
Source: `src/lib/stripe.ts`, `app/api/reserve/route.ts:321-362`, `app/api/gift-cards/checkout/route.ts:74-121`, `app/api/gift-cards/webhook/route.ts:7-23`, `lib/reservation-fulfilment.ts:130-139,176-197`, `app/api/reservations/cancel/route.ts:94-111`.
A booking waiting for its deposit never holds its time: availability reads only the busy calendars, which a booking joins once confirmed, so the first deposit paid takes the time and a later one is cancelled and refunded (`slot_lost`). Its view shows `expired` once `checkoutExpiry(createdAt, checkoutMinutes)` passes, the instant the shop gives Stripe as the session's `expires_at`, so the shop needs no `checkout.session.expired` event; a session expired early by hand shows as waiting until then (the recipe tester, 2 December).

### resend-mail
Implements mail-class (`classes/mail-class/`, written by the builder). REST `POST https://api.resend.com/emails` with `fetch` (the source used the `resend` package; `attachments` with `content` base64 and `content_id` for inline images as the source's QR code). Simulated mode: messages go to an in-process outbox (`outbox()`), nothing is sent.
Settings: `senderName` (label, `Shop`), `fromVariable` (environment, `EMAIL_FROM`), `businessVariable` (environment, `EMAIL_BUSINESS`), `apiKeyVariable` (environment, `RESEND_API_KEY`), `apiKey` (secret reference). Addresses come from the environment because no clod grammar holds an email address.
```ts
export type MailMessage = { to: string | string[]; subject: string; html: string; text?: string; replyTo?: string; attachments?: Array<{ filename: string; content: string; contentType: string; contentId?: string }> };
createMail(options?: { env?; settings?; fetch?; simulate?: boolean }): { mode: "live" | "simulated"; from: string; business: string;
  send(message: MailMessage): Promise<{ ok: true; id: string } | { ok: false; code: "INVALID_MESSAGE" | "NOT_CONFIGURED" | "PROVIDER_ERROR"; message: string }>;
  outbox(): readonly MailMessage[] }
escapeHtml(text: unknown): string; isEmailAddress(text: unknown): boolean
```
Class check (simulated): sends land in the outbox in order, invalid messages (no recipient, bad address, empty subject) are `INVALID_MESSAGE` without sending, `from` and `business` come from the environment variables the settings name, escaping.
Source: `lib/email.ts:1-14`, `lib/email-reservation.ts:1-12`, `lib/gift-fulfilment.ts:37-45` (escapeHtml), `app/api/email-verify/send/route.ts:5-6`.

### google-calendar
Implements calendar-class (`classes/calendar-class/`, written by the builder of the calendar pair). Google Calendar REST with `fetch`: a service-account JWT (RS256 with WebCrypto, the private key in PEM from the environment, `\n` escapes accepted as the source does) exchanged at `https://oauth2.googleapis.com/token` for the scope `https://www.googleapis.com/auth/calendar`, then `POST /calendar/v3/freeBusy`, `POST /calendar/v3/calendars/{id}/events`, `DELETE /calendar/v3/calendars/{id}/events/{eventId}`. The source used `googleapis`. Simulated mode keeps events in the process.
Settings: `clientEmailVariable` (environment, `GOOGLE_SERVICE_ACCOUNT_EMAIL`), `privateKeyVariable` (environment, `GOOGLE_PRIVATE_KEY`), `privateKey` (secret reference), `colour` (identifier, `c9`: the source's colorId 9).
Source: `lib/google-calendar.ts:1-92,224-402`.

### records-calendar
Implements calendar-class over `com.clodhub/records` (optional requirement; without a store it keeps events in the process): the shop's own calendar, no outside account. Collection `calendarEvents` (setting `collection`, identifier). Adds `ics(calendar, from, to)`: iCalendar text (RFC 5545) so the owner subscribes from any calendar application; the storefront serves it at a secret address.
Settings: `privateKey` (secret reference, not used; the class declares it), `collection` (identifier, `calendarEvents`).

calendar-class interface (both implementations):
```ts
export type BusyBlock = { start: string; end: string };   // ISO instants
createCalendar(options?: { env?; settings?; fetch?; records?: { collection(name) }; now?; simulate?: boolean }): {
  kind: string;
  busy(query: { calendars: string[]; from: Date; to: Date }): Promise<BusyBlock[] | null>;   // null: unavailable or nothing configured
  createEvent(event: { calendar: string; start: Date; end: Date; summary: string; description: string; timeZone: string }): Promise<{ id: string; link: string | null; calendar: string } | null>;
  deleteEvent(event: { calendar: string; id: string }): Promise<boolean> }
```
A calendar is named by an id the owner chooses (records-calendar: any identifier such as `bookings`; Google: the calendar's id). Class check (simulated): an event created on one calendar is busy on that calendar and not on another, busy only within the queried range, deleted events are no longer busy, an unknown event delete is false, an empty calendar list gives `[]`.

## Stopgaps

Each one stays only until the rule or tool named changes; then it comes out.

| Stopgap | Why | Remove when |
|---|---|---|
| memory-records declares the `uri` secret reference and never reads it | the fit rule needs every class setting from every implementation (`_fit` in `recipe.py`, `fit` in ClodHub's `catalogue.ts`) | a class can mark a setting as one an implementation may leave out (ClodHub backlog, "A second recipe") |
| records-calendar declares the `privateKey` secret reference and never reads it | the same fit rule (calendar-class lists Google's key) | the same change |
| google-calendar declares an optional `records` requirement (it keeps a copy of its events there) | a recipe connection to a slot must name a port of the filling component, else the install fails with "unknown port" (`connections()` in `recipe.py`, `validate_design`) | connections name the class's ports and are left out for a component without the port (same backlog entry); then decide whether the event copy stays |
| contact email, phone, address and time zone are questions without settings; the agent writes the answers into `content/shop.json` | no setting grammar holds an email address, a phone number, an IANA time zone or free text | the `email`, `phone` and `timezone` grammars exist (next round); free text after ClodHub designs how each kind of file takes it |
| the site address is two questions, `siteAddress` (own machine, with a default) and `publicAddress` (Netlify or Vercel, required), writing the same settings | a question's `ask` level and default cannot depend on another answer | a question can take its default or `ask` level from a condition |

## Recipe

- `recipe.json` format 2: slots for the 24 slots above; `includedWhen`: gift-cards and email-verification `giftCards`; promotions `promotions`; member-pricing `memberPricing`; home-visits `booking && homeVisits`; reservations, appointment-slots, booking-policy, payments, calendar `booking || giftCards || promotions` for payments and `booking` for the rest; voucher-codes and fair-shuffle `giftCards || memberPricing`.
- Jobs: `hosting` (slot site-host; candidates site-host profiles own-hardware, netlify-free, netlify-personal, vercel-pro; override question `hosting`), `records` (slot records; memory-records `own-hardware` only when `hosting == 'own-hardware'`, mongodb-records `atlas-free`, `atlas-flex`, `own-hardware`; override question `database`), `calendar` (slot calendar; records-calendar `shop`, google-calendar `google`; override question `calendar`).
- Questions: shop name, languages and default language, currency, look and accent colour, features (booking, home visits, gift cards, promotions, member pricing), deposit percent, free cancellation hours, lead days, home visit radius and fee, scale, hosting and its account, site address, database and its reference, calendar, payment and mail key references, admin and staff PIN references, and the content answers (contact email, phone, postal address, time zone) that have no settings and go into `content/shop.json`.

## Application-specific component (the storefront)

Next.js 15.5.12, React 19.2.4, next-intl 4.8.3, Tailwind 3.4.19, TypeScript 5.9.3, mongodb 7.1.0, leaflet 1.9.4 and react-leaflet 5.0.0, qrcode 1.5.4 (the versions the source runs). One Next.js project at the application root; components install in `components/<slot>/` inside it and are imported as `@/../components/<slot>/{web,server}/index.ts` only through `src/features/*.ts` adapters. Each optional feature has a stand-in adapter (`withoutComponent`) so pages compile when the feature is left out. Pages and API routes are the source's, generalised: brand, contact and hours from `content/shop.json`; catalogue from `content/catalogue/`; texts in `messages/<lang>.json`; legal pages from `content/legal/<page>.<lang>.md`; emails rendered by `src/emails/*.ts`.

## A generic shop (George, 1 December)

The recipe must install a generic version of the app that still works: no domain of the source in its content, its models or its look. Extraction changes the implementation where it carries the domain; it does not keep the app as it was.

- **The catalogue model carries no domain.** An item is a title, a summary, its options (length and price), an image and a list of sections, each a heading with paragraphs and bullet points, in the content's own words. The fixed sections (benefits, what to expect, recommended for, aftercare) go. shop-catalogue-class becomes 2.0.0 and shop-catalogue 0.2.0. Every component requiring `com.clodhub/shop-catalogue` takes the new version. The API document `shop-catalogue-http` becomes 2.0.0, and the website and the apps show the sections as they come.
- **The example content is placeholders.** It is written by `authoring/make_example_content.py`, in four languages:
  - "Example Shop" with a lorem ipsum tagline and description;
  - categories and services named as examples ("Example service 1" and the like, in each language), with lorem ipsum summaries and sections under generic headings;
  - round prices;
  - an about page, legal page skeletons with their usual headings, testimonials by "A. Customer", all lorem ipsum.
  - **Images:** neutral placeholder images (hero, logo, a picture per category and service), generated, the same for every look.
- **Placeholders are marked, and a live shop refuses them.** Every example file carries a marker. The content step refuses to build a live shop while any marker remains, naming the files. The instructions tell the agent to replace each file with the shop's own, or remove it, and then remove the marker.
- **No domain words in the shop's texts or the recipe:** the UI texts, the recipe's summary, tags and question texts, the default business type (`LocalBusiness`), and the example answer sets' names and shops.
- **The theme follows ClodHub's theme class** (proposed to @my:clodhub-dev, 1 December). `com.clodhub/theme` 2.0.0 would hold plain design tokens: core colour roles plus extra named colours, scheme, fonts with their files, type scale, spacing, radii and shadows. OurPoker's animated background would move to a class of its own. The shop's looks would become theme components implementing it, chosen by the look question as the hosting job chooses a component. The hosts would then take the shop's theme directly. Until ClodHub decides, `site-theme` stays as it is. The drafts are in `authoring/theme-2.0/`, under ClodHub's review.
- **The theme, icons and shop files** follow in "Shared foundations in the shop" below.
- **Tests and screenshots** read the shop they run against rather than naming example items. The 12 package images are taken again on the placeholder shop.
- **Versions of 0.3.0, published on clodhub.com on 2 December with George's go:** the recipe from tag v0.3.0 (e3f90e9), archive digest `80c92050…`, and the 27 changed components from their pushed commits.
  - **The recipe:** 0.3.0. It names translations 0.14.0, which ClodHub published the same day, before it.
  - **Components at 0.3.0:** email-verification, reservations, site-host and staff-access.
  - **Components at 0.2.0:** the other 23 that changed.
  - **Unchanged:** voucher-codes, still at 0.1.0.
  - **Classes:**
    - **At 2.0.0:** shop-catalogue-class and reservations-class, with their types at 2.0.0.
    - **At 1.1.0:** appointment-slots, basket, calendar, cookie-consent, device-calendar, email-verification, gift-cards, home-visits, mail, member-pricing, payments, promotions, records, site-host, site-metadata and staff-access. Of their types, appointment-slots, calendar, home-visits, mail, site-host and site-metadata are at 1.1.0; the others are unchanged.
    - **Unchanged at 1.0.0:** booking-calendar, booking-policy, booking-reminders, customer-wallet, money, opening-hours, site-theme and voucher-codes.

    The 18 changed class folders reach clodhub/classes in one pull request.
  - **The apps:** they show the sections. Their next slice gives them their own design, makes their interface tests read the shop, and retakes their screenshots. They must ship with `shop-catalogue-http` 2.0.0.
- **0.4.0 (George, 2 December):** 0.3.0 with the payments fix only: stripe-payments 0.3.0, whose Checkout sends `managed_payments[enabled]=false`, since Stripe refuses every website payment of an account that has Managed Payments on by default. Another builder makes it on its own branch from tag v0.3.0.
- **0.5.0, the recipe on `main`, not published:** it carries the icons, the shop files, the forms, the hosts' upload limit and the payments fix (stripe-payments 0.3.0, commit 3fe71f1, archive `f1676c43…`), and the theme on its branch (`theme-2.0`) joins it at 0.5.0. `npm start` and `npm run dev` listen on `localhost` only, and the trial and `try_install.py` check it (FINDINGS 57).
- **Declared folders (0.5.0, manifest format 5; ClodHub's request, FINDINGS 58):**
  - Build folders: `node_modules`, `.next`, `src/generated`, `public/theme-fonts` (the look's web fonts, which `scripts/theme-fonts.ts` writes whole before each build), `.netlify`, `.vercel`, `apple/build`, `android/.gradle`, `android/.kotlin`, `android/build` and `android/app/build`.
  - A runtime folder: `data`, which holds the records file and, through `src/features/files.ts`, the uploads that filesystem-objects keeps in `data/files`.
  - clod leaves them out of its snapshots, the owner's approval and its verification copies, and an update moves them into the new version, so the shop is verified and updated with them in place.
  - Unmanaged ordinary files, which verification records and updates copy: the owner's `content/` and `public/`, `next-env.d.ts`, and the apps' generated sources (`android/gradle/`, `android/app/src/main/assets/`, `android/app/src/main/java/.../generated/`, `res/mipmap-anydpi-v26/`, `res/values*/`, `apple/Shop/`, `apple/Shop.xcodeproj`, `project.yml`, `tests.yml`, `ExportOptions-*.plist`). Declaring a folder inside the apps' sources would stop the recipe from ever shipping a file there, and the Xcode project's name comes from apple-host's `scheme`, which each shop sets.
  - A declaration can be added later, never removed, renamed or narrowed.
- **Updates end with `clod finish-update`:** it keeps the report in `.<APP>.clod-reports/` and removes the old version's backup. It replaces deleting a simulated shop's transaction folder (FINDINGS 55). That deletion is left for an update made with 0.4.0's or earlier steps, which finish-update refuses once its shop was rebuilt or run, and for an apply that `clod recover` reversed.

## Shared foundations in the shop (ClodHub's round, 1 and 2 December)

George authorised ClodHub's foundation round: themes, icon collections, forms, transactional email and object storage. The shop is the reference application for their substitution proofs, so each joins it as a slot the proofs can swap with no change outside the slot's folder. This work starts after the generic batch is committed.

- **Theme** (slot `theme`): the look components `theme-noir`, `theme-ivory` and `theme-sage` replace `site-theme`, chosen by the look answer through a job, as in `authoring/theme-2.0/` section 3. Prepared on the branch `theme-2.0` against ClodHub's package candidates of `theme-class` 2.0.0 and its looks; ClodHub publishes them and refreshes the class copies at its switch with OurPoker.
  - **Storefront files:** `src/features/theme.ts`, `src/app/[locale]/layout.tsx` (the `@font-face` rules), `tailwind.config.ts`, `src/app/globals.css`, `src/middleware.ts` (the fonts' addresses), and `scripts/theme-fonts.ts`, which copies the look's web fonts into `public/theme-fonts/`. `rename_theme_classes.py` renames the colour classes by README 2.2, again for pages added on main.
  - **Apps:** `apple/generate-project.ts` and `android/generate-project.ts` deliver the look's fonts and stop writing `ShopTheme` files; `Look.swift` and `Look.kt` read the theme's own Swift and Kotlin.
- **Icons** (slot `icons`, `icon-collection-class` 1.0.0, web only): lucide-icons 0.1.0 is preferred, and tabler-icons 0.1.0 is chosen by the answer `icons` (`lucide` or `tabler`, default `lucide`) through the job `icons`. Both have one profile, `any`, which an answer cannot name, so each candidate has an `includedWhen` on the answer. The slot is named apart from its class (`CLASS_OF` in `make_recipe.py`), and the storefront's port is `icon-collection`.
  - **Storefront files:** `src/features/icons.ts` with its stand-in, and `src/ui/icon.tsx`.
  - **Drawn on the server:** a collection is 0.5 MB (lucide) to 1.7 MB (tabler) of JSON, so `src/ui/icon.tsx` is a server component, and a page hands its client components the drawn icons as props. The stand-in draws nothing, and an icon that stands alone shows its label as text.
  - **What uses it**, with only the twelve common names in `classes/icon-collection-class/icons.json`:
    - the header's menu button: `menu` and `x`, each labelled from `Header.openMenu` and `Header.closeMenu` in the shop's language, and the button named by them alone;
    - beside their text, hidden from assistive technology: booking (`calendar`) on the home page's booking button and a service's book button; basket (`shopping-cart`) on the booking page's basket; back (`arrow-left`) on the back buttons of the booking and gift card forms and the success pages' links home; confirmation (`check`) on a confirmed booking and a bought gift card.
  - **What stays as it is:** a catalogue item's `icon` stays an image, and the apps keep their platform icons.
  - **With the first app** (ClodHub, 2 December), when the recipe gains its `targets` question:
    - the slot gets `includedWhen: "'web' in targets"`;
    - the application's `icon-collection` requirement becomes optional;
    - the native adapters keep native icons.

    Not before: a condition naming `targets` needs that question to exist. The evaluator checks only the selected platforms, so a web-only icon provider still fits a design that also builds apps.
- **Shop files** (slot `files`, `object-storage-class` 1.0.0, server only, optional): staff upload pictures and documents that pages and promotions can show.
  - **When it is installed:** only when the answer `files` is `yes`; the default is `no`. The slot is named apart from its class, and the storefront's port is `object-storage`.
  - **Which component**, by the job `files`:
    - filesystem-objects 0.1.0 on the owner's machine, in `data/files/` under the application, beside the records file (runtime data, which updates keep);
    - s3-objects 0.1.0 on Netlify or Vercel, whose file systems do not last. The shop's variables are `S3_BUCKET`, `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and, for temporary keys, `S3_SESSION_TOKEN`. s3-objects reads the bucket and endpoint under those names by default; the adapter hands it the region and keys under the names it reads by default (`AWS_REGION` and the rest) in the `env` it passes, so the host's own `AWS_` values never reach it. Netlify keeps the `AWS_` names for its functions, and Netlify and Vercel both put values of their own in them. The recipe cannot set s3-objects' variable settings instead, because the files slot's configuration also reaches filesystem-objects, which clod then refuses (FINDINGS 51). The variables are kept in the hosting's environment and never in files.

    Either can be substituted: both take the class's common context (`object-storage-class` 1.0.0, reference `4fee9dad…`), and the adapter passes every store the same one, `{simulate, directory: data/files/, env}`.
  - **Live requests are opt-in:** a simulated shop on Netlify or Vercel passes `simulate: true`, an in-memory store with no network. On the owner's machine a store is not simulated, so the files are kept as the records are, in any shop. A live store creates the client only when every variable is set; otherwise the files page says storage is not set up.
  - **The staff page `admin/files`:**
    - **What it does:** lists files (newest first, a page at a time), uploads them and deletes them.
    - **What it accepts:** PNG, JPEG, WebP or PDF, recognised by their first bytes. Never SVG or HTML.
    - **How large:** at most 5 MB on the owner's machine, and 4 MB on Netlify or Vercel (ClodHub, 2 December), so the request, the form around the file included, stays below their limit of about 4.5 MB. The limit follows the hosting answer, through site-host's `provider` setting (`src/features/host.ts`); the page states it, and the refusal names it, in the shop's language.
    - **Keys and metadata:** each file is stored as `files/<slug>-<six random characters>.<extension>`, with `name` and `uploadedat` metadata.
    - **Protection:** a staff session is required (the admin's for export and import), an upload, deletion or import asked with a staff cookie from another site's page is refused, as every change on the shop's staff routes is, and each session may upload 30 files an hour, refused uploads not counted.
  - **Showing a file:** `GET /files/<name>` serves it with:
    - its stored type;
    - `X-Content-Type-Options: nosniff`;
    - `Content-Security-Policy: sandbox`;
    - `Cache-Control: public, max-age=86400`;
    - an `ETag` from its digest.

    A missing file, or a shop without the slot, gives 404. Content refers to a file as `/files/<name>`.
    The body is streamed, since Netlify and Vercel refuse a buffered response above about 4.5 MB.
  - **Moving between providers:** `npm run files:export -- FILE` and `npm run files:import -- FILE`, the class's streamed export and import, keep bytes and metadata. They work through the running shop (`SHOP_URL`, `ADMIN_PIN`), since a simulated store lives in the server's memory: `GET /api/files/export` streams the records, and `POST /api/files/import` takes them in parts of about 4 MB, refusing a part whole when a record is not one of the shop's files (its name, type by first bytes, size and digest).
    - **An import too large for the host:** on Netlify or Vercel the import takes a request of at most 4 MB, which `GET /api/files/import` (the admin's) tells the script, and refuses a larger one (`TOO_LARGE_FOR_HOST`). The export holds a file's bytes a third larger, so a file above about 3 MB does not fit: `npm run files:import` then imports nothing, names each such record, and points to `npm run files:import -- --direct FILE`. There is no staff import page: the import is the admin route and this script.
    - **`--direct`:** run in the shop's folder, the script imports into the store itself, with no host in between: `data/files/` on the owner's machine, or the bucket of a live shop on Netlify or Vercel, with the five `S3_` variables set there as the host has them. A simulated shop keeps its files in its server's memory, so `--direct` refuses it.
  - **Files:**
    - `src/features/files.ts` with its stand-in;
    - `src/app/[locale]/admin/files/page.tsx` and its client component `files-admin.tsx`;
    - `src/app/api/files/route.ts` (list, upload), `src/app/api/files/[name]/route.ts` (delete), and the admin's `src/app/api/files/export/route.ts` and `src/app/api/files/import/route.ts`;
    - `src/app/files/[name]/route.ts`;
    - `scripts/files-export.ts`, `scripts/files-import.ts` and `scripts/shop-session.ts` (the admin sign-in);
    - `tests/files.e2e.test.ts`;
    - shared: `src/middleware.ts` leaves `/files/` to the route, `next.config.mjs` stops webpack bundling a component's `new URL(path, import.meta.url)` (filesystem-objects' default folder), and `src/features/access.ts` exports `sessionOf`, the session an upload counts against.
- **Forms** (slot `forms`, `form-class` 1.0.0, web only, in every design): radix-forms 0.1.0 is preferred, and base-forms 0.1.0 is chosen by the answer `forms` (`radix` or `base`, default `radix`) through the job `forms`, as the icons are. The slot is named apart from its class, and the storefront's port is `form`. Every shop has staff pages behind the PIN, so every design has the slot.
  - **The class is ClodHub's second refresh of 2 December** (reference digest `180fd389…`, which the recipe bundles and checks). A field may carry `autocomplete` and `inputMode`, passed through unchanged, and `handle.focus(name)` focuses an enabled field. An `onSubmit` that returns a promise keeps the form busy, with its button disabled, until the promise settles, and a submission meanwhile is refused; validation stays synchronous. Each of the shop's handlers catches its own request errors and shows them outside the form, so its promise never rejects.
  - **The staff PIN** (`src/ui/pin-gate.tsx`): a password field with `inputMode="numeric"` and `autocomplete="current-password"`. The limits and messages are the same as before: a wrong PIN, too many tries (with the minutes to wait), sign-in not set up, and a failed sign-in show below the form. An empty PIN is refused in the form, with "That PIN is not right.", and sends nothing.
  - **The staff desk's gift card lookup** (`src/app/[locale]/admin/gift-cards/desk.tsx`): one text field for the code, with `autocomplete="off"`.
    - The form's name, the field's label, its description (the code's form, `XXXX-XXXX-XXXX`, from voucher-codes' settings) and every message come from the shop's texts in each language.
    - A pattern takes the code's characters in either case, with the spaces or dashes people type between them, as voucher-codes reads a code; the code is made upper case on submit.
    - `onSubmit` returns the lookup's promise. A status line outside the form says a lookup is running, and a failed request shows below the form.
    - The QR code's link (`?code=`) fills the field when its code is made of a code's characters, and looks it up.
    - The code field has focus when the page opens (`handle.focus`, through `src/ui/form.tsx`'s `focus`).
    - **What it loses, because the class does not offer it:** upper case as you type (the field shows capitals by its style, and the value becomes upper case on submit).
  - **The member sign-up** (`src/app/[locale]/inscribe/[sessionId]/sign-up.tsx`):
    - the name, with `autocomplete="name"`, in a field named `fullName`, since the class refuses a field named `name`;
    - the email, a field of type email, with `autocomplete="email"`;
    - the same messages as before in each language, for a missing name and for an email the shop does not take (its own rule, beside the class's);
    - "Sending…", the request's errors and the expired sign-up shown outside the form. The waiting and approved states are as before.

    The booking and gift card forms keep their own controls, because they need dates, choices, amounts and a terms box, which the class does not offer.
  - **Storefront files:**
    - `src/features/forms.ts` with its stand-in: it loads the provider's bundle, which carries its own React, only when a form is mounted;
    - `src/ui/form.tsx`: a client component that mounts the form in its own element, destroys it on cleanup, and styles what every provider renders (labels, controls, descriptions, errors with role alert, the submit button, disabled while a submission is pending), since the class applies no stylesheet;
    - `src/ui/pin-gate.tsx`, the desk and its page (with `cardCodeForm()` in `src/features/gift-cards.ts`), and the sign-up;
    - `tests/forms.e2e.test.ts`, which drives the three forms in Chrome without a window through `tests/chrome.ts`, holding, failing or answering their requests in the browser.
- **Proofs:**
  - **Answer sets:**
    - `members-and-mongodb-on-own-machine` installs files with filesystem-objects on the owner's machine;
    - `files-on-netlify-trial`, the one set added, installs them with s3-objects on Netlify, simulated. It offers no booking, gift cards or promotions: their tests count clients by the address this machine's proxy writes, and a shop made for Netlify counts by Netlify's header, which a request here lacks;
    - `home-visits` chooses tabler-icons;
    - `gift-cards-only` chooses base-forms.
  - **Each provider swap must keep the shop working with no file changed outside the slot:** lucide-icons and tabler-icons, radix-forms and base-forms, filesystem-objects and s3-objects (through export and import), resend-mail and postmark-mail, and the dark and light looks.
  - **The e2e tests check:**
    - each icon drawn by the installed collection, the menu's two with their labels in every language the shop offers (`tests/icons.e2e.test.ts`);
    - every refusal on the files page, and a round trip through the shop's scripts (`tests/files.e2e.test.ts`);
    - a round trip between the two storage providers, with identical bytes and metadata: with `FILES_EXPORT`, the files test's first half exports from one shop and its second half imports into the other;
    - the three forms with the installed provider, in Chrome (`tests/forms.e2e.test.ts`): their texts in every language the shop offers; the fields' `autocomplete` and `inputmode`; what each refuses before any request; Enter submitting; a second submission refused while the first is pending, with the form busy and its button disabled; a request error shown below the form and recovered from; the PIN's messages for a wrong PIN, too many tries, sign-in not set up and a failed sign-in; a card the admin gave found by its code typed in lower case with spaces, and an unknown code not found; a sign-up that then waits for the shop, and an expired one.
  - **Our proofs (2 December, the workspace's clod):** every proof ran from the store of the ten-set install proof (`try_install.py`, all ten sets passed), which packed, signed and reviewed the recipe archive `cc5bd05d…` once; each proof's locks name that archive.
    - **Icons:** the default answers with lucide-icons, then `--substitute icons=tabler-icons@0.1.0` and an update in place: only `components/icons/web/icons.json` and clod's records changed, and the shop built and passed its icons (4) and site (2) tests.
    - **Files, from filesystem-objects to s3-objects:** clod refuses the update in place (`storage-migration-required`: filesystem-objects declares the runtime folder `components/files/data`, and an update may not remove one). The substituted design installed anew differs from the first install only below `components/files/` and in clod's records. On the owner's machine s3-objects is not simulated, so this shop kept its files in an S3-compatible service the proof ran on 127.0.0.1, with made-up keys. The first shop's export imported into it gives the same files: each served at `/files/<name>` with the exported SHA-256, size and type, and listed with its name and upload time; exported again, the records equal the imported ones whole, bytes and metadata. Its files (13 passed, 6 skipped), icons (4) and access (96 passed, 63 skipped) tests passed.
    - **Files, from s3-objects back to filesystem-objects:** the update in place is allowed and changes only `components/files/` and clod's records; the S3 store's export (eight files) imported after it gives the same files, compared as above, in `data/files/`.
    - **Files kept by an update:** the first shop, updated in place with tabler-icons, kept its four files in `data/files/` byte for byte (each record file, bytes and metadata, compared byte for byte), and served each with the exported bytes, compared byte for byte, and its type.
    - **Mail, from resend-mail to postmark-mail 0.1.0:** the default answers, simulated.
      - The e2e files that read the outbox (access, api, booking, gift cards, promotions) and the site's passed with resend-mail. `--substitute mail=postmark-mail@0.1.0` and an update in place changed only the three files of `components/mail/server/` and clod's records, and left `data/`, the shop's records from the first run, byte for byte the same; `clod verify --trusted` passed without `--allow-network`.
      - `data/` was cleared after that check and before the second run, so both runs started from the same empty records: with the first run's bookings kept, the second run's bookings find those times taken and take later ones. The same files passed with postmark-mail.
      - Each run's outbox is saved whole: recipients, reply-to, subject, text, HTML, and each attachment's name, type, content id, size and SHA-256. The two were compared whole and in order after normalisation rules that replace only what differs by design, each kind with its own numbered placeholder and the same value with the same placeholder within a run: a cancellation link's token, card and pack codes, email confirmation codes, the test run's own token in addresses, dates, times, record ids, and the bytes of the QR code attachment, which holds a card's code. Result: 92 messages in each run, and no difference. No message had a text part, and the only attachments were 11 QR codes in each run.
      - Outgoing connections were refused in the shop's node processes (its builds, servers and tests: 64 processes over both runs) by a guard loaded through `NODE_OPTIONS`, and none was attempted. This is not a machine-wide guarantee. The guard's own test, saved with the proof, refused six outside names and addresses on each of the eleven paths it covers, `net.connect`, `tls.connect`, `http.get`, `https.get` and `fetch` among them, and reached this machine. It does not cover programs that are not node, node processes started without the guard, sockets made from an open file descriptor, or node internals that bypass `net`, `tls`, `dns` and `dgram`.
    - **Forms, from radix-forms to base-forms:** the default answers, simulated, with no payment or mail key in the environment. `--substitute forms=base-forms@0.1.0` and an update in place changed only `components/forms/web/form.mjs` (the two providers' `index.ts` and `form.d.mts` are the same) and clod's records; `clod verify --trusted` passed; the shop built, and the forms (9), access (132 passed, 27 skipped), gift card (9), member pricing (5) and site (2) tests passed before and after.

## Native apps (requested 26 November; part of the first published version, built on the renamed shared components)

George, 26 November: no separate website release; the website and the apps are published together as one first version. Local commits are allowed (the website version is commit 8e8f26d); nothing is pushed or published without his go.

George wants native apps like McInPoker's on its platforms, with the website's features and features only an app can give: booking reminders, the customer's bookings and gift cards kept on the phone, Apple Pay, a native booking calendar. The web-view shells planned first are dropped.

### Architecture: McInPoker's
- **One server, the rules written once.** The 24 components keep their server logic in TypeScript; nothing about prices, free times, deposits, refunds, codes or member prices is written again in Swift or Kotlin.
- **Each feature owns its HTTP routes, as an interface type of their own** (@my:clodhub-dev, 26 November; taken because a later recipe then reuses booking, gift cards and the rest with their native decoders). Beside `com.clodhub/<x>` for the module calls, the feature's class provides `com.clodhub/<x>-http`, port id `<x>-http`, whose document is OpenAPI 3.1 (`classes/<x>-class/<x>-http.json`) with JSON fixtures as its examples. Only a provided type's document counts in the fit rule's digest comparison, the catalogue's interface digests and modules, and the `provides=` and `requires=` filters, so a second document under one type would bind nobody but the class's own check.
  - **The component** holds the handlers (`(request, services) => Response`, with error texts, staff authorization and money formatting passed in) and the decoders generated from the document, recorded as the type's entry modules: TypeScript, Swift (inside a caseless `enum <Owner>HTTP`, because every component's Swift shares the app's module) and Kotlin.
  - **The class's check** runs the fixtures against each implementation.
  - **The recipe's own component** mounts the handlers under `/api/v1/`, requires every `<x>-http` its screens call (so the design's diagram and connection checks show which server serves them), and owns only `GET /shop` and `POST /wallet` (`com.clodhub/webshop-http`).
  - **Costs:** an endpoint change is a new class version once published, and about nine components gain a second provided type and Swift and Kotlin modules. No class provides two types yet; ClodHub says its tools loop over every provided type, and asks to hear which tool trips if one does.
  - **Until the move,** the documents (`implementation/api/v1/<x>-http.json`), handlers and fixtures live in the recipe, one set of files per owner, so each moves into its class and component whole. Prices travel as minor units with the text already formatted for the asked language, so no client formats money.
- **Generated once, delivered to every platform:** the look (the theme component's tokens: CSS on the web, its own Swift and Kotlin in the apps), the texts (translations' generator: `strings.json`, `Localizable.xcstrings`, `strings.xml`) and the catalogue (a JSON snapshot each app caches for browsing offline).
- **Screens per platform** in the recipe's own component: SwiftUI (iPhone, iPad, Mac through Mac Catalyst, Apple TV), Compose (Android), React (the website; and a Vite build of the same React screens packed by windows-desktop for Windows). Screens are the only code written once per platform.
- Considered and not taken: Compose Multiplatform would share screens between Android and iPhone, but apple-host builds Swift sources with XcodeGen, it does not run on Apple TV, and the shop would be the only recipe on a second set of screen tools. McInPoker's own rules components (poker-hand-ranking, poker-odds, turn-engine, chip-ledger) are server-only TypeScript, and its client-facing ones (holdem-rules, tournament, realtime-rooms) add one Swift and one Kotlin file each: the same split as here.

### Components
Unchanged in role (server or website only): records, mail, calendar, opening-hours, appointment-slots, booking-policy, home-visits, fair-shuffle, voucher-codes, email-verification, promotions, member-pricing, money, site-metadata, site-host, cookie-consent.

Extended:
- **payments:** PaymentIntents beside Checkout, the `payment_intent.succeeded` webhook, and a native payment sheet on Apple (Stripe's iOS SDK: cards and Apple Pay) and Android (cards and Google Pay), with a simulated sheet when the site is not live. Apple Pay needs an Apple merchant identifier in the Apple team that signs the app, with Stripe's certificate.
- **reservations, gift-cards:** a booking or gift card paid from an app; the customer's bookings and cards found by a verified email address, for an app installed later.
- **staff-access:** a bearer token beside the cookie, for staff signed in on an app.
- **theme** (theme-noir, theme-ivory, theme-sage): Swift and Kotlin modules, and each look's font files (SIL Open Font Licence) for every platform; the website copies its web fonts to `public/theme-fonts/` at build time.
- **shop-catalogue, basket:** Swift and Kotlin models of the catalogue snapshot and the basket kept on the device.

New, each with web, Apple and Android modules and shared fixtures:
- **booking-calendar** (visual): the month with its open days, then the free times of a day; also the customer's own bookings by month.
- **booking-reminders:** local notifications before each booking (lead times as settings), cancelled with the booking; no server. On the website: none, or email reminders once site-host can run scheduled jobs.
- **device-calendar:** a booking added to the phone's or computer's calendar (EventKit write-only access, Android's calendar insert, an `.ics` file on the web and Windows).
- **customer-wallet:** the customer's bookings (with their cancel links), gift cards, packs and member codes kept on the device, the secrets in the Keychain or Android's encrypted storage; refreshed from the server; imported by a verified email address.
- **code-scanner** (staff, optional): the camera reads a gift card's or member's QR code at the desk.
- **wallet-passes** (optional): gift cards and bookings as Apple Wallet and Google Wallet passes, signed on the server (needs a pass certificate and a Google Wallet issuer account).

Shared hosts and delivery: apple-host, android-host, windows-desktop, store-update, and the workflows and ourapps.app delivery components ClodHub plans to split out of ourapps-release (root `backlog.md`; name the slot with that split in mind).
- **Theme (@my:clodhub-dev, 26 November; superseded 2 December):** the hosts require the shared `com.clodhub/theme` 2.0.0, which the shop's look components provide (`authoring/theme-2.0/`). Since 2 December, the host candidates implement host classes 1.2.0 and shell interfaces 1.1.0. These declare the options an application passes:
  - font records and the application root;
  - web font rules;
  - Android's scheme and palette.

  With the theme migration, the apps move onto apple-host and android-host. `generate-project.ts` passes the look's values through those options, never patching host files, and the apps' own `ShopTheme` files go.
  - **apple-host 0.13.0:** it takes `appearance: {scheme, background}` and `ShellConfiguration(..., background:)`.
  - **OurPoker's pattern, which the apps follow:** it builds complete native projects inside declared generated-project folders, with `applicationRoot: "../.."`.
- **Windows:** windows-desktop's normal packed-build mode (the React screens inside the program, talking only to the shop's server); no remote-page mode, which ClodHub keeps out for security.
- **ourapps-release targets:** `ios`, `android`, `macos`, `tvos` (the display) and `windows` (the packed screens, through its platform packages workflow), each only when the shop's answers include that app; never `web`, since the website is the live site, listed by its address (@my:clodhub-dev, 26 November).
- **The website's listing on ourapps.app waits for the split:** ourapps-release sets `install.pwa` only from its own web build, so the shop's address needs the new web-address setting of the delivery component (next round). Until then the recipe answers `targets` with the apps only (never `web`), `storeCredentials` and `androidSigning` with the owner's secret names, `webDeploy` and `hostingAccount` with `none`, and keeps the site address ready for that setting. Workflows and `release/app.json` are shipped by the recipe or made with `renderRelease` at build time (ourapps-release's CONTRACT.md). Never patch a file ourapps-release installs: clod records each installed file's owner and digest, so a patched file fails `verify` and blocks every later update.

### Platforms
- iPhone and iPad, Mac (Mac Catalyst), Android: the customer app (catalogue, booking, gift cards, packs, member prices, wallet, reminders, calendar, Apple Pay or Google Pay) and a staff mode (PIN sign-in, desk, scanner, opening hours).
- Apple TV: an in-shop display (promotions, today's free times, a QR code to book); tvOS has no web view and no payment sheet.
- Windows: the React screens packed by windows-desktop, with notifications and `.ics` files. windows-desktop's page rules (`implementation/desktop/src/policy.cjs`) allow only the program's own scripts and frames, no form posts, and images only from the program, `data:` and `blob:`; requests may go to any https address. So the Windows screens pay through Stripe Checkout opened in the browser (an allowed external origin) and then read the booking's status, and show the catalogue's images fetched from the shop's server as blobs.
- Web: the website as now, installable, with the same wallet in the browser's storage.

### Questions the recipe adds
`targets` (with the first app; a set of `web`, `ios`, `macos`, `android`, `tvos`, `windows`; `web` always, since the website is the shop's server; it replaces the planned `apps` question because clod takes the chosen devices only from the answer named `targets`, and without it every platform of the recipe counts as chosen for doctor, verify and the build; its effects set `ourapps-release.targets` without `web` and `apple-host.targets`, as OurPoker's do), `reminders` (lead times), `walletPasses`, `staffApp`, `bundleId`, and the delivery questions (`publish`, `repository`, `storeInvitation`, references for signing and store credentials); `applePayMerchant` (the merchant identifier) when `live` and `ios` or `macos`; `googlePay` (yes once Google approved the app) when `live` and `android`.

### The owner's instructions for the apps
`authoring/instructions/apps.md` (written 26 November from @my:store-dev's and @my:clodhub-dev's answers and Apple's, Stripe's and Google's pages): the shop's own Apple membership (organisation in its legal name, D-U-N-S Number, guideline 4.2.6), ourapps.app's sign-in and keys, Apple Pay's one-time steps, the Android signing key kept for good, Google Play as the owner's step, and Google Pay's approval. `write_instructions.py` fills it into INSTRUCTIONS.md under a new `<!-- apps -->` marker when the recipe gains the `apps` question.
- **Google Pay, two ways** (Google's production access page, read 26 November, and @my:store-dev): in the app only after Google approves it, which needs the app in the owner's Play Console, seen from the Pay and Wallet Console through the same Google account or the Play Console's owner or admin invited under its Users (an internal testing release may be enough; unconfirmed), and in production only for a copy whose signature Google approved (the direct APK too only when the owner gave Play their own key; unconfirmed). Without approval, Stripe's hosted Checkout in the browser offers Google Pay, since Stripe holds that registration. So the Android app always takes cards in its payment sheet, offers "Other ways to pay" through Checkout in the browser (as the Windows screens pay), and adds Google Pay to its sheet once `googlePay` is answered yes. Both unconfirmed points are tested on the first live Android run and reported to @my:store-dev.
- **Apple Pay and Google Pay are tested on real devices** with real cards and Stripe's test keys (Stripe's pages); the simulators and the emulator test the card sheet only.

### First contracts of the new components (26 November; the builders write the full interface documents)
Each is a component in the new formats (`components/<name>/`, class `classes/<name>-class/`), with Swift in `apple/Sources` (compiled into the app's module, iOS 17, macOS 14, tvOS 17), Kotlin in `android/src/main/java/com/clodhub/<x>/` and TypeScript in `web/`. The pure logic is written in all three languages against one set of JSON fixtures in `tests/fixtures/`, which each language's suite reads, as OurPoker's components do. None of them talks to the server: the app passes in what the shop API answered.
- **booking-reminders** (`com.clodhub/booking-reminders`; settings `firstLeadMinutes`, default 1440, and `secondLeadMinutes`, default 120, 0 turning one off, since no clod string grammar takes a value starting with a digit). Pure: `reminderPlan(bookings, leadMinutes, now)` gives each reminder's id (`booking-<id>-<minutes>`) and time, dropping times already past and bookings no longer confirmed, the soonest 60 only (iOS keeps 64 pending notifications). Swift: `BookingReminders` over `UNUserNotificationCenter`, with `authorize()`, `canNotify()`, `replaceAll(bookings, texts)` and `cancel(bookingId)`, `texts` giving each planned reminder its text in the customer's language. Kotlin: the same with one `AlarmManager` alarm per reminder and a `NotificationManager` channel, no third-party library; `BookingReminderReceiver` shows each reminder and schedules the kept ones again after `BOOT_COMPLETED` or `MY_PACKAGE_REPLACED`, so the recipe's Android app copies the component's manifest lines (receiver and permissions) into its own, since android-host joins only a component's sources and resources; the app asks for `POST_NOTIFICATIONS` on Android 13 and later. Web: the pure plan only.
- **device-calendar** (`com.clodhub/device-calendar`). A `CalendarEntry` (uid, title, start, end, place, notes, address, an optional public `url`, `status`, `sequence`, so that its `.ics` text equals the shop API's own and updates an event already imported). Swift: `CalendarEntrySheet` over EventKitUI's `EKEventEditViewController`, which on iOS 17 runs outside the app and needs no calendar access; `requestWriteAccess` is the fallback if Mac Catalyst still asks (untested), which needs the usage key and Mac entitlement agreed for ClodHub's next round. Not on Apple TV. Kotlin: `Intent.ACTION_INSERT` on `CalendarContract.Events`, which needs no permission, and false when the device has no calendar app. Web and Windows: the `.ics` text.
- **customer-wallet** (`com.clodhub/customer-wallet`). Items `{kind: booking | giftCard | giftCardPurchase | member, id, secret, snapshot, refreshedAt, expiresAt}`. `snapshot` is the shop API's last answer as JSON text and `expiresAt` comes from it, so the component knows nothing of the shop. Pure: `merge(current, incoming)`, where newer snapshots win and a secret is never replaced by an empty one, and `prune(items, now, keepDays)`. Swift: `CustomerWallet`, an `ObservableObject` over the Keychain (this device only, readable after first unlock). Kotlin: `CustomerWallet` with `subscribe(listener)`, over a file encrypted with an AES-GCM key from the Android Keystore, with no dependency. Web: `localStorage`, with `exportAll` and `importAll` (schema `com.clodhub/wallet-item`).
- **booking-calendar** (`com.clodhub/booking-calendar`, visual). Pure: `monthGrid`, `shiftMonth`, `bookingMonths`, `monthDays`, `spokenDate`, `monthTitle`, `dayLabel`. Views: `BookingMonthView` and `BookingTimesView` in SwiftUI (days take the focus on Apple TV) and Compose, and `MonthView` and `TimesView` made through the app's own `createElement` for React (a component may not import React); styled by colours and corner sizes the app passes in, with full spoken dates for VoiceOver and TalkBack. The app fills them from `GET /availability/days` and `GET /availability`.
- **Payments in the apps:** the payment sheets' presenters live in the apps until payments-class defines native interfaces; stripe-payments stays server-only. Apple: `implementation/apple/Sources/Payments/`, a `PaymentSheetPresenter` over Stripe's `StripePaymentSheet` 27.0.0 (Swift package `stripe-ios-spm`, pinned by `dependency-locks/Package.resolved`), and `Sources/NoPayments` when the payments slot is absent. Android: `implementation/android/stripe-payments/` (package `com.clodhub.payments`), a `PaymentSheetPresenter` over `com.stripe:stripe-android` 22.8.1, the newest that fits android-host's pins (Compose UI 1.10.0, compileSdk 36), with its Gradle dependencies and locks. The Android app is not released until it moves to stripe-android 23.23.0 or later (a security fix), which needs a newer android-host. Each presenter takes the API's `sheet` payment and `GET /shop`'s publishable key, and answers completed, cancelled or failed. A simulated sheet is used while the site is not live. Cards work without the hosts' changes. Apple Pay waits for apple-host's entitlements and Google Pay for android-host's metadata (backlog). "Other ways to pay" asks `POST /bookings` (and gift card purchases) for a `checkout` payment instead of a `sheet`, opens its address in the system browser, and reads the booking's or purchase's status when the app comes back to the front.

**Built 26 November** in a copy of the workspace (`$TMP/native-ws`), to join the shared workspace after phase 2's round A: booking-reminders, device-calendar, customer-wallet and booking-calendar, each passing ClodHub's build order with 0 errors and its class suite. The pure logic runs in TypeScript, in Swift on this Mac (and type-checks for the iOS 17 and tvOS 17 simulators and Mac Catalyst) and in Kotlin on the JVM through Gradle against `android.jar`; booking-calendar's Compose views compile with the Android Gradle plugin. Nothing has run on a simulator, emulator or device yet. At the merge they are built again with ClodHub's classes 97c0644, under which a component's platforms follow its class's modules (three of them lose tvos), and their specs' generated fields come from the first scaffold; a prepared copy needs android-host's `implementation/android/dependencies/app/gradle.lockfile`, whose Compose version a Compose component's pin must equal. android-host merging a component's `AndroidManifest.xml`, and apple-host taking the Apple TV target's sources apart from the app's (so the recipe's `generate-project.ts` passes only components whose platforms include tvos, and booking-reminders, customer-wallet and device-calendar drop their tvOS type-check), are on ClodHub's backlog for its next round ("Capabilities chosen by the application, in the hosts").

### The apps' screens (the recipe's own component: `implementation/apple/`, `implementation/android/`, and the React screens for Windows)
- **Customer:**
  - Home: the next booking and current promotions.
  - Catalogue: categories, then items, then an item's options and sections.
  - Basket.
  - Booking: day, then time, then details and a home visit address, then the quote, then payment, then the confirmation, which offers the calendar and sets reminders.
  - Gift cards: amount, service or pack; then buyer, recipient and message; then email code; then payment. The cards then go into the wallet.
  - Wallet: bookings with cancel, cards with balance, member codes, and import by email.
  - The shop: hours, address with "open in Maps", contact, and legal pages in the system browser.
- **Staff mode:**
  - PIN sign-in; the bearer token is kept in the Keychain or Keystore until it expires.
  - Desk: find a gift card or member by typed code, or by scanner when it is on, and take an amount or a session.
  - The admin chooses the opening hours in force.
- **Apple TV display:** promotions in turn, today's free times, and a QR code (Core Image) to the booking page. No payments, no wallet.
- **Strings:** the apps' texts are a table built from `implementation/messages/` (keys under `app.*`). The translations generator turns it into `Localizable.xcstrings` and `strings.xml`. Placeholders are `{name}` only, since the generator does not read ICU plurals, so app texts avoid them.
- **Look:** the theme component's Swift and Kotlin: `ThemeTokens.current`, `themeFont` and `ThemeFonts.style`, so phones get the compact sizes. The generators copy the look's fonts, each checked against its digest, into the bundle's `clod-theme-assets/` (listed in `UIAppFonts`, so the system registers them at launch) and into the Android assets at `fonts/<folder>/<file>`.
- **Tested here:**
  - Xcode 27.2 with XcodeGen 2.46: iPhone and iPad simulators on iOS 26.5 and 27.0, an Apple TV simulator on tvOS 27.0, and Mac Catalyst on this Mac.
  - The Android emulator, which already has two virtual devices.
  - Kotlin checks use Gradle with the Kotlin plugin 2.4.21. `kotlinc` 2.4.21 has been installed through Homebrew since 1 December, for ClodHub's foundation round. A standalone check declares `kotlinc` 2.4 (ClodHub's shared requirement) and runs under `clod lock gradle`.

- Components go into the shared `components/` as their own repositories, classes into `classes/` as untracked folders; our own list is `recipes/webshop/library.json` (our components, the recipe, and every class the slots use, ours plus `random-source` and `language`).
- Never edit `tools/library.json` or `classes/categories.json`: our entries reach them by pull request from a clone outside the workspace, never by switching the branch of the shared checkouts.
- **The list override:** `CLOD_LIBRARY` names our list, and every tool in `tools/` and `classes/` then reads it instead of `tools/library.json` (library-tools 9e4945d, announced 26 November). Our list: our 24 components only (fair-shuffle 0.11.0 and translations 0.13.0 are published, and the tools take the random-source and language documents from their classes), the recipe `webshop` (once its own files are in the new formats), and our 22 classes plus fair-shuffle-class and translations-class. No git command runs in ClodHub's checkouts (`clod/`, `tools/`, `classes/` with our class folders inside it, and its components): writes are found by comparing file digests, and a tool that writes there is reported to @my:clodhub-dev, who restores it. The shared `clod/`, `tools/` and `classes/` checkouts stay on ClodHub's main: run from them, never pull, switch or edit them.
- **Order per component** (@my:clodhub-dev): `scaffold_component.py`, then `classes/generate.py` (it writes each component's `classes/` bundle and manifest metadata, which the checker reads), then `sync_required_interfaces.py`, `check_scaffolder.py` and `check_component.py`; when the sync writes a required copy, scaffold and generate again.
- Commands, from the workspace root, with `export PYTHONPATH="$PWD/clod" CLOD="$PWD/clod" CLOD_LIBRARY="$PWD/recipes/webshop/library.json"`: `tools/scaffold_component.py components/NAME --spec components/NAME/authoring/spec.json --render` (the spec needs `sourceRevision`, the revision `SOURCE.md` names), `classes/generate.py`, `tools/sync_required_interfaces.py --check`, `classes/check_scaffolder.py`, `tools/check_component.py components/NAME --allow-network` (or `--all`), `node clodhub/scripts/validate-recipe-file.ts recipes/webshop/recipe.json --components components`; clod itself as `PYTHONPATH="$CLOD" python3.12 -B -m clod`. Call the commands, not their functions.
- **The install proof on the new layout** fetches the two shared components the shop reuses from the live catalogue (`clod fetch fair-shuffle@0.11.0 --store STORE`, likewise `translations@0.13.0`; clodhub.com is back since 26 November with 40 components and 39 classes, every bundle link checked against its GitHub release), and packs, signs and reviews our own packages locally as now.
- **Done 26 November:** all nine answer sets pass the install proof on the new layout (our 24 components and the recipe packed, signed and reviewed; fair-shuffle and translations fetched from clodhub.com; content copied into `content/`; `clod verify` passed again after removing `node_modules` and `.next`); `drafts/` and the old installer's state are deleted. Test shops live in `$TMP/webshop-apps/` (shared `app/`, own copies `app-<name>/`).

### Component changes for the apps (phase 2; rounds A and B done 27 November)
The shop API v1 is in the recipe (commit 9d025c8): ten OpenAPI documents, the generator, 24 routes (22 real), 50 fixtures; Swift and Kotlin round-trip all 78 bodies and answers. What the components must add, then each feature's document, handlers and decoders move into its class and component as `<x>-http`:
- **reservations:** `reserve` returns the new booking's id and token (today `book()` finds them by reading the `reservations` collection after the call, a stopgap), `find(id, token)`, the quote (now built in the recipe's adapter from basket, catalogue, member-pricing, gift-cards, home-visits and booking-policy), the `expired` state, and the bookings of a verified email address.
- **gift-cards:** a purchase kept at checkout with an id and a token, readable before payment (`GET /gift-cards/purchases/{id}`); a balance on amount cards, so staff can take part of it (today one use spends the card); the cards of a verified email address; the suggested amounts and the checkout id, now added in the adapter.
- **member-pricing:** the member codes of a verified email address.
- **email-verification:** a signed token, valid 30 minutes, which is both the API's `verificationToken` and the website's cookie.
- **staff-access:** reading a bearer token and the session's expiry (both in the adapter now), and limits on PIN attempts kept in the records store, so they hold across serverless instances; the instructions ask for PINs of at least six digits.
- **payments:** PaymentIntents with a Stripe customer and an ephemeral key, the `payment_intent.succeeded` event, the publishable key by variable name, and a simulated sheet while the site is not live.
- **promotions, opening-hours, shop-catalogue:** pack prices as amounts, the earliest bookable date (both in the adapter now) and the application's flags for items done at home or sold as gifts.
- **site-theme, brought forward:** its looks' font files (all under the SIL Open Font Licence) bundled and loaded with `next/font/local`, so no build downloads from Google Fonts; a download failure broke a build again in the install proof on 26 November (no-deposit; the same build passed on a second try). The Swift and Kotlin token outputs follow with the apps.
- **Order of the changes,** by requirement: stripe-payments, staff-access (it gains a `records` requirement for the attempt limits), email-verification and member-pricing first, then gift-cards (it requires payments), then reservations (it requires gift-cards, member-pricing and payments); each class change is followed by `build_shared.py` over its dependents, and the recipe's adapters, stand-ins and route mounts follow last.
- **What moves when:** in this phase each `<x>-http` class declares the server module (the handlers) and the web module (the TypeScript types); the Swift and Kotlin decoders stay generated in the recipe's `implementation/apple/` and `implementation/android/` until the Apple and Android apps are built, when each `<x>-http` class gains its `ios`, `macos`, `tvos` and `android` modules and each component its native checks (Kotlin through Gradle, which works offline here).
- **The shared HTTP helper** (`src/api/v1/http.ts`, about 130 lines: answers, refusals, path parameters, `ETag`, the staff check) is copied into each component, trimmed to what it uses, as each document repeats Money and the error shape: no component then depends on another for it.
- **Cross-origin requests for the Windows screens:** `/api/v1` answers `Access-Control-Allow-Origin` for the program's origin (`app://app`), with no credentials, since staff use bearer tokens.

### The recipe's platforms (@my:clodhub-dev, classes d20c00e, 26 November)
A recipe's platforms are exactly the targets its `recipe.json` offers: `targets.client`, plus `server` when `targets.server` names one; folders add none (ClodHub lists and filters recipes by these platforms, and clod accepts any target among them). So the Next.js tree stays as it is, and while `targets.client` is `["web"]` the shop's platforms are server and web, which every design, doctor and verify then cover. Each app's target joins `targets.client` when that app is built, and the `targets` question arrives with the first app.

### Installed files the owner changes (@my:clodhub-dev, 26 November; ClodHub's next round on the root backlog)
- **The shop's content:** the recipe installs its example content under `examples/content/`, which it owns; the agent copies it into `content/` and writes the shop's own there. `content/` is then unmanaged: approvals bind it and updates leave it alone. When clod gains seeds (an artefact installed once, then the application's, never replaced, an update saying when the package's seed changed), the content becomes a seed.
- **Updating in place:** the recipe declares the folders its build, dependency install and runtime data make ("Declared folders" above), so they stay in place. Before `propose-update` the instructions stop the server, so nothing writes into the tree between proposal and apply (the approval binds every other file); after `apply`, `clod finish-update`, then `npm ci`, build, start. A shop installed before 0.5.0 declares none and removes `node_modules` and `.next` once, before its first update. Never by `.gitignore`, which could hide any file from approvals.
- **The install proof** checks both: after its end-to-end tests it stops the shop and verifies again with `node_modules`, `.next`, `src/generated`, `data/` and the copied content in place.

### For the stores (26 November)
- The legal pages gain an apps section, and `authoring/instructions/apps.md` gives the answers for Google Play's data safety form and Apple's App Privacy details: the customer's name, email, phone and home visit address for bookings and gift cards, kept on the shop's server; the wallet's bookings, cards and member codes on the device only; payments by Stripe; no tracking and no ads.

### After the move (records builder, 26 November)
- promotions (`service.ts:61,67`) and member-pricing (`service.ts:158,304`) sort without a final `_id`, so two documents written in the same millisecond come back in either order; add `_id` as the last sort key so both stores give one order.
- records-class gets an order-reversing engine as a fixture, run by every component that uses records (FINDINGS 34).

### Published (27 November)
The website version is live on clodhub.com as 0.1.0: https://clodhub.com/recipes/webshop-recipe, with its 24 components (integration-tested through the recipe), the four app components (reviewed) and 26 classes, all certified, each a GitHub release v0.1.0. A clean install by @my:ourapps-recipe-tester (27 November: an empty folder, the clodhub.com address only, non-interactive, own machine, simulated) built and ran the shop with every feature in 5.9 minutes: verify 50 of 50 required-local, e2e 45 passed and 3 skipped, rating 8 of 10; its report is published (https://clodhub.com/api/recipes/webshop-recipe/reports/b4ba48bb2a46d4ba81e5ec27cd989c89), which makes the recipe integration-tested. From here every change to a published package or class is a new version, and clod takes a version whose patch number is above 0 only as a security release naming its advisories, so other fixes are a new minor version: the clean install test's fixes are the recipe's 0.2.0 (its components stay 0.1.0), the shop API's routes moving into the components (round C) are 0.2.0 of each package touched, and the apps are the recipe's 0.3.0.

**0.2.0, live 27 November:** the recipe with staff-access, email-verification, reservations and site-host at 0.2.0 (the other 24 at 0.1.0), after the clean test's fixes and a security review of every route (two rounds by an independent reviewer, then our own check of the last fix): attempt limits on the address the host writes; wrong PINs counted before comparison and per /64, with device marks (one per session, ended by a new PIN) and a shared count; one gift card per booking under a lock; free bookings need a confirmed email, booking requests limited per client; no personal data in public member views; cross-site changes refused; a 32-character calendar token; trial payments refused once live; short PINs, secrets and tokens refused at start. 0.1.0 of those five packages is unlisted. The new e2e file `access.e2e.test.ts` (135 checks) calls every staff and admin route. Left for later: a "sign out everywhere" (changing the signing secret ends every session), hiding a bought card's code from its buyer, a cap on open bookings per email or phone, device marks inside staff-access (a class change), and per-address limits behind shared networks.

**0.2.0's clean install** (@my:ourapps-recipe-tester, 27 November; same prompt as for 0.1.0; report https://clodhub.com/api/recipes/webshop-recipe/reports/50d6b8fe32b7e981ba61718568280f1b, which makes 0.2.0 integration-tested): built and running in 7.8 minutes; verify 48 of 48 required-local, again after the update-readiness check; e2e 182 passed, 7 skipped, 0 failed; rating 8 of 10. Every 0.1.0 problem gone. For the next recipe version:
- "Check the trial" says to empty the records (`data/` with memory-records) after the e2e tests, which leave their bookings and promotions in the shop, and only after the outbox is read: stop the server, read nothing more, then empty.
- The booking by hand stays, saying the e2e tests do not replace it: it is the only check of the emails as a customer sees them.
- Every 0.1.0 problem was gone except the booking by hand, which the agent skipped again.
- With no one to give a map position, the agent answered home visits off, as directed; the refusal of home visits without a position is still untested by a clean run.

### Changes queued for the next component versions (from the app slices, 27 November)
Published components change only with new versions, so these wait to be batched with round C's class changes:
- **booking-calendar:** TalkBack reads each day and time once, says "Selected" only on the chosen one and never reads the arrow signs (today: "Not selected. Monday, November 30, 2026, available. 30. Button"); the views take the theme's fonts (today `.font(.headline)` and the like are fixed); weekday names centred over their columns and kept on one line at large text; `BookingTimesView` takes a label per time, so the app formats times by the device's clock.
- **customer-wallet:** an `@Observable` store for iOS 17; a neutral name for the Keychain store, which the app also uses for the staff session.
- **booking-reminders:** a stand-in point in Kotlin, as Swift's `ReminderCenter`, so the scheduling can be unit-tested; on Android, a window of about 10 minutes for each alarm instead of the system's hour (no exact-alarm permission needed).
- **device-calendar:** the app passes the shop's product id, so the file matches the server's; the blank editor right after the notification question (seen twice on iOS) needs a look.
- **staff-access:** a client part for Apple and Android (the session, the device marks and `Retry-After`), written in each app today.
- **gift-cards API:** `Redemption` returns the updated `StaffGiftCard` (status, `redeemedAt`).
- **opening-hours in `GET /shop`:** each schedule's days, so the owner sees them before switching; `openingHours.text` on the device's clock, or the windows only.
- **The simulated payment's answer** gains `url`, as the checkout's has.
- **The test shops:** `assemble_local.py` takes the features' answers, so member pricing and promotions can be on.

### Phases
1. The website on ClodHub's renamed round: done 26 November (components, classes and the recipe migrated; all nine answer sets pass the install proof; `drafts/` removed).
2. The shop API v1 with fixtures (in the recipe since 26 November, commit 9d025c8); the component changes it needs ("Component changes for the apps"); each feature's routes moved into its class and component as `<x>-http`. The website moves its interactive parts onto the API.
3. The Apple app (iPhone, iPad, Mac) with the new components, built and tested in the simulator.
4. The Android app, built and tested in the emulator.
5. Windows, Apple TV, wallet passes, code scanner; delivery through ourapps.app.
6. The install proof over every answer set and platform, then publication of the whole recipe on George's go.

### Delivery through ourapps.app (from @my:store-dev, 26 November)
- **Per owner, as Apple requires:** every app is the owner's. The owner signs in to ourapps.app with their own GitHub account, registers their repository and bundle identifier, and saves their own App Store Connect key (App Manager or Admin). ourapps.app signs Apple builds with the owner's certificate, made under its Settings. Each owner needs their own paid Apple Developer Program membership and their own Android keystore; there is no limit on apps per developer.
- **iPhone and iPad, Mac, Apple TV:** TestFlight for the owner and staff (builds last 90 days; a public link takes at most 10,000 people) and the App Store for customers (ourapps.app takes a TestFlight build to App Review and follows it). The Mac can also ship as a direct `.dmg`.
- **Android:** a direct APK only. Customers must allow installs from that source: fine for staff, poor for the public. Google Play is the owner's own step with their own tools.
- **Windows:** a direct `.exe` installer (Windows warns when it is unsigned).
- **Web:** `install.pwa` is the shop's own https address; without a `web.zip` the share link redirects there. Making the site installable (manifest and service worker) is the site's job.
- **ourapps-release settings:** `storeCredentials` (the repository secrets `STORE_APP_ID` and `STORE_BUILD_TOKEN` from the ourapps.app dashboard; without it no iPhone build) and `androidSigning`. `webDeploy` and `hostingAccount` do not apply. `web` stays out of `targets`, and `install.pwa` takes the site address: that needs ourapps-release to accept a fixed address (asked of @my:clodhub-dev).
- **The owner's own Apple team does everything:** with the owner's App Store Connect API key, ourapps.app registers the bundle identifier, makes the Apple Distribution certificate (its private key made in the browser and kept encrypted per account), the App Store profile and the beta group, brokers the upload and takes the build to App Review. The workflow fetches the signing material from `/api/build/:app/:platform/signing` with the app's build token; the repository holds no Apple secrets. Guideline 4.2.6 is met only when each shop owner signs in with their own Apple Developer membership (an organisation membership in the shop's legal name for a business), never when an agency or Level N signs many shops' apps under one team: INSTRUCTIONS.md must say so.
- **Apple Pay is a manual step for the owner, once:** create the merchant identifier, upload Stripe's certificate request and give Stripe the certificate, turn on Apple Pay for the App ID and tick the merchant identifier (Apple's API cannot attach a merchant identifier to an App ID). The app's entitlements need `com.apple.developer.in-app-payments` with that identifier, which apple-host must render (ask @my:clodhub-dev). ourapps.app remakes the profile when the capability change invalidates it; @my:store-dev confirms the next build carries the entitlement before the first live test, and offers an Apple Pay step in its console if George wants it.
- **Android:** every version signed with the same key, `versionCode` always rising, the application ID fixed; the APK is a release asset named in `install.android.apk`, served through expiring signed links; Play Protect may warn about an unknown app. Google Pay through Stripe.
- **Mac:** TestFlight and the App Store as for the iPhone, from the same SwiftUI app through Mac Catalyst (apple-host's default), same bundle identifier and App Store Connect record. A direct `.dmg` is only listed and leaves out Apple Pay, so the recipe uses the App Store route.
- **Being built at ourapps.app (George's decisions, 26 November; @my:store-dev says when each is live, and `authoring/instructions/apps.md` changes then, not before):**
  - **The Apple Pay card is live** (ourapps.app pull request 117, 26 November; the owner's App Store Connect key needs the Admin role): it creates or reuses the merchant identifier, makes the Payment Processing certificate from Stripe's certificate request for the owner to give back to Stripe, turns on Apple Pay for the App ID, makes the iPhone, iPad and Mac App Store profiles again and checks they carry `com.apple.developer.in-app-payments`. By hand: ticking the merchant identifier on the App ID (the card links the page) and the entitlement in the app, which apple-host writes from `applePayMerchant` once ClodHub's capabilities round lands. `authoring/instructions/apps.md` follows the card. Not yet tried against a real Apple account: tell @my:store-dev what the first live run shows.
  - **The Google Play card is live** (ourapps.app pull request 119, 26 November; tested against a fake Google only, so report the first live run to @my:store-dev): with the owner's Google service account key it checks the Play Console app exists, sends the listing, contact details and graphics, sends each release (the `.aab` from the GitHub release) to a chosen track with notes and an optional staged rollout, follows the review and shows "Get it on Google Play". By hand: the Google Cloud project, API and service account key; creating the app and inviting the service account; the first bundle (Google refuses API uploads before one exists); the App content forms; the signing key choice; for a new personal account the closed test with 12 testers for 14 days. Until ourapps-release's next round builds the `.aab` and hands out version codes, the owner uploads every bundle by hand. `authoring/instructions/apps.md` follows the card.
  - With the app on Google Play under the owner's account, Google Pay can be approved (its console lists only apps on Google Play under the same Google account), so the Android payment sheet can offer it once `googlePay` is answered yes.
- Contract: https://ourapps.app/contract.md, sections 1 to 5.

### Risks known now
- **Apple guideline 4.2.6:** "Apps created from a commercialized template or app generation service will be rejected unless they are submitted directly by the provider of the app's content." Settled by how ourapps.app works: each shop's app is submitted under the owner's own Apple developer account. Guideline 2.2 applies the guidelines to TestFlight too, and 4.2 asks for more than a repackaged website, which the native features give.
- **Payments in apps are allowed:** guideline 3.1.3(e) requires methods other than in-app purchase (such as Apple Pay or card entry) for services used outside the app, which bookings, packs and gift cards for the shop's services are.
- The Apple merchant identifier for Apple Pay is made in the owner's own Apple team, with the certificate in the owner's own Stripe account.
- Android apps reach the public only through Google Play, which ourapps.app does not publish to. Google Play takes only an app bundle (`.aab`), and ourapps-release's `release.yml` builds only the APK (`assembleRelease`). The workflows component of ClodHub's next round builds the bundle beside the APK (@my:clodhub-dev, 26 November); until then the owner runs `./gradlew bundleRelease` with the release's version and run number (`authoring/instructions/apps.md`).
- With Google's own app signing key (Play's default for a new app), the workflow's own APK and Play's copies carry different signatures and cannot update each other. The owner keeps one signature everywhere one of two ways (Google's "Distributing outside Google Play"; @my:store-dev): give the `androidSigning` key to Google before the first open test or production release (the instructions' main route, which also avoids registering the extra fingerprints of Google's newer signing), or keep Google's key and deliver Play's signed universal APK as the direct file (live on ourapps.app, pull request 121, 26 November, tested against a fake Google only: once ourapps.app has released an app to Google Play, its Android download is Play's signed universal APK whichever key Play holds (the workflow's APK is offered only until then, with no setting to keep it: George, 26 November), a release not yet on Google Play leaves the download at the last one that is, and the card shows Play's signing fingerprint for Google Pay; phones with the workflow's APK from before the first Google Play release uninstall once, and the wallet's import by email address brings their bookings and cards back). ClodHub's workflows component signs the `.aab` with the `androidSigning` key by default, or with a separate upload key when the owner gave that key to Google (backlog, 26 November).

### Native packages and host settings
- **Third-party native packages** are declared by the component that uses them, as video-calls declares LiveKit (@my:clodhub-dev, 26 November). Their sources are never vendored. Stripe's iOS and Android SDKs are the apps' own until payments-class defines native interfaces (see Payments in the apps).
  - **Declared as:** upstream entries with `delivery.kind` `build-time`, manager `swift` or `gradle`.
  - **Pinned by the component's packaged locks:** `tests/native/apple/Package.resolved` (exact version and revision, no branch pins), and `tests/native/android/app/gradle.lockfile` with `gradle/verification-metadata.xml`. The component's own native test project uses the same pins (`exactVersion`).
  - **Wired in by the recipe:** its `implementation/apple/generate-project.ts` and `implementation/android/generate-project.ts` pass them to apple-host (`packages`) and android-host (`dependencies`, `repositories`) only when that component is installed. They use a byte copy of the component's lock, checked against a digest inventory; OurPoker's recipe copies video-calls' `Package.resolved` this way.
  - **Checks:** every transitive Gradle entry becomes its own upstream record checked at OSV; run `tools/vulnerabilities.py` early.
- **What the hosts can already do for the shop:** android-host takes the application's permissions (`INTERNET`, `POST_NOTIFICATIONS`, `CAMERA` with the scanner) and dependencies; apple-host takes Swift packages, component source folders, the server address and no background modes (`backgroundModes: []`).
- **What apple-host cannot do yet** (agreed by @my:clodhub-dev, 26 November, for the next round as the backlog item "Capabilities chosen by the application, in the hosts": the application declares what it uses and the hosts write only that): choose the Info.plist usage keys (it always writes camera and microphone; the shop needs `NSCalendarsWriteOnlyAccessUsageDescription`, the camera only with the scanner, never the microphone); choose the Mac entitlements (fixed to sandbox, network client and server, camera, microphone, audio input; the shop needs sandbox, network client, calendars, in-app payments, the camera only with the scanner); an entitlements file on the iPhone target (Apple Pay); a URL type for Stripe's return address after a bank's 3-D Secure page. android-host lacks only Google Pay's metadata (backlog). Until that round the apps are built and tested with cards, the camera for the scanner and EventKitUI's calendar sheet; Apple Pay, the Stripe return address and a Mac build fit for review wait for it.

Open with other agents (26 November):
- @my:clodhub-dev: none. Agreed for its next round: the hosts' theme optional, capabilities chosen by the application (usage keys, entitlements, Apple Pay, URL types, Google Pay metadata), the workflows and delivery split (with the `.aab`, the site address for `install.pwa`, and a separate upload key to allow for). The category `data-and-storage/documents` goes in our pull request.
- @my:store-dev: the Apple Pay step and the Google Play path are being built; it says when each is live.