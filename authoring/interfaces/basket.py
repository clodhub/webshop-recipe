#!/usr/bin/env python3
"""Writes the basket class: basket.json (the basket the reserve page keeps and the lines the server reads) and class.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "basket-class"
TYPE = "com.clodhub/basket"
BOTH = ("web", "server")
SLUG = {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$"}
MINUTES = {"type": "integer", "minimum": 1}
CATEGORY = {"type": "string", "pattern": "^([a-z0-9]+(-[a-z0-9]+)*)?$", "description": "A category slug, or empty when not known."}
FIELDS = {"itemSlug": SLUG, "itemName": {"type": "string", "minLength": 1, "maxLength": 500}, "categorySlug": CATEGORY, "minutes": MINUTES,
          "price": {**MONEY, "minimum": 0, "description": "What the page showed for the line, in minor units; the server never trusts it."}}

schemas = {
    "BasketLine": {"type": "object", "properties": {"id": {"type": "string", "minLength": 1}, **FIELDS},
                   "required": ["id", *FIELDS], "additionalProperties": False},
    "NewLine": {"type": "object", "properties": FIELDS, "required": list(FIELDS),
                "description": "A line without its id; other fields are left out of the basket."},
    "BasketTotals": {"type": "object", "properties": {
        "count": {"type": "integer", "minimum": 0},
        "minutes": {"type": "integer", "minimum": 0, "description": "totalMinutes(lines, gapMinutes): the lengths with a gap between each two."},
        "price": {**MONEY, "description": "totalPrice(lines)."}},
        "required": ["count", "minutes", "price"], "additionalProperties": False},
    "BasketSnapshot": {"type": "object", "properties": {"lines": {"type": "array", "items": ref("BasketLine")}, "totals": ref("BasketTotals")},
                       "required": ["lines", "totals"], "additionalProperties": False,
                       "description": "Frozen; the same object from snapshot() until the lines change."},
    "BasketOptions": {"type": "object", "properties": {
        "gapMinutes": {"type": "integer", "minimum": 0, "maximum": 240, "description": "The installed setting when omitted."},
        "maximumLines": {"type": "integer", "minimum": 1, "maximum": 100, "description": "The installed setting when omitted."},
        "lines": {"type": "array", "items": ref("BasketLine"), "description": "The lines to start with (createBasket only)."},
        "newId": {"description": "A function returning a new line id; crypto.randomUUID by default."}},
        "additionalProperties": False},
    "Basket": {"type": "object", "description": "A basket of lines in the page. Lines are frozen copies; listeners are called after every change."},
    "AddResult": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "id": TEXT}, "required": ["ok", "id"]},
        {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": ["BASKET_FULL", "INVALID_LINE"]}}, "required": ["ok", "code"]}]},
    "RequestedLine": {"type": "object", "properties": {"itemSlug": SLUG, "minutes": MINUTES, "categorySlug": CATEGORY},
                      "required": ["itemSlug", "minutes", "categorySlug"], "additionalProperties": False},
    "RequestedLines": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "lines": {"type": "array", "items": ref("RequestedLine"), "minItems": 1}},
         "required": ["ok", "lines"]},
        {"type": "object", "properties": {"ok": {"const": False}, "code": {"const": "INVALID_LINES"}}, "required": ["ok", "code"]}]},
    "BasketSettings": {"type": "object", "properties": {"gapMinutes": {"type": "integer", "minimum": 0, "maximum": 240},
                                                       "maximumLines": {"type": "integer", "minimum": 1, "maximum": 100}},
                       "required": ["gapMinutes", "maximumLines"], "additionalProperties": False,
                       "description": "The installed settings. DEFAULT_SETTINGS, an exported constant, is {gapMinutes: 5, maximumLines: 20}."},
    "RawSettings": {"type": "object", "properties": {"gapMinutes": ANY, "maximumLines": ANY}, "additionalProperties": True,
                    "description": "Setting values as numbers or digits; a value still in its {{name}} form, as before installation, takes the default."},
}

errors = {
    "InvalidArgument": (-32040, "RangeError: an option, starting line, listener, length or price is not of its kind, or newId gave an empty or "
                                "repeated id"),
    "InvalidSettings": (-32041, "RangeError: a setting value is not a whole number in its range"),
}

methods = [
    method("createBasket", "A new basket, empty or with the given lines.", [param("options", ref("BasketOptions"), required=False)], ref("Basket"),
           ("InvalidArgument",), tags=BOTH, result_name="basket"),
    method("Basket.lines", "The lines in the order added: the same frozen list until a change.", [], {"type": "array", "items": ref("BasketLine")},
           tags=BOTH, result_name="lines"),
    method("Basket.add", "Adds a line with a new id: INVALID_LINE when a field is missing or of the wrong kind, BASKET_FULL at maximumLines.",
           [param("line", ref("NewLine"))], ref("AddResult"), ("InvalidArgument",), tags=BOTH),
    method("Basket.remove", "Removes the line with this id; false when there is none.", [param("id", TEXT)], BOOLEAN, tags=BOTH, result_name="removed"),
    method("Basket.clear", "Removes every line (listeners are called only when there was one).", [], {"type": "null"}, tags=BOTH),
    method("Basket.totals", "The line count, the minutes with gaps and the price.", [], ref("BasketTotals"), tags=BOTH, result_name="totals"),
    method("Basket.subscribe", "Calls the listener after every change; returns the function that stops it. For useSyncExternalStore.",
           [param("listener", {"description": "A function of no arguments."})], {"description": "A function that stops the listener."},
           ("InvalidArgument",), tags=BOTH, result_name="unsubscribe"),
    method("Basket.snapshot", "The lines and totals as one frozen object, the same object until the lines change (useSyncExternalStore's getSnapshot).",
           [], ref("BasketSnapshot"), tags=BOTH, result_name="snapshot"),
    method("Basket.serialise", "The lines as text for the page to keep (localStorage): {\"format\": 1, \"lines\": [...]}.", [], TEXT, tags=BOTH,
           result_name="text"),
    method("restoreBasket", "The basket serialise() wrote. Text that is not a saved basket (null, not JSON, another format) gives an empty "
           "basket; lines that are not valid, repeat an id or pass maximumLines are left out.",
           [param("text", {"type": ["string", "null"]}), param("options", ref("BasketOptions"), required=False)], ref("Basket"),
           ("InvalidArgument",), tags=BOTH, result_name="basket"),
    method("totalMinutes", "The sum of the lengths plus gapMinutes between each two lines; 0 for no lines.",
           [param("lines", {"type": "array", "items": {"type": "object", "properties": {"minutes": {"type": "integer", "minimum": 0}}, "required": ["minutes"]}}),
            param("gapMinutes", {"type": "integer", "minimum": 0})], {"type": "integer", "minimum": 0}, ("InvalidArgument",), tags=BOTH,
           result_name="minutes"),
    method("totalPrice", "The sum of the prices, in minor units.",
           [param("lines", {"type": "array", "items": {"type": "object", "properties": {"price": MONEY}, "required": ["price"]}})], MONEY,
           ("InvalidArgument",), tags=BOTH, result_name="price"),
    method("parseRequestedLines", "The lines a reservation request posted, as the server may use them: a list of 1 to maximumLines objects, "
           "each with an item slug and a positive whole number of minutes; categorySlug is kept when it is a slug and is empty otherwise. "
           "Names, prices and other fields are not read: the server prices lines from the catalogue. INVALID_LINES for anything else.",
           [param("raw", ANY), param("options", {"type": "object", "properties": {"maximumLines": {"type": "integer", "minimum": 1, "maximum": 100}},
                                                  "additionalProperties": False}, required=False)],
           ref("RequestedLines"), ("InvalidArgument",), tags=BOTH),
    method("settingsFrom", "Converts and checks setting values; a missing value takes its default.", [param("raw", ref("RawSettings"))],
           ref("BasketSettings"), ("InvalidSettings",), tags=BOTH, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install (the defaults before installation).", [], ref("BasketSettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
]

doc = document(TYPE, "The basket of a shop's booking page: lines of an item and a length added and removed in the browser, totals with a "
               "gap between items, a snapshot for React's useSyncExternalStore, text to keep it across visits, and the server's reading of "
               "the lines a request posts. Framework-free; the same functions in the browser and on the server.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "basket.json")

suite = {"id": "shared", "root": "package", "argv": ["node", "classes/basket-class/check.mjs"], "cwd": ".", "prepare": [],
         "tools": {"node": "26.5"}, "fixtures": ["classes/basket-class/check.mjs"], "locks": [], "network": False,
         "timeoutSeconds": 60, "expectedExit": 0, "scope": "required-local", "requirements": []}
descriptor = {
    "format": 3, "name": "pkg:clod/com.clodhub/basket-class", "version": "1.0.0", "title": "Basket",
    "summary": "A booking basket kept in the page, with totals, change notification and saved text, and the server's reading of posted lines",
    "category": "commerce/orders", "presentation": "none",
    "provides": [{"type": TYPE, "version": "1.0.0", "path": "classes/basket-class/basket.json",
                  "modules": {"web": ["web/index.ts"], "server": ["server/index.ts"]}}],
    "requires": [],
    "settings": {"type": "object", "properties": {"gapMinutes": {"type": "integer"}, "maximumLines": {"type": "integer"}},
                 "required": [], "additionalProperties": False},
    "inventory": [], "verification": [suite],
}
write(descriptor, CLASS / "class.json")
print("wrote", CLASS / "basket.json", CLASS / "class.json")
