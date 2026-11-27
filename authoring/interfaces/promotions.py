#!/usr/bin/env python3
"""Writes classes/promotions-class/promotions.json and promotion.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, INTEGER, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "promotions-class"
WEB = ("web", "server")
LANGUAGE = "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$"
TEXTS = {"type": "object", "propertyNames": {"pattern": LANGUAGE}, "additionalProperties": {"type": "string", "minLength": 1},
         "description": "Text by language code, such as {\"en\": ..., \"es\": ...}; any number of languages."}
SLUGS = {"type": "array", "items": {"type": "string", "minLength": 1}, "uniqueItems": True}
ID = {"type": "string", "minLength": 1, "description": "A records document id."}
INSTANT = {"oneOf": [DATE, {"type": "null"}]}
CODES = ["MISSING_FIELDS", "IMAGE_TOO_LARGE", "IMAGE_TYPE", "INVALID_DATES"]


def outcome(ok_properties, codes):
    return {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, **ok_properties}, "required": ["ok", *ok_properties]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": codes}}, "required": ["ok", "code"]}]}


image = {"type": "object", "properties": {
    "data": {"type": "string", "description": "The image bytes in standard base64 with padding."},
    "mimeType": {"type": "string", "pattern": "^image/[a-z0-9-]+$"},
    "bytes": {"type": "integer", "minimum": 1, "description": "The decoded size, measured from data."}},
    "required": ["data", "mimeType", "bytes"], "additionalProperties": False}
coverage = {"itemSlugs": SLUGS, "categorySlugs": SLUGS, "allItems": BOOLEAN}
values = {"title": TEXTS, "conditions": TEXTS, **coverage,
          "packSize": {"type": "integer", "minimum": 1, "description": "How many sessions of the item the pack holds."},
          "discountPercent": {"type": "integer", "minimum": 1, "maximum": 99},
          "activateAt": {**INSTANT, "description": "When the schedule switches the promotion on; null for none."},
          "deactivateAt": {**INSTANT, "description": "When the schedule switches it off; after activateAt when both are set."},
          "image": {"oneOf": [ref("PromotionImage"), {"type": "null"}]}}

schemas = {
    "LocalText": TEXTS,
    "PromotionImage": {**image, "description": "An image kept in the document itself, as the source kept it."},
    "Coverage": {"type": "object", "properties": coverage, "required": list(coverage),
                 "description": "Which catalogue items a promotion covers: all items, the items named, and the items of the categories named."},
    "PromotionValues": {"type": "object", "properties": values, "required": list(values), "additionalProperties": False,
                        "description": "What the owner edits."},
    "Promotion": {"type": "object", "properties": {
        "_id": ID, **values, "active": BOOLEAN, "createdAt": DATE, "updatedAt": DATE},
        "required": ["_id", *values, "active", "createdAt", "updatedAt"], "additionalProperties": False,
        "description": "A promotion as stored (com.clodhub/promotion): a pack of packSize sessions of one covered item at discountPercent off, "
                       "sold as a gift card for that many sessions."},
    "PromotionInput": {"type": "object", "properties": {
        "title": TEXTS, "conditions": TEXTS, **coverage,
        "packSize": {"type": "number", "description": "Rounded and kept from 1 to maximumPackSize; 0 or missing is MISSING_FIELDS."},
        "discountPercent": {"type": "number", "description": "Rounded and kept from 1 to 99; 0 or missing is MISSING_FIELDS."},
        "activateAt": {"oneOf": [DATE, {"type": "string", "maxLength": 0}, {"type": "null"}],
                       "description": "A Date or date-time text with its zone (Z or +hh:mm); empty or null for none."},
        "deactivateAt": {"oneOf": [DATE, {"type": "string", "maxLength": 0}, {"type": "null"}]},
        "image": {"oneOf": [{"type": "object", "properties": {"data": TEXT, "mimeType": TEXT}, "required": ["data", "mimeType"]}, {"type": "null"}],
                  "description": "Base64 data and its MIME type; the size is measured from the data. null removes the image."}},
        "description": "What the owner's form sends. Unknown fields are ignored."},
    "IndexEntry": {"type": "object", "properties": {"slug": TEXT, "categorySlug": TEXT}, "required": ["slug", "categorySlug"],
                   "description": "One catalogue item, as shop-catalogue's index() lists them."},
    "CatalogueItem": {"type": "object", "properties": {
        "slug": TEXT, "categorySlug": TEXT,
        "options": {"type": "array", "items": {"type": "object", "properties": {"minutes": {"type": ["integer", "null"]}, "price": MONEY},
                                               "required": ["minutes", "price"]}}},
        "required": ["slug", "categorySlug", "options"], "description": "A catalogue item with its price options (shop-catalogue's CatalogueItem)."},
    "PackOffer": {"type": "object", "properties": {
        "promotionId": ID, "packSize": {"type": "integer", "minimum": 1}, "discountPercent": {"type": "integer", "minimum": 0, "maximum": 100},
        "price": {**MONEY, "description": "The whole pack's price."}},
        "required": ["promotionId", "packSize", "discountPercent", "price"], "additionalProperties": False,
        "description": "The pack gift cards' checkout takes as its option pack."},
    "ScheduleState": {"type": "object", "properties": {
        "_id": ID, "active": BOOLEAN,
        "activateAt": {"oneOf": [DATE, {"type": "null"}], "description": "A Date, or its ISO 8601 text as JSON gives it."},
        "deactivateAt": {"oneOf": [DATE, {"type": "null"}]}},
        "required": ["_id", "active", "activateAt", "deactivateAt"]},
    "PromotionSettings": {"type": "object", "properties": {
        "maximumPackSize": {"type": "integer", "minimum": 1, "maximum": 1000, "default": 100},
        "maximumImageBytes": {"type": "integer", "minimum": 1, "maximum": 10485760, "default": 524288},
        "featuredCount": {"type": "integer", "minimum": 1, "maximum": 100, "default": 2},
        "imageTypes": {"type": "array", "items": {"type": "string"}, "minItems": 1, "default": ["jpeg", "png", "webp", "gif"],
                       "description": "Accepted image subtypes: image/<type>."}},
        "required": ["maximumPackSize", "maximumImageBytes", "featuredCount", "imageTypes"], "additionalProperties": False},
    "RawSettings": {"type": "object", "properties": {
        "maximumPackSize": {"type": ["integer", "string"]}, "maximumImageBytes": {"type": ["integer", "string"]},
        "featuredCount": {"type": ["integer", "string"]},
        "imageTypes": {"oneOf": [{"type": "string", "description": "Subtypes separated by spaces, such as jpeg png webp gif."},
                                 {"type": "array", "items": TEXT}]}},
        "description": "Settings as numbers and lists or as the rendered template's text; unset and unrendered ({{name}}) values take the defaults."},
    "CreateOptions": {"type": "object", "properties": {
        "records": {"description": "The records store (com.clodhub/records); the promotions live in its collection promotions (PROMOTIONS_COLLECTION)."},
        "now": {"description": "Returns the current Date, for timestamps and schedules; the system clock by default."},
        "settings": {**ref("RawSettings"), "description": "Settings that replace the installed ones."}},
        "required": ["records"], "additionalProperties": False},
    "Promotions": {"type": "object", "properties": {"settings": ref("PromotionSettings")}, "required": ["settings"],
                   "description": "The shop's promotions in a records store."},
    "InputCode": {"enum": CODES},
}

errors = {
    "InvalidSettings": (-32030, "RangeError: a setting outside its range or grammar"),
    "InvalidArgument": (-32031, "RangeError: an amount, pack size, percentage, minor digits or limit outside its range"),
}

COVERAGE = param("promo", ref("Coverage"))
INDEX = param("index", {"type": "array", "items": ref("IndexEntry")})
PROMOTION_ID = param("promotionId", ANY, description="A promotion's _id; anything else is NOT_FOUND.")
ONE = lambda codes: outcome({"promotion": ref("Promotion")}, codes)  # noqa: E731
methods = [
    method("coversItem", "Whether the promotion covers an item: it covers all items, names the item, or names the item's own category.",
           [COVERAGE, param("slug", TEXT), param("categorySlug", TEXT)], BOOLEAN, tags=WEB, result_name="covered"),
    method("coveredItems", "The catalogue items the promotion covers: its named items first, then the items of its categories in catalogue "
           "order, each once; for all items, the whole index. Named items the catalogue no longer has are left out.",
           [COVERAGE, INDEX], {"type": "array", "items": ref("IndexEntry")}, tags=WEB, result_name="items"),
    method("packPrice", "The price of a pack: itemPrice x packSize less discountPercent, rounded half up to whole currency units "
           "(10^minorDigits minor units).",
           [param("itemPrice", MONEY), param("packSize", {"type": "integer", "minimum": 1}),
            param("discountPercent", {"type": "number", "minimum": 0, "maximum": 100}),
            param("minorDigits", {"type": "integer", "minimum": 0, "maximum": 4, "default": 2}, required=False,
                  description="The currency's minor digits (money's minorDigits): 2 for EUR, 0 for JPY.")],
           MONEY, ("InvalidArgument",), tags=WEB, result_name="price"),
    method("packOffer", "The pack a gift card checkout sells for one item and length, priced from the catalogue option: INACTIVE when the "
           "promotion is off, NOT_COVERED when it does not cover the item, UNKNOWN_OPTION when the item has no option of that many minutes.",
           [param("promo", {"allOf": [ref("Coverage"), {"type": "object", "properties": {
               "_id": ID, "active": BOOLEAN, "packSize": INTEGER, "discountPercent": INTEGER}, "required": ["_id", "active", "packSize", "discountPercent"]}]}),
            param("item", ref("CatalogueItem")), param("minutes", INTEGER),
            param("minorDigits", {"type": "integer", "minimum": 0, "maximum": 4, "default": 2}, required=False)],
           outcome({"pack": ref("PackOffer"), "itemPrice": MONEY, "minutes": INTEGER}, ["INACTIVE", "NOT_COVERED", "UNKNOWN_OPTION"]),
           tags=WEB, result_name="offer"),
    method("linkTarget", "The item a promotion's card links to: its first named item the catalogue has, else the first item of its first "
           "category that has any, else for a promotion on all items the fallback item when the catalogue has it; null otherwise.",
           [COVERAGE, INDEX, param("fallbackSlug", {"type": ["string", "null"]})],
           {"oneOf": [{"type": "object", "properties": {"itemSlug": TEXT, "categorySlug": TEXT}, "required": ["itemSlug", "categorySlug"]},
                      {"type": "null"}]}, tags=WEB, result_name="target"),
    method("validatePromotionInput", "Checks the owner's form. MISSING_FIELDS: no title in any language, a pack size or discount that is "
           "missing, 0 or not a number, malformed texts or slug lists, or nothing covered. IMAGE_TOO_LARGE: more than maximumImageBytes. "
           "IMAGE_TYPE: not base64 or not one of imageTypes. INVALID_DATES: a date that is not an instant with its zone, or an end not after "
           "the start. Pack size and discount are rounded and kept within bounds. With partial, only the fields given are checked and "
           "returned, for an update.",
           [param("input", ref("PromotionInput")), param("settings", ref("PromotionSettings"), required=False,
                                                         description="The installed settings by default."),
            param("partial", BOOLEAN, required=False)],
           outcome({"value": ref("PromotionValues")}, CODES), tags=WEB, result_name="checked"),
    method("checkValues", "The checks that need a whole promotion, as an update makes it: something covered and a title (MISSING_FIELDS), "
           "the end after the start (INVALID_DATES); null when it holds.",
           [param("values", ref("PromotionValues"))], {"oneOf": [ref("InputCode"), {"type": "null"}]}, tags=WEB, result_name="code"),
    method("dueChanges", "The schedule switches due at now: inactive promotions whose start has passed and whose end has not (activate), "
           "active promotions whose end has passed (deactivate). A promotion whose start and end have both passed stays off.",
           [param("promos", {"type": "array", "items": ref("ScheduleState")}), param("now", DATE)],
           {"type": "object", "properties": {"activate": {"type": "array", "items": ID}, "deactivate": {"type": "array", "items": ID}},
            "required": ["activate", "deactivate"]}, tags=WEB, result_name="changes"),
    method("settingsFrom", "Converts and checks settings given as numbers and lists or as rendered template text; unset and unrendered "
           "values take the defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("PromotionSettings"),
           ("InvalidSettings",), tags=WEB, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("PromotionSettings"),
           ("InvalidSettings",), tags=WEB, result_name="settings"),
    method("createPromotions", "The shop's promotions in the records store, with the installed settings or options.settings over them.",
           [param("options", ref("CreateOptions"))], ref("Promotions"), ("InvalidSettings",), result_name="promotions"),
    method("Promotions.ensureIndexes", "Creates the index the storefront's lists use.", [], {"type": "null"}),
    method("Promotions.applySchedules", "Switches on the promotions whose start has passed (and end has not) and switches off those whose "
           "end has passed, setting updatedAt; resolves to how many changed. list, featured and get call it first.",
           [], {"type": "object", "properties": {"activated": INTEGER, "deactivated": INTEGER}, "required": ["activated", "deactivated"]},
           result_name="changed"),
    method("Promotions.list", "Every promotion, or the active ones with activeOnly, newest first.",
           [param("filter", {"type": "object", "properties": {"activeOnly": BOOLEAN}}, required=False)],
           {"type": "array", "items": ref("Promotion")}, result_name="promotions"),
    method("Promotions.featured", "The newest active promotions, limit of them (featuredCount by default).",
           [param("limit", {"type": "integer", "minimum": 1}, required=False)], {"type": "array", "items": ref("Promotion")},
           ("InvalidArgument",), result_name="promotions"),
    method("Promotions.get", "One promotion for the storefront; an inactive one is INACTIVE.", [PROMOTION_ID],
           ONE(["NOT_FOUND", "INACTIVE"]), result_name="found"),
    method("Promotions.create", "Checks the input (validatePromotionInput) and stores a new promotion, switched off; its schedule or "
           "setActive switches it on.", [param("input", ref("PromotionInput"))], ONE(CODES), result_name="created"),
    method("Promotions.update", "Checks the fields given (validatePromotionInput with partial) and the promotion they make (checkValues), "
           "then changes them and updatedAt.", [PROMOTION_ID, param("input", ref("PromotionInput"))], ONE([*CODES, "NOT_FOUND"]),
           result_name="updated"),
    method("Promotions.remove", "Deletes a promotion. Gift cards already sold for it keep their sessions.", [PROMOTION_ID],
           outcome({}, ["NOT_FOUND"]), result_name="removed"),
    method("Promotions.setActive", "Switches a promotion on or off by hand. Switching off clears a start that has passed and switching on "
           "clears an end that has passed, so applySchedules does not undo it; schedules still to come are kept. An active that is not a "
           "boolean is MISSING_FIELDS.", [PROMOTION_ID, param("active", BOOLEAN)], ONE(["NOT_FOUND", "MISSING_FIELDS"]), result_name="switched"),
]

doc = document("com.clodhub/promotions", "Promotions of a shop: a pack of sessions of a covered catalogue item at a discount, with a title and "
               "conditions in each language, an optional image kept in the document and a schedule that switches it on and off. The "
               "pack is sold as a gift card for that many sessions (the application passes packOffer's pack to gift cards' checkout; "
               "promotions never calls gift cards). Coverage, pack prices, links, input checks and due schedules are pure and run in the "
               "browser and on the server; the server keeps the promotions in a records store (com.clodhub/records).",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "promotions.json")

DATE_LINE = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
             "additionalProperties": False}
stored_image = {**image, "properties": {**image["properties"], "mimeType": {"type": "string", "pattern": "^image/[a-z0-9-]+$"}}}
record = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/promotion", "x-version": "1.0.0",
    "description": "A promotion as kept in the records collection promotions, in the form of a records export line's document: each date "
                   "is {\"$date\": ISO 8601 text}.",
    "type": "object",
    "properties": {
        "_id": {"type": "string", "minLength": 1},
        "title": {**TEXTS, "minProperties": 1}, "conditions": TEXTS,
        "itemSlugs": SLUGS, "categorySlugs": SLUGS, "allItems": {"type": "boolean"},
        "packSize": {"type": "integer", "minimum": 1, "maximum": 1000},
        "discountPercent": {"type": "integer", "minimum": 1, "maximum": 99},
        "active": {"type": "boolean"},
        "activateAt": {"oneOf": [{"$ref": "#/$defs/date"}, {"type": "null"}]},
        "deactivateAt": {"oneOf": [{"$ref": "#/$defs/date"}, {"type": "null"}]},
        "createdAt": {"$ref": "#/$defs/date"}, "updatedAt": {"$ref": "#/$defs/date"},
        "image": {"oneOf": [stored_image, {"type": "null"}]},
    },
    "required": ["_id", "title", "conditions", "itemSlugs", "categorySlugs", "allItems", "packSize", "discountPercent", "active",
                 "activateAt", "deactivateAt", "createdAt", "updatedAt", "image"],
    "additionalProperties": False,
    "$defs": {"date": DATE_LINE},
    "x-clodhub-modules": {},
}
(CLASS / "promotion.schema.json").write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "promotions.json", CLASS / "promotion.schema.json")
