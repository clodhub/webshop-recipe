#!/usr/bin/env python3
"""Writes classes/email-verification-class/email-verification.json and email-code.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "email-verification-class"
EMAIL = {"type": "string", "maxLength": 254, "description": "An email address in lower case without surrounding space."}

schemas = {
    "EmailVerificationSettings": {"type": "object", "properties": {
        "codeLength": {"type": "integer", "minimum": 4, "maximum": 12, "default": 6},
        "expiryMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 15},
        "cookieName": {"type": "string", "pattern": "^[A-Za-z][A-Za-z0-9_]{0,63}$", "default": "shop_email_verified"},
        "tokenMinutes": {"type": "integer", "minimum": 5, "maximum": 1440, "default": 30,
                         "description": "How long a confirmation's token, and the cookie that holds it, names the address."},
        "tokenSecretVariable": {"type": "string", "pattern": "^[A-Z][A-Z0-9_]{0,63}$", "default": "EMAIL_TOKEN_SECRET",
                                "description": "The environment variable that holds the secret tokens are signed with."}},
        "required": ["codeLength", "expiryMinutes", "cookieName", "tokenMinutes", "tokenSecretVariable"], "additionalProperties": False,
        "description": "How long codes are and how long they stay valid, and the token that names a confirmed address."},
    "RawSettings": {"type": "object", "properties": {"codeLength": ANY, "expiryMinutes": ANY, "cookieName": ANY, "tokenMinutes": ANY, "tokenSecretVariable": ANY},
                    "description": "Settings as numbers or as the text clod renders into the settings template; missing and unrendered values "
                                   "take the defaults."},
    "Dependencies": {"type": "object", "properties": {
        "records": {"description": "A records store; codes are kept in its emailCodes collection."},
        "codes": {"description": "The voucher-codes component's VoucherCodes; codes are its generateShort(codeLength)."},
        "env": {"type": "object", "additionalProperties": {"type": "string"},
                "description": "Where the token secret is read, under the name tokenSecretVariable gives; the server's environment by default. "
                               "Without it nothing is sent or confirmed (NOT_CONFIGURED); a secret of fewer than 32 characters "
                               "(MINIMUM_SECRET_LENGTH) is refused when the service is created."},
        "now": {"description": "Returns the current Date."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones."}},
        "required": ["records", "codes"], "additionalProperties": False},
    "ConfirmOptions": {"type": "object", "properties": {
        "secure": {"type": "boolean", "default": False, "description": "Adds Secure to the cookie: true on an https site."}},
        "additionalProperties": False},
    "EmailVerification": {"type": "object", "properties": {"settings": ref("EmailVerificationSettings")}, "required": ["settings"],
                          "description": "Codes sent to email addresses and their confirmation, over one store."},
}

errors = {
    "InvalidSettings": (-32050, "RangeError: a setting is outside its range or grammar, or the token secret has fewer than 32 characters"),
    "InvalidDependencies": (-32051, "TypeError: records or codes is missing"),
    "StoreError": (-32052, "A records store error (unavailable, ...) is passed on unchanged"),
}

STORE = ("StoreError",)
methods = [
    method("normaliseEmail", "The address in the form codes are kept under: surrounding space removed and lower case. Null when it is not "
           "text, is longer than 254 characters, or is not one @ between a name and a domain with a dot.",
           [param("text", ANY)], {"oneOf": [EMAIL, {"type": "null"}]}, result_name="email"),
    method("verificationPath", "The link of the verification email: the path with verify=<code> and email=<address> added to its query.",
           [param("path", {"type": "string", "description": "A page path or address, such as /es/gift-cards; a query it has is kept."}),
            param("email", TEXT), param("code", TEXT)], TEXT, result_name="path"),
    method("settingsFrom", "Converts and checks settings; unset and unrendered values take the defaults (DEFAULT_SETTINGS).",
           [param("raw", ref("RawSettings"))], ref("EmailVerificationSettings"), ("InvalidSettings",), result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("EmailVerificationSettings"),
           ("InvalidSettings",), result_name="settings"),
    method("createEmailVerification", "Email verification over the store's emailCodes collection (EMAIL_CODES_COLLECTION).",
           [param("deps", ref("Dependencies"))], ref("EmailVerification"), ("InvalidDependencies", "InvalidSettings"), result_name="verification"),
    method("EmailVerification.ensureIndexes", "Creates the collection's indexes: email unique, and expiresAt with expireAfterSeconds 0 so the "
           "store removes codes once they expire. start also creates them before its first write.", [], {"type": "null"}, STORE),
    method("EmailVerification.start", "Gives the address a new code, valid for expiryMinutes, in place of any earlier one, for the application "
           "to send in an email with verificationPath. INVALID_EMAIL when normaliseEmail refuses the address; NOT_CONFIGURED, with nothing "
           "stored, when the token secret is not set.",
           [param("email", ANY)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "email": EMAIL, "code": TEXT, "expiresAt": DATE},
                       "required": ["ok", "email", "code", "expiresAt"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": ["INVALID_EMAIL", "NOT_CONFIGURED"]}}, "required": ["ok", "code"]}]},
           STORE),
    method("EmailVerification.confirm", "Accepts the address's current code (case and surrounding space ignored) once and before it expires, "
           "and returns a token that names the address for tokenMinutes (HMAC-SHA-256 of the address and its end, signed with the token "
           "secret), when it ends, and the Set-Cookie header value that holds it in a browser for as long (HttpOnly, SameSite Lax, Path /). "
           "An app sends the token with its purchase. A wrong, used, replaced or expired code, or an address without one, is INVALID_CODE; "
           "of two confirmations at once only one succeeds. After MAXIMUM_FAILURES (5) wrong codes the address's code is refused too, until "
           "start gives it a new one. NOT_CONFIGURED, with the code left as it was, when the token secret is not set.",
           [param("email", ANY), param("code", ANY), param("options", ref("ConfirmOptions"), required=False)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "email": EMAIL, "token": TEXT, "expiresAt": DATE, "setCookie": TEXT},
                       "required": ["ok", "email", "token", "expiresAt", "setCookie"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": ["INVALID_CODE", "NOT_CONFIGURED"]}}, "required": ["ok", "code"]}]},
           STORE),
    method("EmailVerification.verify", "Resolves to the address a token names; null when it is forged, altered, expired, signed with another "
           "secret, or not a token, and when the token secret is not set.",
           [param("token", ANY)], {"oneOf": [EMAIL, {"type": "null"}]}, result_name="email"),
    method("EmailVerification.verifiedEmail", "Resolves to the address the token in the cookieName cookie of a Cookie request header names, as "
           "verify reads it; null without one.", [param("cookieHeader", {"type": ["string", "null"]})],
           {"oneOf": [EMAIL, {"type": "null"}]}, result_name="email"),
    method("EmailVerification.configured", "Whether the token secret is set, so the application can say verification is closed.", [],
           {"type": "boolean"}, result_name="configured"),
]

doc = document("com.clodhub/email-verification", "Confirming that a shopper can read mail sent to an address: a short code kept in a records store "
               "until it expires, sent by the application, then a signed token that names the confirmed address for a while, held in a "
               "browser's cookie or sent by an app. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "email-verification.json")

stored = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/email-code", "x-version": "1.0.0",
    "description": "A document of the emailCodes collection as a records export writes it: the code an address was last sent.",
    "type": "object",
    "properties": {
        "_id": {"type": "string", "minLength": 1},
        "email": {"type": "string", "minLength": 3, "maxLength": 254},
        "code": {"type": "string", "minLength": 1, "maxLength": 64},
        "createdAt": {"$ref": "#/$defs/date"},
        "expiresAt": {"$ref": "#/$defs/date"},
        "failures": {"type": "integer", "minimum": 0, "description": "Wrong codes given for the address since this code was sent."},
    },
    "required": ["_id", "email", "code", "createdAt", "expiresAt", "failures"],
    "additionalProperties": False,
    "$defs": {"date": {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
                       "additionalProperties": False, "description": "A date as a records export writes it."}},
    "x-clodhub-modules": {},
}
(CLASS / "email-code.schema.json").write_text(json.dumps(stored, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "email-verification.json", CLASS / "email-code.schema.json")
