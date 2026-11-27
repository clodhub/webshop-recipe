#!/usr/bin/env python3
"""Writes classes/cookie-consent-class/cookie-consent.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "cookie-consent-class"
CATEGORY = {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,31}$", "description": "A lower-case word other than essential, such as analytics."}
CATEGORIES = {"type": "array", "items": CATEGORY, "uniqueItems": True}
NAME = {"type": "string", "pattern": "^[A-Za-z][A-Za-z0-9_]{0,63}$", "description": "The consent cookie's name."}
DAYS = {"type": "integer", "minimum": 1, "maximum": 400, "description": "How long the choice is kept; browsers keep no cookie longer than 400 days."}
HOST = {"type": ["string", "null"], "description": "The page's host name (location.hostname); null or absent writes the host-only cookie alone."}
WEB = ("web",)

schemas = {
    "Consent": {"type": "object", "properties": {"essential": {"const": True}}, "required": ["essential"],
                "additionalProperties": {"type": "boolean"}, "propertyNames": {"pattern": "^[a-z][a-z0-9-]{0,31}$"},
                "description": "The visitor's choice: essential is always true; every other category is true (allowed) or false."},
    "CookieConsentSettings": {"type": "object", "properties": {
        "cookieName": {**NAME, "default": "shop_cookie_consent"}, "maxAgeDays": {**DAYS, "default": 365},
        "categories": {**CATEGORIES, "default": ["analytics", "marketing"],
                       "description": "The categories the banner asks about; the setting is a space-separated list, or none for no categories."}},
        "required": ["cookieName", "maxAgeDays", "categories"], "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": True,
                    "description": "Settings as values or as the text clod renders into the settings template; a missing value, or one "
                                   "still in its {{name}} form, takes the default."},
    "CookieOptions": {"type": "object", "properties": {"name": NAME, "maxAgeDays": DAYS, "hostname": HOST},
                      "required": ["name", "maxAgeDays"], "additionalProperties": False},
    "StoreOptions": {"type": "object", "properties": {
        "document": {"description": "An object with a cookie property read and written as document.cookie is: the page's document."},
        "name": NAME, "categories": CATEGORIES, "maxAgeDays": DAYS,
        "hostname": {**HOST, "description": "The page's host name; location.hostname when absent."}},
        "required": ["document", "name", "categories", "maxAgeDays"], "additionalProperties": False},
    "ConsentStore": {"type": "object",
                     "description": "The visitor's consent for a page, read from and written to its cookies, for a banner rendered by the "
                                    "application (React reads it with useSyncExternalStore(store.subscribe, store.current))."},
}

errors = {
    "InvalidSettings": (-32040, "RangeError: a setting is not of its form, or maxAgeDays is outside 1 to 400"),
    "InvalidCategory": (-32041, "RangeError: a category is not a lower-case word, is essential, or is listed twice"),
    "InvalidConsent": (-32042, "RangeError: a consent value is not true or false, or essential is false"),
}

methods = [
    method("readConsent", "The consent stored in the named cookie of a document.cookie string or a Cookie header; null when there is none "
           "or it cannot be read. Of two cookies with the name, the first that reads wins.",
           [param("cookieText", {"type": ["string", "null"]}), param("name", NAME)], {"oneOf": [ref("Consent"), {"type": "null"}]},
           ("InvalidSettings",), tags=WEB, result_name="consent"),
    method("consentCookies", "The cookie strings that store a consent, for document.cookie or Set-Cookie: one for the host's parent domain "
           "when it has one, written first so its sibling sites share the choice, then one for the host alone. Path /, SameSite=Lax, "
           "Max-Age of maxAgeDays.",
           [param("consent", ref("Consent")), param("options", ref("CookieOptions"))], {"type": "array", "items": TEXT, "minItems": 1, "maxItems": 2},
           ("InvalidSettings", "InvalidConsent"), tags=WEB, result_name="cookies"),
    method("parentDomain", "The domain one level above the host (shop.example.com gives example.com); null for localhost, IP addresses, "
           "single-label hosts and hosts directly under a top-level domain.", [param("hostname", {"type": ["string", "null"]})],
           {"type": ["string", "null"]}, tags=WEB, result_name="domain"),
    method("acceptAll", "A consent allowing every category.", [param("categories", CATEGORIES)], ref("Consent"), ("InvalidCategory",), tags=WEB,
           result_name="consent"),
    method("rejectAll", "A consent refusing every category; essential cookies stay allowed.", [param("categories", CATEGORIES)], ref("Consent"),
           ("InvalidCategory",), tags=WEB, result_name="consent"),
    method("allows", "Whether cookies of the category may be set: essential always, any other only when the consent says true.",
           [param("consent", {"oneOf": [ref("Consent"), {"type": "null"}]}), param("category", TEXT)], BOOLEAN, tags=WEB, result_name="allowed"),
    method("createConsentStore", "A consent store for the page.", [param("options", ref("StoreOptions"))], ref("ConsentStore"),
           ("InvalidSettings", "InvalidCategory"), tags=WEB, result_name="store"),
    method("ConsentStore.current", "The stored consent when it answers every category, else null so the banner shows (also after a category "
           "is added). With no categories it is always a consent of essential alone. The same object until the cookie changes.", [],
           {"oneOf": [ref("Consent"), {"type": "null"}]}, tags=WEB, result_name="consent"),
    method("ConsentStore.save", "Stores the answer for each of the store's categories (true only where the consent says true; a category "
           "the consent leaves out is refused, one the store does not ask about is not stored), writes its cookies, tells every listener "
           "and returns what was stored.",
           [param("consent", ref("Consent"))], ref("Consent"), ("InvalidConsent",), tags=WEB, result_name="consent"),
    method("ConsentStore.subscribe", "Calls the listener after each save; returns the function that stops it.",
           [param("listener", {"description": "A function called with no arguments."})], {"description": "A function that unsubscribes."},
           tags=WEB, result_name="unsubscribe"),
    method("settingsFrom", "Converts and checks settings given as values or as rendered template text (categories as a space-separated "
           "list or none); unset and unrendered values take the defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))],
           ref("CookieConsentSettings"), ("InvalidSettings", "InvalidCategory"), tags=WEB, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("CookieConsentSettings"),
           ("InvalidSettings", "InvalidCategory"), tags=WEB, result_name="settings"),
]

doc = document("com.clodhub/cookie-consent", "The visitor's cookie consent for a shop: which categories (analytics, marketing) may set cookies, kept "
               "in a cookie shared by the sites under one parent domain. The application renders the banner; this is the consent model "
               "and its cookie handling, with no framework. Web only.",
               {"web": "web/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "cookie-consent.json")
print("wrote", CLASS / "cookie-consent.json")
