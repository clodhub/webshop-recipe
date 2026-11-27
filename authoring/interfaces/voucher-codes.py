#!/usr/bin/env python3
"""Writes classes/voucher-codes-class/voucher-codes.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "voucher-codes-class"
CODE = {"type": "string", "description": "Groups of characters from the alphabet joined by hyphens, such as ABCD-EFGH-JKMN."}

schemas = {
    "VoucherCodeSettings": {"type": "object", "properties": {
        "groups": {"type": "integer", "minimum": 1, "maximum": 8, "default": 3},
        "groupLength": {"type": "integer", "minimum": 2, "maximum": 16, "default": 4},
        "alphabet": {"type": "string", "pattern": "^[A-Z][A-Z0-9]{1,63}$", "default": "ABCDEFGHJKLMNPQRSTUVWXYZ23456789",
                     "description": "Upper-case letters and digits, each once. The default leaves out I, O, 0 and 1, which are easy to misread."}},
        "required": ["groups", "groupLength", "alphabet"], "additionalProperties": False,
        "description": "The shape of the codes generate() makes. They are bearer codes that stay valid for months, so the shape carries at "
                       "least 40 random bits: groups x groupLength x log2(alphabet length) >= 40. generateShort has no such floor."},
    "RawSettings": {"type": "object", "properties": {"groups": ANY, "groupLength": ANY, "alphabet": ANY},
                    "description": "Settings as numbers or as the text clod renders into the settings template; a missing value, or one still "
                                   "in its {{name}} form, takes the default."},
    "RandomSource": {"type": "object", "properties": {
        "int": {"description": "A function int(bound: number): number returning a whole number in [0, bound), each equally likely."}},
        "required": ["int"],
        "description": "A com.clodhub/random-source RandomSource (the fair-shuffle component's, created with source secure); only int is used."},
    "CreateOptions": {"type": "object", "properties": {
        "source": ref("RandomSource"), "groups": {"type": "integer"}, "groupLength": {"type": "integer"}, "alphabet": TEXT},
        "required": ["source"], "additionalProperties": False,
        "description": "The random source, and settings that replace the installed ones."},
    "VoucherCodes": {"type": "object", "properties": {"settings": ref("VoucherCodeSettings")}, "required": ["settings"],
                     "description": "A code generator and reader for one code shape; `settings` is the shape in use."},
}

errors = {
    "InvalidSettings": (-32020, "RangeError: a setting is out of range, the alphabet is not upper-case letters and digits each once, "
                                "or the codes generate() makes would carry fewer than 40 random bits"),
    "MissingSource": (-32021, "TypeError: no random source with an int function was given"),
    "BadSourceValue": (-32022, "RangeError: the random source returned something other than a whole number in [0, bound)"),
    "InvalidLength": (-32023, "RangeError: a short code length is not a whole number from 1 to 64"),
    "InvalidAttempts": (-32024, "RangeError: attempts is not a whole number of at least 1"),
}

methods = [
    method("createVoucherCodes", "A generator and reader of codes in the shape the settings give (the installed settings, replaced by any in "
           "`options`). Characters are drawn from left to right, each with one `source.int(alphabet length)` call, and each is the "
           "alphabet's character at that index, so codes are as unbiased as the source.",
           [param("options", ref("CreateOptions"))], ref("VoucherCodes"), ("InvalidSettings", "MissingSource"), result_name="codes"),
    method("VoucherCodes.generate", "A new code: `groups` groups of `groupLength` characters joined by hyphens (ABCD-EFGH-JKMN with the defaults).",
           [], CODE, ("BadSourceValue",), result_name="code"),
    method("VoucherCodes.generateShort", "A new code of one group of `length` characters with no separator, such as an email verification "
           "code (6 characters, 30 bits). The length is not held to the 40-bit floor of the settings: short codes are for codes that "
           "expire within minutes and allow few wrong tries.",
           [param("length", {"type": "integer", "minimum": 1, "maximum": 64})], {"type": "string"}, ("InvalidLength", "BadSourceValue"),
           result_name="code"),
    method("VoucherCodes.normalise", "The code a person typed or pasted, in its stored form: surrounding space removed, upper case, spaces and "
           "hyphens dropped and the characters grouped again, so ` abcd efgh jkmn ` and `ABCDEFGHJKMN` both give ABCD-EFGH-JKMN. Null when the "
           "text is not text, has the wrong number of characters, or has a character outside the alphabet.",
           [param("text", ANY)], {"oneOf": [CODE, {"type": "null"}]}, result_name="code"),
    method("VoucherCodes.isCode", "Whether normalise reads the text as a code of this shape.", [param("text", ANY)], BOOLEAN, result_name="isCode"),
    method("VoucherCodes.withRetry", "Calls `attempt` with a new code until it returns; when it throws an error that `isCollision` accepts (a "
           "duplicate key in the store) it tries again with another code, at most `attempts` times in all (3 by default), then throws that "
           "error. Any other error is thrown at once.",
           [param("attempt", {"description": "A function (code: string) => Promise<T>, such as one that stores a document with the code."}),
            param("isCollision", {"description": "A function (error: unknown) => boolean: whether the error means the code is taken."}),
            param("attempts", {"type": "integer", "minimum": 1, "default": 3}, required=False)],
           {"description": "What attempt returned."}, ("InvalidAttempts",), result_name="value"),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take the "
           "defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("VoucherCodeSettings"), ("InvalidSettings",),
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("VoucherCodeSettings"),
           ("InvalidSettings",), result_name="settings"),
]

doc = document("com.clodhub/voucher-codes", "Readable bearer codes for gift cards, member vouchers and email verification: groups of characters from "
               "an alphabet without look-alike characters, each drawn from a com.clodhub/random-source, and the reading of what people type back "
               "into the stored form. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "voucher-codes.json")
print("wrote", CLASS / "voucher-codes.json")
