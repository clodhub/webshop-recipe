#!/usr/bin/env python3
"""Writes the shop catalogue class: shop-catalogue.json (the catalogue format, its build from markdown and its queries) and class.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "shop-catalogue-class"
TYPE = "com.clodhub/shop-catalogue"
MONEY_TYPE = "com.clodhub/money"
BOTH = ("web", "server")
LANGUAGE = {"type": "string", "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", "description": "A language code such as en, es or pt-br."}
SLUG = {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"}
CURRENCY = {"type": "string", "pattern": "^[A-Z]{3}$", "description": "An upper-case ISO 4217 code."}
TEXTS = {"type": "array", "items": TEXT}
NULLABLE_TEXT = {"type": ["string", "null"]}
SECTION = {"type": "array", "items": {"type": "string", "minLength": 1}}

schemas = {
    "Money": {**MONEY, "minimum": 0},
    "PriceOption": {"type": "object", "properties": {
        "label": {"type": "string", "description": "The row's other cells joined by \" - \": \"45 minutes\", \"Back - 30 minutes\", \"Small area\"."},
        "minutes": {"type": ["integer", "null"], "minimum": 1, "description": "minutesOf(label): what a booking of this option lasts; null when "
                                                                              "the label gives no length."},
        "price": ref("Money"), "priceText": {"type": "string", "description": "The price cell as written: \"60 €\", \"€60\", \"CHF 60\"."}},
        "required": ["label", "minutes", "price", "priceText"], "additionalProperties": False},
    "CatalogueItem": {"type": "object", "properties": {
        "slug": SLUG, "categorySlug": SLUG, "title": {"type": "string", "minLength": 1}, "description": TEXT,
        "options": {"type": "array", "items": ref("PriceOption")}, "benefits": TEXTS,
        "whatToExpect": {**NULLABLE_TEXT, "description": "The paragraphs of the expect section, separated by a blank line; null when it has none."},
        "recommendedFor": TEXTS, "aftercare": TEXTS,
        "icon": {**NULLABLE_TEXT, "description": "The public address of the item's icon."},
        "image": {**NULLABLE_TEXT, "description": "The public address of the item's image."}},
        "required": ["slug", "categorySlug", "title", "description", "options", "benefits", "whatToExpect", "recommendedFor", "aftercare", "icon", "image"],
        "additionalProperties": False},
    "CatalogueCategory": {"type": "object", "properties": {
        "slug": SLUG, "name": {"type": "string", "minLength": 1}, "image": NULLABLE_TEXT, "items": {"type": "array", "items": ref("CatalogueItem")}},
        "required": ["slug", "name", "image", "items"], "additionalProperties": False},
    "Catalogue": {"type": "object", "properties": {
        "format": {"const": 1}, "language": LANGUAGE, "currency": {**CURRENCY, "description": "The currency of every price, as given to buildCatalogues."},
        "categories": {"type": "array", "items": ref("CatalogueCategory")}},
        "required": ["format", "language", "currency", "categories"], "additionalProperties": False,
        "description": "One language's catalogue, as buildCatalogues makes it and writeCatalogues writes it to catalogue-<language>.json: "
                       "categories in slug order, each with its items in the order of their files (folders and files by name, depth "
                       "first). Slugs are unique across the catalogue, and every language's catalogue has the same categories and items."},
    "CategorySummary": {"type": "object", "properties": {
        "slug": SLUG, "name": TEXT, "image": NULLABLE_TEXT, "itemCount": {"type": "integer", "minimum": 0},
        "minPrice": {"oneOf": [ref("Money"), {"type": "null"}], "description": "The lowest price of any option in the category; null when none has one."}},
        "required": ["slug", "name", "image", "itemCount", "minPrice"], "additionalProperties": False},
    "SearchResult": {"type": "object", "properties": {
        "kind": {"enum": ["category", "item"]}, "slug": SLUG, "categorySlug": {**SLUG, "description": "For a category, its own slug."}, "name": TEXT},
        "required": ["kind", "slug", "categorySlug", "name"], "additionalProperties": False},
    "IndexEntry": {"type": "object", "properties": {"slug": SLUG, "categorySlug": SLUG}, "required": ["slug", "categorySlug"],
                   "additionalProperties": False},
    "QueryOptions": {"type": "object", "properties": {
        "fallbackLanguage": {**LANGUAGE, "description": "The language that answers for a language with no catalogue (after its base language: es "
                                                        "for es-MX); the first catalogue's language when omitted."}},
        "additionalProperties": False},
    "CatalogueQuery": {"type": "object", "description": "Questions about the catalogues, answered with frozen copies: the same object for the "
                                                        "same question, and never the objects passed in."},
    "Headings": {"type": "object", "properties": {
        "details": {**SECTION, "description": "Price table sections (\"Treatment details\", \"Prices\")."},
        "benefits": SECTION, "expect": SECTION, "recommended": SECTION, "aftercare": SECTION},
        "required": ["details", "benefits", "expect", "recommended", "aftercare"], "additionalProperties": False,
        "description": "The ## headings that open each section. A heading opens the section when it starts with one of them, without regard to "
                       "case (\"Benefits of the massage\" opens benefits)."},
    "HeadingsByLanguage": {"type": "object", "additionalProperties": ref("Headings"), "description":
                           "Headings by language. The exported constant defaultHeadings has en (Treatment details, Prices; Benefits; What to "
                           "expect; Recommended for; Aftercare recommendations), es (Detalles del tratamiento, Precios; Beneficios; Qué esperar; "
                           "Recomendado para; Recomendaciones post-tratamiento, Recomendaciones post tratamiento), fr (Détails du soin, Prix; "
                           "Bienfaits; À quoi s'attendre; Recommandé pour; Conseils après le soin) and de (Details der Behandlung, Preise; "
                           "Vorteile; Was Sie erwartet; Empfohlen für; Pflegehinweise). Every language's headings apply to every file."},
    "ParsePrice": {"description": "A function (text, currency) returning the price in minor units, or null when the text holds no price in "
                                  "that currency: money's parseMoney."},
    "ParsedItem": {"type": "object", "properties": {
        "title": TEXT, "description": TEXT, "options": {"type": "array", "items": ref("PriceOption")}, "benefits": TEXTS,
        "whatToExpect": NULLABLE_TEXT, "recommendedFor": TEXTS, "aftercare": TEXTS,
        "warnings": {**TEXTS, "description": "\"no # title\", \"no price table under a details heading\", \"no price in the price tables\", and "
                                             "each table row without a price in the currency."}},
        "required": ["title", "description", "options", "benefits", "whatToExpect", "recommendedFor", "aftercare", "warnings"],
        "additionalProperties": False},
    "AssetOptions": {"type": "object", "properties": {
        "iconDir": {"type": "string", "description": "Folder of item icons <item slug>.png, .svg, .jpg, .jpeg or .webp (the first found)."},
        "iconUrl": {"type": "string", "description": "The address iconDir is served at; needed with iconDir."},
        "imageDir": {"type": "string", "description": "Folder of item image folders <item slug>/image.jpg, image.jpeg, image.png, image.webp, "
                                                      "main.jpg or main.png."},
        "imageUrl": {"type": "string"},
        "categoryImageDir": {"type": "string", "description": "Folder of category images <category slug>.svg, .png, .jpg, .jpeg or .webp."},
        "categoryImageUrl": {"type": "string"}},
        "additionalProperties": False, "description": "Folders are resolved from the working folder. Without a folder its images are null."},
    "BuildOptions": {"type": "object", "properties": {
        "root": {"type": "string", "description": "The content folder: <Category folder>/**/<Item>.md, and categories.json at its root "
                                                  "({\"<Category folder>\": {\"<language>\": \"<name>\"}}; a category without a name keeps its folder name)."},
        "languages": {"type": "array", "items": LANGUAGE, "minItems": 1, "uniqueItems": True},
        "fileLanguage": {**LANGUAGE, "description": "The language of files without a language suffix (Item.md); <Item>.<language>.md is always in "
                                                    "that language. One of languages; the installed setting when omitted."},
        "currency": CURRENCY, "parsePrice": ref("ParsePrice"), "headings": ref("HeadingsByLanguage"), "assets": ref("AssetOptions")},
        "required": ["root", "languages", "currency", "parsePrice"], "additionalProperties": False},
    "BuildResult": {"type": "object", "properties": {
        "catalogues": {"type": "object", "additionalProperties": ref("Catalogue"), "description": "One catalogue per language, keyed by language."},
        "warnings": {**TEXTS, "description": "What was skipped or is missing; the catalogues are usable: an item without a file in a language "
                                             "(its fileLanguage text is used there) or without a fileLanguage file (left out), a file in another "
                                             "language or outside a category folder (skipped), a price table "
                                             "row without a price, an item without prices, prices that differ between languages, a missing "
                                             "icon or image, a category without items (left out), a name in categories.json for no folder."},
        "errors": {**TEXTS, "description": "What the content must fix before the catalogues are written: two files of one item in one "
                                           "language (Item.md and Item.en.md when fileLanguage is en), a file without a # title, two items or "
                                           "categories with the same slug, a name giving no slug, an unreadable content folder or categories.json. "
                                           "The items concerned are left out."}},
        "required": ["catalogues", "warnings", "errors"], "additionalProperties": False},
    "CatalogueSettings": {"type": "object", "properties": {"fileLanguage": LANGUAGE}, "required": ["fileLanguage"], "additionalProperties": False,
                          "description": "The installed settings. DEFAULT_SETTINGS, an exported constant, is {fileLanguage: en}."},
    "RawSettings": {"type": "object", "properties": {"fileLanguage": ANY}, "additionalProperties": True,
                    "description": "Setting values; a value still in its {{name}} form, as before installation, takes the default."},
}

errors = {
    "InvalidCatalogue": (-32030, "RangeError: a catalogue is not one (validateCatalogue lists why), is under another language's key, "
                                 "or the catalogues are in different currencies"),
    "InvalidOptions": (-32031, "RangeError: an option or argument is not of its kind (a language, currency, function, folder or limit)"),
    "InvalidSettings": (-32032, "RangeError: a setting value does not fit"),
}

LANGUAGE_PARAM = param("language", {"type": "string", "description": "Answered by its catalogue, else its base language's, else the fallback's."})
methods = [
    method("createCatalogueQuery", "Questions about the catalogues buildCatalogues made, keyed by language.",
           [param("catalogues", {"type": "object", "additionalProperties": ref("Catalogue")}), param("options", ref("QueryOptions"), required=False)],
           ref("CatalogueQuery"), ("InvalidCatalogue", "InvalidOptions"), tags=BOTH, result_name="query"),
    method("CatalogueQuery.languages", "The languages with a catalogue, in the order given.", [], {"type": "array", "items": LANGUAGE}, tags=BOTH,
           result_name="languages"),
    method("CatalogueQuery.categories", "Each category with its item count and lowest price.", [LANGUAGE_PARAM],
           {"type": "array", "items": ref("CategorySummary")}, tags=BOTH, result_name="categories"),
    method("CatalogueQuery.category", "The category with this slug, or null.", [param("slug", TEXT), LANGUAGE_PARAM],
           {"oneOf": [ref("CatalogueCategory"), {"type": "null"}]}, tags=BOTH, result_name="category"),
    method("CatalogueQuery.item", "The item with this slug, or null.", [param("slug", TEXT), LANGUAGE_PARAM],
           {"oneOf": [ref("CatalogueItem"), {"type": "null"}]}, tags=BOTH, result_name="item"),
    method("CatalogueQuery.items", "Every item, category by category.", [LANGUAGE_PARAM], {"type": "array", "items": ref("CatalogueItem")},
           tags=BOTH, result_name="items"),
    method("CatalogueQuery.option", "The item's first price option lasting this many minutes, or null: what a booking of the item for that length costs.",
           [param("slug", TEXT), param("minutes", {"type": "integer"}), LANGUAGE_PARAM], {"oneOf": [ref("PriceOption"), {"type": "null"}]},
           tags=BOTH, result_name="option"),
    method("CatalogueQuery.search", "Categories, then items, whose name holds every word of the text, without regard to case or accents; "
           "nothing for an empty text; at most limit results.",
           [param("text", TEXT), LANGUAGE_PARAM, param("limit", {"type": "integer", "minimum": 0}, required=False)],
           {"type": "array", "items": ref("SearchResult")}, ("InvalidOptions",), tags=BOTH, result_name="results"),
    method("CatalogueQuery.index", "Every item's slug and category slug, from the fallback language's catalogue (the same in every language).",
           [], {"type": "array", "items": ref("IndexEntry")}, tags=BOTH, result_name="index"),
    method("minutesOf", "The length a price option's label gives, in whole minutes: 45 minutes, 60 minutos (Half), 1 h 30, 1,5 horas, 2 hours, "
           "90', 45; null when it gives none (Small area, Pack of 5).",
           [param("label", TEXT)], {"type": ["integer", "null"], "minimum": 1}, tags=BOTH, result_name="minutes"),
    method("validateCatalogue", "Every way the value differs from a Catalogue, one text each; an empty list when it is one.",
           [param("value", ANY)], {"type": "array", "items": TEXT}, tags=BOTH, result_name="problems"),
    method("slugify", "Lower case, accents and other marks removed, ß æ œ ø ł đ ð þ ı written out, runs of anything but a-z and 0-9 as one hyphen, "
           "no hyphen at either end: Hands & Feet Care is hands-feet-care.",
           [param("name", TEXT)], TEXT, tags=BOTH, result_name="slug"),
    method("settingsFrom", "Converts and checks setting values; a missing value takes its default.",
           [param("raw", ref("RawSettings"))], ref("CatalogueSettings"), ("InvalidSettings",), tags=BOTH, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install (the defaults before installation).", [], ref("CatalogueSettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
    method("parseItemMarkdown", "One item file: the first # title; the first paragraph after it before any ## section (the description); "
           "under ## sections the headings name: price tables (every row after the header; the price is the first cell parsePrice reads in "
           "the currency, the label the other cells), the benefits, recommended and aftercare lists (each item's first paragraph), and the "
           "expect paragraphs. Other sections, code, quotes, HTML blocks and images are not content.",
           [param("markdown", TEXT), param("headings", ref("HeadingsByLanguage")), param("parsePrice", ref("ParsePrice")), param("currency", CURRENCY)],
           ref("ParsedItem"), ("InvalidOptions",), tags=("server",), result_name="item"),
    method("buildCatalogues", "Reads the content folder into one catalogue per language. A category is a folder at the root (names starting "
           "with _ or . are skipped); an item is the files in one folder below it with the same name before the language suffix, or, when a "
           "folder holds no such set but one file in each language, those files whatever their names (the item's slug from the "
           "fileLanguage file). Item.md is in fileLanguage and Item.<language>.md in that language; a language without its file shows the "
           "fileLanguage text. Asynchronous.",
           [param("options", ref("BuildOptions"))], ref("BuildResult"), ("InvalidOptions",), tags=("server",), result_name="result"),
    method("writeCatalogues", "Writes catalogue-<language>.json for each catalogue into outDir (created when missing), each through a "
           "temporary file; returns the paths written. Asynchronous.",
           [param("outDir", TEXT), param("catalogues", {"type": "object", "additionalProperties": ref("Catalogue")})],
           {"type": "array", "items": TEXT}, ("InvalidCatalogue", "InvalidOptions"), tags=("server",), result_name="paths"),
]

doc = document(TYPE, "A shop's catalogue of items with their price options, built at build time from a folder of markdown files (one per "
               "item and language) and asked by the pages in the browser and on the server. Prices are minor units of the shop's currency, "
               "read by the money component's parseMoney, which the application passes in.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "shop-catalogue.json")

suite = {"id": "shared", "root": "package", "argv": ["node", "classes/shop-catalogue-class/check.mjs"], "cwd": ".", "prepare": [],
         "tools": {"node": "26.5"}, "fixtures": ["classes/shop-catalogue-class/check.mjs"], "locks": [], "network": False,
         "timeoutSeconds": 60, "expectedExit": 0, "scope": "required-local", "requirements": []}
descriptor = {
    "format": 3, "name": "pkg:clod/com.clodhub/shop-catalogue-class", "version": "1.0.0", "title": "Shop catalogue",
    "summary": "Items with price options in several languages, built from markdown files at build time and queried by the shop's pages",
    "category": "commerce/catalogue-and-pricing", "presentation": "none",
    "provides": [{"type": TYPE, "version": "1.0.0", "path": "classes/shop-catalogue-class/shop-catalogue.json",
                  "modules": {"web": ["web/index.ts"], "server": ["server/index.ts"]}}],
    "requires": [{"type": MONEY_TYPE, "version": "1.0.0"}],
    "settings": {"type": "object", "properties": {"fileLanguage": {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,63}$"}},
                 "required": [], "additionalProperties": False},
    "inventory": [], "verification": [suite],
}
write(descriptor, CLASS / "class.json")
print("wrote", CLASS / "shop-catalogue.json", CLASS / "class.json")
