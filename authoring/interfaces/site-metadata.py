#!/usr/bin/env python3
"""Writes classes/site-metadata-class/site-metadata.json."""
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "site-metadata-class"
# The list the component ships (schema.org 30.1), read from its source so the two cannot differ.
TYPES_FILE = HERE.parents[3] / "components" / "site-metadata" / "implementation" / "server" / "business-types.ts"
BUSINESS_TYPES = re.findall(r'"([A-Za-z]+)"', TYPES_FILE.read_text(encoding="utf-8").split("=", 1)[1])
LANGUAGE = {"type": "string", "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", "description": "A language code such as en, es or pt-BR."}
PATH = {"type": "string", "pattern": "^/[^?#\\s]*$", "description": "A page path without the language prefix, such as / or /services/example-category-1."}
ADDRESS = {"type": "string", "description": "An http or https address such as https://shop.example.com (a site may live under a path)."}

schemas = {
    "BusinessType": {"enum": BUSINESS_TYPES, "description": "LocalBusiness or a schema.org type below it, as of schema.org 30.1."},
    "Point": {"type": "object", "properties": {"lat": {"type": "number", "minimum": -90, "maximum": 90}, "lng": {"type": "number", "minimum": -180, "maximum": 180}},
              "required": ["lat", "lng"], "additionalProperties": False},
    "ShopFacts": {"type": "object", "properties": {
        "name": TEXT, "url": ADDRESS, "description": TEXT, "telephone": TEXT, "email": TEXT,
        "address": {"type": "object", "properties": {"street": TEXT, "city": TEXT, "postalCode": TEXT, "region": TEXT,
                                                     "country": {"type": "string", "pattern": "^[A-Z]{2}$", "description": "ISO 3166 alpha-2, such as ES."}},
                    "required": ["country"], "additionalProperties": False},
        "geo": ref("Point"), "priceRange": {"type": "string", "description": "Such as \u20ac\u20ac."},
        "openingHours": {"type": "array", "items": {"type": "string", "pattern": "^(Mo|Tu|We|Th|Fr|Sa|Su)([-,](Mo|Tu|We|Th|Fr|Sa|Su))*( ([01][0-9]|2[0-4]):[0-5][0-9]-([01][0-9]|2[0-4]):[0-5][0-9])?$"},
                         "description": "schema.org opening hours such as Tu-Fr 09:30-13:30 (opening-hours openingHoursSpecification gives them)."},
        "image": ADDRESS, "sameAs": {"type": "array", "items": ADDRESS, "description": "The shop's pages elsewhere, such as its social media."}},
        "required": ["name", "url", "openingHours"], "additionalProperties": False,
        "description": "Text values are written on one line: runs of spaces and line ends become one space."},
    "PageInput": {"type": "object", "properties": {
        "title": TEXT, "description": TEXT, "siteName": TEXT, "siteAddress": ADDRESS, "path": PATH, "language": LANGUAGE,
        "languages": {"type": "array", "items": LANGUAGE, "minItems": 1, "uniqueItems": True,
                      "description": "Every language the page exists in; includes language and defaultLanguage."},
        "defaultLanguage": LANGUAGE,
        "image": {"type": "string", "description": "An http or https address, or a path on the site such as /images/front.jpg; empty for none."},
        "locales": {"type": "object", "additionalProperties": {"type": "string", "pattern": "^[a-z]{2,3}_[A-Z]{2}$"},
                    "description": "Open Graph locales by language, such as {\"en\": \"en_GB\"}; otherwise the language's likely region (en_US, es_ES)."}},
        "required": ["title", "description", "siteName", "siteAddress", "path", "language", "languages", "defaultLanguage"], "additionalProperties": False},
    "PageMetadata": {"type": "object", "description": "What a Next.js generateMetadata returns.", "properties": {
        "title": TEXT, "description": TEXT,
        "alternates": {"type": "object", "properties": {
            "canonical": TEXT, "languages": {"type": "object", "additionalProperties": TEXT,
                                             "description": "The page's address in each language, and x-default for the default language's."}},
                       "required": ["canonical", "languages"]},
        "openGraph": {"type": "object", "properties": {
            "title": TEXT, "description": TEXT, "type": {"const": "website"}, "url": TEXT, "siteName": TEXT, "locale": TEXT,
            "alternateLocale": {"type": "array", "items": TEXT}, "images": {"type": "array", "items": {"type": "object", "properties": {"url": TEXT}}}},
                      "required": ["title", "description", "type", "url", "siteName", "locale"]},
        "twitter": {"type": "object", "properties": {"card": {"enum": ["summary", "summary_large_image"]}, "title": TEXT, "description": TEXT,
                                                    "images": {"type": "array", "items": TEXT}},
                    "required": ["card", "title", "description"]}},
        "required": ["title", "description", "alternates", "openGraph", "twitter"]},
    "SitemapEntry": {"type": "object", "properties": {"path": PATH, "languages": {"type": "array", "items": LANGUAGE, "minItems": 1, "uniqueItems": True},
                                                      "changed": {**DATE, "description": "When the page last changed (a Date); written as its day."}},
                     "required": ["path", "languages"], "additionalProperties": False},
    "SiteMetadataSettings": {"type": "object", "properties": {"businessType": {**ref("BusinessType"), "default": "LocalBusiness"}},
                             "required": ["businessType"], "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": True,
                    "description": "Settings as values or as the text clod renders into the settings template; a missing value, or one "
                                   "still in its {{name}} form, takes the default."},
}

errors = {
    "InvalidSettings": (-32050, "RangeError: businessType is not LocalBusiness or a schema.org type below it"),
    "InvalidInput": (-32051, "RangeError: a value is not of its form: an address that is not http or https, a path without its leading /, "
                             "a language code, opening hours, a country, a page in no listed language"),
}

methods = [
    method("localBusiness", "schema.org structured data (JSON-LD) for the shop: LocalBusiness, or the type given or installed, with its "
           "address, coordinates, contact, price range, opening hours and links. Absent facts are left out.",
           [param("shop", ref("ShopFacts")), param("type", ref("BusinessType"), required=False)],
           {"type": "object", "properties": {"@context": {"const": "https://schema.org"}, "@type": ref("BusinessType")}, "required": ["@context", "@type", "name", "url"]},
           ("InvalidInput", "InvalidSettings"), result_name="data"),
    method("pageMetadata", "The metadata of one page in one language: title, description, the canonical address, the address in every "
           "language with x-default, Open Graph and Twitter cards. Addresses follow localisedPath.",
           [param("input", ref("PageInput"))], ref("PageMetadata"), ("InvalidInput",), result_name="metadata"),
    method("localisedPath", "The as-needed language prefix that next-intl uses: the default language at the path itself, every other at "
           "/<language><path> (/ becomes /<language>). A trailing slash is dropped.",
           [param("path", PATH), param("language", LANGUAGE), param("defaultLanguage", LANGUAGE)], TEXT, ("InvalidInput",), result_name="path"),
    method("sitemapXml", "A sitemap (sitemaps.org 0.9): one url for each page in each of its languages, each with every language version as "
           "an alternate and x-default; at most 50,000 addresses.",
           [param("siteAddress", ADDRESS), param("entries", {"type": "array", "items": ref("SitemapEntry")}), param("defaultLanguage", LANGUAGE)],
           TEXT, ("InvalidInput",), result_name="xml"),
    method("robotsTxt", "robots.txt (RFC 9309) for every crawler: the disallowed path prefixes, or Allow: / when there are none, then the "
           "sitemap's address.", [param("siteAddress", ADDRESS), param("disallow", {"type": "array", "items": {"type": "string", "pattern": "^/[^\\s#]*$"}})],
           TEXT, ("InvalidInput",), result_name="text"),
    method("jsonLdScript", "The JSON text for a <script type=\"application/ld+json\"> element, with <, >, & and the line and paragraph "
           "separators escaped so no value can end the element.", [param("value", ANY)], TEXT, ("InvalidInput",), result_name="text"),
    method("settingsFrom", "Converts and checks the settings; unset and unrendered values take the defaults (DEFAULT_SETTINGS).",
           [param("raw", ref("RawSettings"))], ref("SiteMetadataSettings"), ("InvalidSettings",), result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("SiteMetadataSettings"),
           ("InvalidSettings",), result_name="settings"),
]

doc = document("com.clodhub/site-metadata", "What search engines and link previews read about a shop's site: schema.org structured data for the "
               "business, page metadata in the shape Next.js generateMetadata returns with an address for each language, sitemap.xml and "
               "robots.txt. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors, version="1.1.0")
write(doc, CLASS / "site-metadata.json")
print("wrote", CLASS / "site-metadata.json", f"({len(BUSINESS_TYPES)} business types)")
