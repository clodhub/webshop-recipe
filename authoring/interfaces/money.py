#!/usr/bin/env python3
"""Writes the money class: money.json (amounts in minor units, their formatting and parsing) and class.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "money-class"
TYPE = "com.clodhub/money"
BOTH = ("web", "server")
CURRENCY = {"type": "string", "pattern": "^[A-Z]{3}$",
            "description": "An upper-case ISO 4217 code with a minor unit (EUR, GBP, CHF, JPY, KWD); lower case and unknown codes are refused."}
LANGUAGE = {"type": "string", "description": "A BCP 47 language tag such as en, es or de-CH."}

schemas = {
    "Money": {**MONEY, "description": "An amount as a whole number of the currency's minor unit (cents for EUR, yen for JPY, fils for KWD)."},
    "CurrencyCode": CURRENCY,
    "FormatOptions": {"type": "object", "properties": {
        "wholeUnits": {"enum": ["auto", "always", "never"], "default": "auto",
                       "description": "auto: no minor digits when the amount is a whole number of units (€45, €37.50); always: rounded to "
                                      "whole units, halves away from zero (€38 for 37.50); never: every minor digit (€45.00)."},
        "symbolBefore": {"type": "boolean", "default": False,
                         "description": "The sign before the number whatever the language, with no space unless the sign is written in "
                                        "letters (€37,50 in Spanish, CHF 60)."},
        "grouping": {"type": "boolean", "default": True, "description": "false writes no thousands separators (€1234.56)."}},
        "additionalProperties": False},
    "MoneySettings": {"type": "object", "properties": {"currency": CURRENCY}, "required": ["currency"], "additionalProperties": False,
                      "description": "The installed settings: the shop's currency. DEFAULT_SETTINGS, an exported constant, is {currency: EUR}."},
    "RawSettings": {"type": "object", "properties": {"currency": ANY}, "additionalProperties": True,
                    "description": "Setting values; a value still in its {{name}} form, as before installation, takes the default."},
}

errors = {
    "InvalidCurrency": (-32020, "RangeError: the currency is not an upper-case ISO 4217 code with a minor unit"),
    "InvalidAmount": (-32021, "RangeError: an amount is not a whole number of minor units, or a number is not finite"),
    "InvalidOptions": (-32022, "RangeError: wholeUnits is not auto, always or never"),
    "InvalidLanguage": (-32023, "RangeError: the language is not a well-formed language tag"),
    "InvalidSettings": (-32024, "RangeError: a setting value does not fit"),
}

methods = [
    method("formatMoney", "The amount as the language writes it with Intl.NumberFormat and the currency's narrow sign: €37.50 in "
           "English and 37,50 € in Spanish; £12.50 and 12,50 £. With wholeUnits auto (the default) a whole amount has no minor digits: "
           "€45, 45 €. A negative amount that rounds to zero has no minus.",
           [param("amount", ref("Money")), param("currency", ref("CurrencyCode")), param("language", LANGUAGE),
            param("options", ref("FormatOptions"), required=False)], TEXT,
           ("InvalidCurrency", "InvalidAmount", "InvalidOptions", "InvalidLanguage"), tags=BOTH, result_name="text"),
    method("parseMoney", "The first amount in the text written with the currency's code (in capitals, small letters or with a capital "
           "first) or one of its signs before or after the number, spaces allowed between: 85€, 85 €, €85, 37,50 €, 1.200,00 €, 60,- €, "
           "EUR 60, CHF 60, CHF60, $1,200.00 (USD), £60 (GBP). Every script's decimal digits count, and direction marks are ignored. "
           "The last . or , is the decimal mark, except that a single one followed by exactly three digits groups thousands (1.200 €) "
           "unless the currency has three minor digits; spaces and apostrophes also group thousands. A number joined to a word (x60 €) "
           "is no amount. Null when no number carries the currency's code or sign: 50 minutes, 37,50, £60 for EUR, or an amount with "
           "more minor digits than the currency has. Whatever formatMoney writes reads back as the same amount, except a whole "
           "amount of 1000 or more units in a currency with three minor digits (KWD 1,000 reads as 1.000). The currency defaults to "
           "the installed setting.",
           [param("text", TEXT), param("currency", ref("CurrencyCode"), required=False)],
           {"oneOf": [ref("Money"), {"type": "null"}]}, ("InvalidCurrency",), tags=BOTH, result_name="amount"),
    method("fromMajor", "Units (37.5) as minor units (3750 for EUR, 38 for JPY 37.5), rounded with Math.round after the binary error of "
           "the product is dropped (1.005 EUR is 101).",
           [param("units", {"type": "number"}), param("currency", ref("CurrencyCode"))], ref("Money"),
           ("InvalidCurrency", "InvalidAmount"), tags=BOTH, result_name="amount"),
    method("toMajor", "Minor units as units: 3750 EUR is 37.5, 1200 JPY is 1200, 1234 KWD is 1.234.",
           [param("amount", ref("Money")), param("currency", ref("CurrencyCode"))], {"type": "number"},
           ("InvalidCurrency", "InvalidAmount"), tags=BOTH, result_name="units"),
    method("minorDigits", "The currency's ISO 4217 minor digits: JPY 0, EUR 2, KWD 3, CLF 4.",
           [param("currency", ref("CurrencyCode"))], {"type": "integer", "minimum": 0, "maximum": 4}, ("InvalidCurrency",), tags=BOTH,
           result_name="digits"),
    method("percentOf", "Math.round(amount * percent / 100): half a minor unit rounds up (50% of 1005 is 503).",
           [param("amount", ref("Money")), param("percent", {"type": "number"})], ref("Money"), ("InvalidAmount",), tags=BOTH,
           result_name="amount"),
    method("settingsFrom", "Converts and checks setting values; a missing value takes its default.",
           [param("raw", ref("RawSettings"))], ref("MoneySettings"), ("InvalidSettings",), tags=BOTH, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install (the defaults before installation).", [], ref("MoneySettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
]

doc = document(TYPE, "Money as whole numbers of a currency's minor unit, with the currency's ISO 4217 minor digits, formatting by "
               "language through Intl.NumberFormat, reading prices written in text, and percentages: the same pure functions in the "
               "browser and on the server. Amounts are integers, so 37.50 EUR is 3750 and never a binary fraction.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "money.json")

suite = {"id": "shared", "root": "package", "argv": ["node", "classes/money-class/check.mjs"], "cwd": ".", "prepare": [],
         "tools": {"node": "26.5"}, "fixtures": ["classes/money-class/check.mjs"], "locks": [], "network": False,
         "timeoutSeconds": 60, "expectedExit": 0, "scope": "required-local", "requirements": []}
descriptor = {
    "format": 3, "name": "pkg:clod/com.clodhub/money-class", "version": "1.0.0", "title": "Money",
    "summary": "Amounts in a currency's minor units: formatting by language, reading written prices, minor digits and percentages",
    "category": "commerce/catalogue-and-pricing", "presentation": "none",
    "provides": [{"type": TYPE, "version": "1.0.0", "path": "classes/money-class/money.json",
                  "modules": {"web": ["web/index.ts"], "server": ["server/index.ts"]}}],
    "requires": [],
    "settings": {"type": "object", "properties": {"currency": {"type": "string", "pattern": "^[A-Z][A-Z0-9_]{0,63}$"}},
                 "required": [], "additionalProperties": False},
    "inventory": [], "verification": [suite],
}
write(descriptor, CLASS / "class.json")
print("wrote", CLASS / "money.json", CLASS / "class.json")
