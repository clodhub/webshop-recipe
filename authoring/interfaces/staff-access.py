#!/usr/bin/env python3
"""Writes classes/staff-access-class/staff-access.json and staff-attempt.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "staff-access-class"
COOKIE_NAME = {"type": "string", "pattern": "^[A-Za-z][A-Za-z0-9_]{0,63}$"}
VARIABLE = {"type": "string", "pattern": "^[A-Z][A-Z0-9_]{0,63}$"}
HEADER = {"type": ["string", "null"], "description": "The request's Cookie header, or null when it has none."}
REQUEST = {"type": "object", "description": "A request: a Fetch Request, or any object whose headers.get(name) gives a header or null."}

schemas = {
    "Role": {"enum": ["admin", "staff"],
             "description": "admin manages the shop (promotions, member pricing, gift cards, schedule); staff look up and redeem codes. "
                            "An admin passes every staff check."},
    "StaffAccessSettings": {"type": "object", "properties": {
        "adminPinVariable": {**VARIABLE, "default": "ADMIN_PIN", "description": "The environment variable that holds the admin PIN."},
        "staffPinVariable": {**VARIABLE, "default": "STAFF_PIN", "description": "The environment variable that holds the staff PIN."},
        "sessionSecretVariable": {**VARIABLE, "default": "STAFF_SESSION_SECRET",
                                  "description": "The environment variable that holds the server's secret sessions are signed with."},
        "adminCookie": {**COOKIE_NAME, "default": "shop_admin"}, "staffCookie": {**COOKIE_NAME, "default": "shop_staff"},
        "sessionDays": {"type": "integer", "minimum": 1, "maximum": 365, "default": 7, "description": "How long a sign-in lasts."},
        "maximumAttempts": {"type": "integer", "minimum": 1, "maximum": 100, "default": 5,
                            "description": "Wrong PINs a role takes from one client address in a window before it refuses that client."},
        "attemptWindowMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 15,
                                 "description": "The window, from a client's first wrong PIN for a role."}},
        "required": ["adminPinVariable", "staffPinVariable", "sessionSecretVariable", "adminCookie", "staffCookie", "sessionDays", "maximumAttempts",
                     "attemptWindowMinutes"],
        "additionalProperties": False, "description": "The two cookie names differ, and so do the three variable names."},
    "RawSettings": {"type": "object", "additionalProperties": True,
                    "description": "Settings as values or as the text clod renders into the settings template; a missing value, or one "
                                   "still in its {{name}} form, takes the default."},
    "CreateOptions": {"type": "object", "properties": {
        "records": {"description": "A records store (com.clodhub/records): the wrong PINs are counted in its staffAttempts collection "
                                   "(ATTEMPTS_COLLECTION), so every server instance sees them."},
        "env": {"type": "object", "additionalProperties": {"type": "string"},
                "description": "Where the PINs and the session secret are read, under the names the settings give; the server's environment "
                               "by default. A role whose PIN variable is unset or blank, and both roles while the secret's is, cannot be "
                               "signed in to. A PIN of fewer than 6 characters (MINIMUM_PIN_LENGTH) or a secret of fewer than 32 "
                               "(MINIMUM_SECRET_LENGTH) is refused when the access is created."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones."},
        "secure": {"type": "boolean", "default": True, "description": "Mark cookies Secure (false only for http://localhost)."},
        "now": {"description": "A function returning the current Date, for sessions and attempt windows."}},
        "required": ["records"], "additionalProperties": False},
    "LoginResult": {"oneOf": [
        {"type": "object", "properties": {
            "ok": {"const": True},
            "token": {"type": "string", "pattern": "^[0-9]{1,12}\\.[A-Za-z0-9_-]{43}$",
                      "description": "The session: the cookie's value, and the bearer token an app sends as Authorization: Bearer <token>."},
            "expiresAt": {**DATE, "description": "When the session ends."},
            "setCookie": {"type": "string", "description": "The Set-Cookie header value."}},
         "required": ["ok", "token", "expiresAt", "setCookie"], "additionalProperties": False},
        {"type": "object", "properties": {"ok": {"const": False}, "status": {"enum": [401, 503]}, "code": {"enum": ["INVALID_PIN", "NOT_CONFIGURED"]}},
         "required": ["ok", "status", "code"], "additionalProperties": False},
        {"type": "object", "properties": {"ok": {"const": False}, "status": {"const": 429}, "code": {"const": "TOO_MANY_ATTEMPTS"},
                                          "retryAfter": {"type": "integer", "minimum": 1, "description": "Seconds until the client may try again."}},
         "required": ["ok", "status", "code", "retryAfter"], "additionalProperties": False}]},
    "LoginOptions": {"type": "object", "properties": {
        "client": {"type": "string", "description": "The client's address, as the host's proxy gives it; requests without one share one count."}},
        "additionalProperties": False},
    "CookieOptions": {"type": "object", "properties": {
        "maxAge": {"type": "integer", "description": "Seconds; 0 removes the cookie."}, "secure": BOOLEAN, "httpOnly": BOOLEAN,
        "sameSite": {"enum": ["Lax", "Strict", "None"]}, "path": {"type": "string", "default": "/"}, "domain": TEXT},
        "additionalProperties": False},
    "StaffAccess": {"type": "object", "properties": {"settings": ref("StaffAccessSettings")}, "required": ["settings"],
                    "description": "Signs staff in with a PIN and recognises them by a signed session, as a cookie or a bearer token. Every "
                                   "check fails closed: a role without a PIN, a server without its session secret, a missing, altered, "
                                   "expired or foreign session, and a session signed before its PIN or the secret changed all give no role."},
}

errors = {
    "InvalidSettings": (-32030, "RangeError: a setting is not of its form or outside its range, two cookie or variable names are equal, a PIN "
                                "in the environment has fewer than 6 characters or the session secret fewer than 32"),
    "InvalidRole": (-32031, "RangeError: the role is neither admin nor staff"),
    "InvalidCookie": (-32032, "RangeError: a cookie name, domain, path, maxAge or sameSite that a browser would refuse"),
    "InvalidDependencies": (-32033, "TypeError: records is missing"),
    "StoreError": (-32034, "A records store error (unavailable, ...) is passed on unchanged"),
}

methods = [
    method("createStaffAccess", "Staff access with the installed settings (or `options.settings`), the PINs and the session secret read "
           "from the environment variables the settings name, and the wrong PINs counted in the records store.",
           [param("options", ref("CreateOptions"))], ref("StaffAccess"), ("InvalidSettings", "InvalidDependencies"), result_name="access"),
    method("StaffAccess.ensureIndexes", "Creates the staffAttempts collection's index: expiresAt with expireAfterSeconds 0, so the store "
           "removes a window once it ends. login also creates it before its first write.", [], {"type": "null"}, ("StoreError",)),
    method("StaffAccess.login", "Checks a PIN for a role. The right PIN gives the session: its token (the cookie's value and the bearer "
           "token), when it ends (sessionDays ahead) and the Set-Cookie header of a signed, HttpOnly, SameSite=Lax cookie that lasts as "
           "long; the token is HMAC-SHA-256 signed with a key made from the server's secret and the role's PIN. A wrong PIN and a missing or "
           "non-text one give the same 401 INVALID_PIN, and the comparison takes the same time wherever the PINs differ. After "
           "maximumAttempts wrong PINs for the role from one client within attemptWindowMinutes of the first, every attempt from that client "
           "for that role, right or wrong, gives 429 TOO_MANY_ATTEMPTS with the seconds left of the window; a right PIN before then clears "
           "the count. A role with no PIN, or a server without its session secret, gives 503 NOT_CONFIGURED for every attempt.",
           [param("role", ref("Role")), param("pin", ANY), param("options", ref("LoginOptions"), required=False)], ref("LoginResult"),
           ("InvalidRole", "StoreError")),
    method("StaffAccess.role", "The role a request's cookies prove: admin when the admin cookie is valid, else staff when the staff cookie "
           "is, else null.", [param("cookieHeader", HEADER)], {"oneOf": [ref("Role"), {"type": "null"}]}, result_name="role"),
    method("StaffAccess.allows", "Whether the request may do what the role needs: an admin passes every check, staff pass staff checks only.",
           [param("cookieHeader", HEADER), param("needed", ref("Role"))], BOOLEAN, ("InvalidRole",), result_name="allowed"),
    method("StaffAccess.requestRole", "The role a request proves: by its bearer token when it has an Authorization: Bearer header (and "
           "then by nothing else), else by its cookies as role does.", [param("request", REQUEST)], {"oneOf": [ref("Role"), {"type": "null"}]},
           result_name="role"),
    method("StaffAccess.requestAllows", "Whether the request may do what the role needs, its role read as requestRole reads it.",
           [param("request", REQUEST), param("needed", ref("Role"))], BOOLEAN, ("InvalidRole",), result_name="allowed"),
    method("StaffAccess.logout", "The Set-Cookie header value that removes the role's cookie.", [param("role", ref("Role"))], TEXT,
           ("InvalidRole",), result_name="setCookie"),
    method("StaffAccess.configured", "Whether the role has a PIN and the server its session secret in the environment, so its sign-in page "
           "can say it is closed.",
           [param("role", ref("Role"))], BOOLEAN, ("InvalidRole",), result_name="configured"),
    method("parseCookies", "The cookies of a Cookie header by name, values percent-decoded; the first of two with one name wins.",
           [param("header", HEADER)], {"type": "object", "additionalProperties": {"type": "string"}}, result_name="cookies"),
    method("serialiseCookie", "A Set-Cookie header value; the value is percent-encoded and Path is / unless given.",
           [param("name", {"type": "string"}), param("value", TEXT), param("options", ref("CookieOptions"), required=False)], TEXT,
           ("InvalidCookie",), result_name="setCookie"),
    method("settingsFrom", "Converts and checks settings given as values or as rendered template text; unset and unrendered values take "
           "the defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("StaffAccessSettings"), ("InvalidSettings",),
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("StaffAccessSettings"),
           ("InvalidSettings",), result_name="settings"),
]

doc = document("com.clodhub/staff-access", "PIN sign-in for the shop's two staff roles, admin and staff, and the signed sessions that prove "
               "them on later requests, as cookies for a browser and bearer tokens for an app. PINs and the session secret come from the "
               "server's environment and never reach a client; sessions are HMAC-SHA-256 signed with a key made from the secret and the "
               "role's PIN, and compared in constant time. Wrong PINs are counted per role and client in a records store. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "staff-access.json")

stored = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/staff-attempt", "x-version": "1.0.0",
    "description": "A document of the staffAttempts collection as a records export writes it: the wrong PINs one client gave for one role in "
                   "the window that started with the first.",
    "type": "object",
    "properties": {
        "_id": {"type": "string", "pattern": "^[0-9a-f]{64}$", "description": "SHA-256 of the role and the client's address: no address is kept."},
        "role": {"enum": ["admin", "staff"]},
        "failures": {"type": "integer", "minimum": 1},
        "startedAt": {"$ref": "#/$defs/date"},
        "expiresAt": {"$ref": "#/$defs/date"},
    },
    "required": ["_id", "role", "failures", "startedAt", "expiresAt"],
    "additionalProperties": False,
    "$defs": {"date": {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
                       "additionalProperties": False, "description": "A date as a records export writes it."}},
    "x-clodhub-modules": {},
}
(CLASS / "staff-attempt.schema.json").write_text(json.dumps(stored, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "staff-access.json", CLASS / "staff-attempt.schema.json")
