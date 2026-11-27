#!/usr/bin/env python3
"""Writes classes/member-pricing-class/member-pricing.json and the schemas of its three documents: member-plan, member-voucher
and member-session."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, INTEGER, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "member-pricing-class"
WEB = ("web", "server")
LANGUAGE = "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$"
SLUG = "^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$"
TEXTS = {"type": "object", "propertyNames": {"pattern": LANGUAGE}, "additionalProperties": {"type": "string", "minLength": 1},
         "description": "Text by language code, such as {\"en\": ..., \"es\": ...}; any number of languages."}
SLUGS = {"type": "array", "items": {"type": "string", "minLength": 1}, "uniqueItems": True}
ID = {"type": "string", "minLength": 1, "description": "A records document id."}
CODE = {"type": "string", "description": "A voucher code in the stored form voucher codes' normalise gives, such as ABCD-EFGH-JKMN."}
NULLABLE_TEXT = {"type": ["string", "null"]}
PLAN_CODES = ["INVALID_INPUT", "INVALID_TITLE", "INVALID_CONDITIONS", "INVALID_VALIDITY", "INVALID_MODE", "INVALID_DISCOUNT", "INVALID_SCOPE",
              "MISSING_ITEMS", "INVALID_ITEM_TYPE", "INVALID_MINUTES", "INVALID_PRICE"]
PERCENT = {"type": "integer", "minimum": 1, "maximum": 99}


def outcome(ok_properties, codes):
    return {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, **ok_properties}, "required": ["ok", *ok_properties]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": codes}}, "required": ["ok", "code"]}]}


plan_failure = {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": PLAN_CODES},
                                                 "error": {"type": "string", "description": "What is wrong, in English, naming the item."}},
                "required": ["ok", "code", "error"]}
not_found = {"type": "object", "properties": {"ok": {"const": False}, "code": {"const": "NOT_FOUND"}}, "required": ["ok", "code"]}
plan_result = {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "plan": ref("Plan")}, "required": ["ok", "plan"]}, plan_failure]}

item_price = {"type": "object", "properties": {
    "type": {"enum": ["discount", "fixed"]},
    "minutes": {"type": "integer", "minimum": 0, "description": "The one length a fixed price sells; 0 for a discount."},
    "price": {**MONEY, "minimum": 0, "description": "The fixed price; 0 for a discount."},
    "discountPercent": {**PERCENT, "description": "A discount entry's percentage off the catalogue price."}},
    "required": ["minutes", "price"]}
rule = {"type": "object", "properties": {
    "mode": {"enum": ["discount", "custom", "mixed"],
             "description": "discount: discountPercent off the covered items; custom: fixed prices for the items in itemPricing and nothing "
                            "else; mixed: per item in itemPricing, a fixed price or a discount, other items at the catalogue price."},
    "discountPercent": {"type": "integer", "minimum": 0, "maximum": 99, "description": "The discount plan's percentage; 0 for custom and mixed."},
    "itemSlugs": SLUGS, "categorySlugs": SLUGS, "allItems": BOOLEAN,
    "itemPricing": {"type": "object", "propertyNames": {"pattern": SLUG}, "additionalProperties": item_price,
                    "description": "Custom and mixed plans: item slug to its member price. Absent for discount plans."}},
    "required": ["mode", "discountPercent", "itemSlugs", "categorySlugs", "allItems"]}
validity = {"type": "object", "properties": {"amount": {"type": "integer", "minimum": 1, "maximum": 1000},
                                             "unit": {"enum": ["weeks", "months", "year"]}},
            "required": ["amount", "unit"], "additionalProperties": False}
plan_fields = {"title": TEXTS, "conditions": TEXTS, "rule": ref("PricingRule"), "validity": ref("Validity")}
plan = {"_id": ID, **plan_fields, "active": BOOLEAN, "createdAt": DATE, "updatedAt": DATE}
voucher = {"_id": ID, "code": CODE, "planId": ID, "name": TEXT, "email": TEXT,
           "rule": {**ref("PricingRule"), "description": "The plan's rule when the voucher was approved; later plan edits leave it."},
           "status": {"enum": ["active", "expired", "revoked"]}, "language": TEXT, "issuedAt": DATE, "expiresAt": DATE}
session_view = {"sessionId": TEXT, "state": ref("SessionState"), "name": NULLABLE_TEXT, "email": NULLABLE_TEXT, "language": NULLABLE_TEXT,
                "expiresAt": DATE, "plan": {"oneOf": [ref("PlanSummary"), {"type": "null"}]}}

schemas = {
    "LocalText": TEXTS,
    "ItemPrice": {**item_price, "description": "One item's member price: a fixed price for one length, or a percentage off."},
    "PricingRule": {**rule, "description": "What a member pays: the rule of a plan, copied into each voucher."},
    "Validity": {**validity, "description": "How long a voucher lasts from approval: weeks, calendar months or years."},
    "PriceOption": {"type": "object", "properties": {"minutes": {"type": ["integer", "null"]}, "price": MONEY}, "required": ["minutes", "price"],
                    "description": "A catalogue price option (shop-catalogue's PriceOption)."},
    "PlanForm": {"type": "object", "properties": {
        "title": TEXTS, "conditions": TEXTS, "mode": {"enum": ["discount", "custom", "mixed"], "default": "discount"},
        "discountPercent": PERCENT, "itemSlugs": SLUGS, "categorySlugs": SLUGS, "allItems": BOOLEAN,
        "itemPricing": {"type": "object", "additionalProperties": {"type": "object", "properties": {
            "type": {"enum": ["discount", "fixed"]}, "minutes": INTEGER, "price": MONEY, "discountPercent": PERCENT}},
            "description": "Custom and mixed plans: item slug to a fixed price (minutes and price, multiples of minutesStep and "
                           "fixedPriceStep within the settings' bounds) or, in mixed plans, a discount."},
        "validity": ref("Validity")},
        "description": "A plan as the owner's form sends it. Unknown fields are ignored."},
    "PlanInput": {"type": "object", "properties": plan_fields, "required": list(plan_fields), "additionalProperties": False,
                  "description": "A checked plan, ready to store. Custom and mixed plans cover exactly the items they price."},
    "PlanInputCode": {"enum": PLAN_CODES},
    "Plan": {"type": "object", "properties": plan, "required": list(plan), "additionalProperties": False,
             "description": "A member plan as stored (com.clodhub/member-plan)."},
    "PlanListing": {"allOf": [ref("Plan"), {"type": "object", "properties": {"memberCount": {
        "type": "integer", "minimum": 0, "description": "Its vouchers that are not revoked."}}, "required": ["memberCount"]}]},
    "PlanSummary": {"type": "object", "properties": {key: plan[key] for key in ("_id", *plan_fields)}, "required": ["_id", *plan_fields]},
    "Voucher": {"type": "object", "properties": voucher, "required": list(voucher), "additionalProperties": False,
                "description": "A member voucher as stored (com.clodhub/member-voucher)."},
    "SessionState": {"enum": ["pending_email", "pending_approval", "approved"]},
    "SessionView": {"type": "object", "properties": session_view, "required": list(session_view),
                    "description": "What the sign-up page and the staff page show; plan is null when the plan was removed."},
    "Validation": {"oneOf": [
        {"type": "object", "properties": {"valid": {"const": True}, "code": CODE, "rule": ref("PricingRule"), "name": TEXT, "email": TEXT,
                                          "expiresAt": DATE}, "required": ["valid", "code", "rule", "name", "email", "expiresAt"]},
        {"type": "object", "properties": {"valid": {"const": False}, "reason": {"enum": ["missing_code", "not_found", "revoked", "expired"]}},
         "required": ["valid", "reason"]}]},
    "MemberPricingSettings": {"type": "object", "properties": {
        "minimumFixedPrice": {"type": "integer", "minimum": 1, "maximum": 100000000, "default": 500},
        "maximumFixedPrice": {"type": "integer", "minimum": 1, "maximum": 100000000, "default": 50000},
        "fixedPriceStep": {"type": "integer", "minimum": 1, "maximum": 100000000, "default": 500},
        "minimumMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 5},
        "maximumMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 180},
        "minutesStep": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 5},
        "sessionMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 15,
                           "description": "How long a sign-up session lasts from opening, whatever its state."}},
        "required": ["minimumFixedPrice", "maximumFixedPrice", "fixedPriceStep", "minimumMinutes", "maximumMinutes", "minutesStep", "sessionMinutes"],
        "additionalProperties": False, "description": "Prices are in minor units; each maximum is at least its minimum."},
    "RawSettings": {"type": "object", "additionalProperties": {"type": ["integer", "string"]},
                    "description": "Settings as numbers or as the rendered template's text; unset and unrendered ({{name}}) values take the defaults."},
    "VoucherCodes": {"type": "object", "properties": {"normalise": {"description": "(text: unknown) => string | null"},
                                                      "withRetry": {"description": "(attempt, isCollision, attempts?) => Promise"}},
                     "required": ["normalise", "withRetry"], "description": "What createVoucherCodes (com.clodhub/voucher-codes) returns; normalise and withRetry are used."},
    "CreateOptions": {"type": "object", "properties": {
        "records": {"description": "The records store (com.clodhub/records); the documents live in its collections memberPlans, memberVouchers and "
                                   "memberSessions (PLANS_COLLECTION, VOUCHERS_COLLECTION, SESSIONS_COLLECTION)."},
        "codes": ref("VoucherCodes"),
        "now": {"description": "Returns the current Date, for timestamps, session lifetimes and expiry; the system clock by default."},
        "settings": {**ref("RawSettings"), "description": "Settings that replace the installed ones."}},
        "required": ["records", "codes"], "additionalProperties": False},
    "MemberPricing": {"type": "object", "properties": {"settings": ref("MemberPricingSettings")}, "required": ["settings"],
                      "description": "The shop's member plans, sign-up sessions and vouchers in a records store."},
}

errors = {
    "InvalidSettings": (-32040, "RangeError: a setting outside its range, or a maximum below its minimum"),
    "InvalidArgument": (-32041, "RangeError: a price, percentage, validity or date outside its range"),
    "MissingCodes": (-32042, "TypeError: createMemberPricing was given no voucher codes object (normalise and withRetry)"),
    "StoreFailure": (-32043, "An error of the records store or of codes.withRetry, passed on; approve first returns the session to pending_approval"),
}

RULE = param("rule", {"oneOf": [ref("PricingRule"), {"type": "null"}]}, description="The member's rule; null for everyone else.")
SLUG_PARAM = param("slug", TEXT)
CATEGORY = param("categorySlug", TEXT)
PLAN_ID = param("planId", ANY, description="A plan's _id; anything else is NOT_FOUND.")
SESSION_ID = param("sessionId", ANY, description="The id openSession gave.")
TYPED_CODE = param("code", ANY, description="A code as typed or pasted; voucher codes' normalise reads it.")
methods = [
    method("isEligible", "Whether a member with this rule has the item at a member price; true for everyone when there is no rule. Custom "
           "and mixed plans cover exactly the items in itemPricing; discount plans all items, the items named or the items of the categories "
           "named.", [RULE, SLUG_PARAM, CATEGORY], BOOLEAN, tags=WEB, result_name="eligible"),
    method("isFixedPrice", "Whether the item has a fixed member price: every item of a custom plan, the items of a mixed plan priced with "
           "type fixed.", [RULE, SLUG_PARAM], BOOLEAN, tags=WEB, result_name="fixed"),
    method("discountPercentFor", "The member's percentage off the item: a discount plan's for covered items, a mixed plan's discount entry "
           "for the item; null otherwise.", [RULE, SLUG_PARAM, CATEGORY], {"oneOf": [INTEGER, {"type": "null"}]}, tags=WEB, result_name="percent"),
    method("applyDiscount", "The price less the percentage, rounded half up to the minor unit.",
           [param("price", {**MONEY, "minimum": 0}), param("percent", {"type": "number", "minimum": 0, "maximum": 100})], MONEY,
           ("InvalidArgument",), tags=WEB, result_name="price"),
    method("resolveItemPrice", "The price charged for one item at the requested length, the same on the reserve page and the server: a "
           "fixed price sells only its own length (and a custom plan nothing it does not price); otherwise the catalogue option of that "
           "length, less the member's discount where one applies. Null when the item is not sold at that length.",
           [RULE, SLUG_PARAM, CATEGORY, param("options", {"type": "array", "items": ref("PriceOption")}), param("requestedMinutes", INTEGER)],
           {"oneOf": [{"type": "object", "properties": {"price": MONEY, "minutes": INTEGER}, "required": ["price", "minutes"]}, {"type": "null"}]},
           tags=WEB, result_name="resolved"),
    method("validatePlanInput", "Checks a plan from the owner's form and gives the plan to store, or the first problem as a code with an "
           "English description. Custom and mixed plans get itemSlugs from itemPricing, no categories, allItems false and discountPercent 0; "
           "custom entries are fixed prices; mixed discount entries carry minutes and price 0.",
           [param("input", ref("PlanForm")), param("settings", ref("MemberPricingSettings"), required=False, description="The installed settings by default.")],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "plan": ref("PlanInput")}, "required": ["ok", "plan"]}, plan_failure]},
           tags=WEB, result_name="checked"),
    method("expiryFrom", "When a voucher issued at from stops: amount weeks, calendar months or years later, in UTC; a day the target month "
           "lacks becomes its last day.", [param("validity", ref("Validity")), param("from", DATE)], DATE, ("InvalidArgument",), tags=WEB,
           result_name="expiresAt"),
    method("normaliseEmail", "An address trimmed and in lower case; null when it is not an address.", [param("text", ANY)], NULLABLE_TEXT,
           tags=WEB, result_name="email"),
    method("isLanguage", "Whether the value is a language code such as en, es or pt-BR.", [param("value", ANY)], BOOLEAN, tags=WEB),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take "
           "the defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("MemberPricingSettings"), ("InvalidSettings",), tags=WEB,
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("MemberPricingSettings"),
           ("InvalidSettings",), tags=WEB, result_name="settings"),
    method("createMemberPricing", "The shop's member plans, sign-up sessions and vouchers in the records store, with the installed settings "
           "or options.settings over them.", [param("options", ref("CreateOptions"))], ref("MemberPricing"), ("InvalidSettings", "MissingCodes"),
           result_name="memberPricing"),
    method("MemberPricing.ensureIndexes", "Creates the indexes: voucher codes and session ids unique, sessions removed sessionMinutes after "
           "opening.", [], {"type": "null"}, ("StoreFailure",)),
    method("MemberPricing.listPlans", "Every plan, newest first, with its memberCount.", [], {"type": "array", "items": ref("PlanListing")},
           result_name="plans"),
    method("MemberPricing.plan", "One plan, or null.", [PLAN_ID], {"oneOf": [ref("Plan"), {"type": "null"}]}),
    method("MemberPricing.createPlan", "Checks the form (validatePlanInput) and stores a new plan, switched off.", [param("input", ref("PlanForm"))],
           plan_result, result_name="created"),
    method("MemberPricing.updatePlan", "The fields given replace the plan's and the whole plan is checked again. Vouchers already issued keep "
           "their rule.", [PLAN_ID, param("input", ref("PlanForm"))], {"oneOf": [*plan_result["oneOf"], not_found]}, result_name="updated"),
    method("MemberPricing.removePlan", "Deletes a plan; its vouchers keep working until they expire or are revoked.", [PLAN_ID],
           outcome({}, ["NOT_FOUND"]), result_name="removed"),
    method("MemberPricing.setPlanActive", "Switches a plan on or off; only an active plan opens sign-up sessions. An active that is not a "
           "boolean is MISSING_FIELDS.", [PLAN_ID, param("active", BOOLEAN)], outcome({"plan": ref("Plan")}, ["NOT_FOUND", "MISSING_FIELDS"]),
           result_name="switched"),
    method("MemberPricing.openSession", "Opens a sign-up session for an active plan; the application shares its link (or a QR code of it). "
           "It lasts sessionMinutes.", [PLAN_ID], outcome({"sessionId": {"type": "string", "format": "uuid"}, "expiresAt": DATE},
                                                         ["NOT_FOUND", "INACTIVE"]), result_name="opened"),
    method("MemberPricing.submitSession", "The person's name (1 to 100 characters) and email on the sign-up page; the session then waits for "
           "staff. A missing or unknown language becomes en. Name and email are checked before the session.",
           [SESSION_ID, param("details", {"type": "object", "properties": {"name": TEXT, "email": TEXT, "language": TEXT}})],
           outcome({}, ["NOT_FOUND", "WRONG_STATE", "INVALID_NAME", "INVALID_EMAIL"]), result_name="submitted"),
    method("MemberPricing.session", "What the sign-up page and the staff page show while they wait; null when there is no such session or it "
           "has expired.", [SESSION_ID], {"oneOf": [ref("SessionView"), {"type": "null"}]}, result_name="view"),
    method("MemberPricing.approve", "Issues the member's voucher from a session waiting for staff: a new code (drawn again when taken), the "
           "plan's rule, expiry from the plan's validity. Once only. The application then sends the member the code.",
           [SESSION_ID], outcome({"voucher": ref("Voucher"), "plan": ref("Plan")}, ["NOT_FOUND", "WRONG_STATE", "PLAN_NOT_FOUND"]),
           ("StoreFailure",), result_name="approved"),
    method("MemberPricing.validate", "What the reserve page asks before showing member prices. An active voucher past its expiry is marked "
           "expired.", [TYPED_CODE], ref("Validation"), result_name="validation"),
    method("MemberPricing.lookup", "A voucher for staff, with an active one past its expiry marked expired; null when there is none.",
           [TYPED_CODE], {"oneOf": [ref("Voucher"), {"type": "null"}]}, result_name="voucher"),
    method("MemberPricing.revoke", "Revokes a voucher; it no longer validates.", [TYPED_CODE], outcome({"voucher": ref("Voucher")}, ["NOT_FOUND"]),
           result_name="revoked"),
    method("MemberPricing.remove", "Deletes a voucher and returns it for the removal email: notify is true when it was not revoked, and expired "
           "says whether it had expired.", [TYPED_CODE],
           outcome({"voucher": ref("Voucher"), "notify": BOOLEAN, "expired": BOOLEAN}, ["NOT_FOUND"]), result_name="removed"),
    method("MemberPricing.changeEmail", "Changes where the code is sent, before the application sends it again; plan is null when the plan "
           "was removed.", [TYPED_CODE, param("email", ANY)],
           outcome({"voucher": ref("Voucher"), "plan": {"oneOf": [ref("Plan"), {"type": "null"}]}}, ["NOT_FOUND", "INVALID_EMAIL"]),
           result_name="changed"),
    method("MemberPricing.vouchersOf", "A plan's vouchers, newest first, with lapsed ones marked expired.", [PLAN_ID],
           {"type": "array", "items": ref("Voucher")}, result_name="vouchers"),
    method("MemberPricing.vouchersByEmail", "The vouchers issued to an address, newest first (by issuedAt, then _id), with lapsed ones marked "
           "expired; revoked ones are included with their status. The address is read as normaliseEmail reads it, and text that is not an "
           "address gives []. For a customer's wallet: the application confirms the address (com.clodhub/email-verification) first.",
           [param("email", ANY)], {"type": "array", "items": ref("Voucher")}, ("StoreFailure",), result_name="vouchers"),
    method("MemberPricing.resolveItemPrice", "resolveItemPrice itself, for a caller that receives only this object, such as reservations: "
           "it prices each line with activeRule's rule.",
           [RULE, SLUG_PARAM, CATEGORY, param("options", {"type": "array", "items": ref("PriceOption")}), param("requestedMinutes", INTEGER)],
           {"oneOf": [{"type": "object", "properties": {"price": MONEY, "minutes": INTEGER}, "required": ["price", "minutes"]}, {"type": "null"}]},
           result_name="resolved"),
    method("MemberPricing.activeRule", "The rule the server prices a booking with: null unless the voucher is active and unexpired.",
           [TYPED_CODE], {"oneOf": [{"type": "object", "properties": {"rule": ref("PricingRule"), "voucher": ref("Voucher")},
                                     "required": ["rule", "voucher"]}, {"type": "null"}]}, result_name="active"),
]

doc = document("com.clodhub/member-pricing", "Member prices: plans that give their members a percentage off, fixed prices for some items, or both. "
               "Staff open a sign-up session for a plan and share its link; the person gives a name and email; staff approve, and the "
               "member gets a voucher whose code gives the plan's prices. The price rules are pure and the same in the browser and on the "
               "server; the server keeps plans, sessions and vouchers in a records store (com.clodhub/records) and draws codes from voucher codes "
               "(com.clodhub/voucher-codes). Amounts are integers in minor units. Emails are the application's.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "member-pricing.json")


def stored(title, description, properties, defs):
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", "title": title, "x-version": "1.0.0",
            "description": description + " It is written as a records export line's document: each date is {\"$date\": ISO 8601 text}.",
            "type": "object", "properties": properties, "required": list(properties), "additionalProperties": False, "$defs": defs,
            "x-clodhub-modules": {}}


DATE_LINE = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"], "additionalProperties": False}
STORED_RULE = {**rule, "properties": {**rule["properties"], "itemPricing": {**rule["properties"]["itemPricing"], "additionalProperties": {"$ref": "#/$defs/itemPrice"}}},
               "additionalProperties": False}
STORED_ITEM = {**item_price, "additionalProperties": False}
date = {"$ref": "#/$defs/date"}
documents = {
    "member-plan.schema.json": stored("com.clodhub/member-plan", "A member plan as kept in the records collection memberPlans.", {
        "_id": {"type": "string", "minLength": 1}, "title": {**TEXTS, "minProperties": 1}, "conditions": TEXTS, "rule": {"$ref": "#/$defs/rule"},
        "validity": validity, "active": {"type": "boolean"}, "createdAt": date, "updatedAt": date},
        {"date": DATE_LINE, "rule": STORED_RULE, "itemPrice": STORED_ITEM}),
    "member-voucher.schema.json": stored("com.clodhub/member-voucher", "A member voucher as kept in the records collection memberVouchers; its code is "
                                         "unique.", {
        "_id": {"type": "string", "minLength": 1}, "code": {"type": "string", "minLength": 1}, "planId": {"type": "string", "minLength": 1},
        "name": {"type": "string"}, "email": {"type": "string"}, "rule": {"$ref": "#/$defs/rule"},
        "status": {"enum": ["active", "expired", "revoked"]}, "language": {"type": "string", "pattern": LANGUAGE}, "issuedAt": date, "expiresAt": date},
        {"date": DATE_LINE, "rule": STORED_RULE, "itemPrice": STORED_ITEM}),
    "member-session.schema.json": stored("com.clodhub/member-session", "A sign-up session as kept in the records collection memberSessions; the "
                                         "store removes it sessionMinutes after createdAt.", {
        "_id": {"type": "string", "minLength": 1}, "sessionId": {"type": "string", "format": "uuid"}, "planId": {"type": "string", "minLength": 1},
        "state": {"enum": ["pending_email", "pending_approval", "approved"]},
        "name": {"type": ["string", "null"], "maxLength": 100}, "email": {"type": ["string", "null"]},
        "language": {"oneOf": [{"type": "string", "pattern": LANGUAGE}, {"type": "null"}]}, "createdAt": date, "updatedAt": date},
        {"date": DATE_LINE}),
}
for name, value in documents.items():
    (CLASS / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "member-pricing.json", *(CLASS / name for name in documents))
