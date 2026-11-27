#!/usr/bin/env python3
"""Writes classes/gift-cards-class/gift-cards.json, gift-card.schema.json and gift-card-purchase.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, INTEGER, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "gift-cards-class"
NULLABLE_TEXT = {"oneOf": [TEXT, {"type": "null"}]}
CODE = {"type": "string", "description": "The card's code as com.clodhub/voucher-codes generates it, such as ABCD-EFGH-JKMN."}
LANGUAGE = {"type": "string", "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", "description": "A language code such as en or es."}
CURRENCY = {"type": "string", "pattern": "^[A-Z]{3}$", "description": "An ISO 4217 code in upper case, such as EUR."}
REASON = {"enum": ["not_found", "expired", "redeemed"]}
PURCHASE_CODES = ["MISSING_FIELDS", "INVALID_EMAIL", "INVALID_AMOUNT", "MISSING_ITEM", "TOO_LONG"]
EMAIL = {"type": "string", "description": "An email address, trimmed and in lower case."}


def fails(codes, extra=None):
    properties = {"ok": {"const": False}, "code": {"enum": codes}}
    properties.update(extra or {})
    return {"type": "object", "properties": properties, "required": ["ok", "code"]}


CARD_FIELDS = {
    "code": CODE,
    "kind": {"enum": ["amount", "item"], "description": "amount: worth its face value; item: one service (or a pack of sessions of it), "
                                                        "worth that service's full price whatever it costs at booking."},
    "amount": {**MONEY, "minimum": 1, "description": "What the card cost: the face value of an amount card, the price paid for an item card or pack."},
    "currency": CURRENCY,
    "itemName": {"type": "string", "description": "The service's name; empty for an amount card."},
    "itemSlug": {**NULLABLE_TEXT, "description": "The service's catalogue slug when known."},
    "minutes": {"oneOf": [{"type": "integer", "minimum": 1}, {"type": "null"}], "description": "The service's length when chosen."},
    "recipientName": TEXT, "recipientEmail": EMAIL, "senderName": TEXT, "senderEmail": EMAIL,
    "message": {"type": "string", "description": "The sender's message; may be empty."},
    "language": LANGUAGE,
    "status": {"enum": ["issued", "redeemed"], "description": "Stored state; views report an issued card past expiresAt as expired."},
    "checkoutId": {"type": "string", "description": "The payment checkout that bought the card (unique); admin-<code> for a card the shop issued free."},
    "paymentReference": {**NULLABLE_TEXT, "description": "What a refund of the purchase names (com.clodhub/payments CheckoutSummary.paymentReference); null for a free card."},
    "issuedBy": {"enum": ["payment", "admin"]},
    "issuedAt": DATE,
    "redeemedAt": {"oneOf": [DATE, {"type": "null"}], "description": "When the last session was used."},
    "expiresAt": DATE,
    "promotionId": {**NULLABLE_TEXT, "description": "The promotion a pack was bought under; null for a single card."},
    "discountPercent": {"oneOf": [{"type": "integer", "minimum": 0, "maximum": 100}, {"type": "null"}], "description": "A pack's discount; null otherwise."},
    "sessionsTotal": {"type": "integer", "minimum": 1, "description": "1, or a pack's number of sessions."},
    "sessionsUsed": {"type": "integer", "minimum": 0},
    "balance": {"oneOf": [{**MONEY, "minimum": 0}, {"type": "null"}],
                "description": "What is left on an amount card (its amount when issued, 0 once used up); null for an item card or pack, which keep sessions."},
}
PURCHASE_FIELDS = ["kind", "amount", "itemName", "itemSlug", "minutes", "recipientName", "recipientEmail", "senderName", "senderEmail",
                   "message", "language", "promotionId", "discountPercent", "sessionsTotal"]
PURCHASE_DOCUMENT = {
    **{name: CARD_FIELDS[name] for name in PURCHASE_FIELDS},
    "token": {"type": "string", "minLength": 1, "description": "The buyer's secret: with the id it reads the purchase (newToken, crypto.randomUUID by default)."},
    "status": {"enum": ["pending", "paid"], "description": "Stored state; views report a pending checkout past expiresAt as expired."},
    "currency": CURRENCY,
    "payment": {"enum": ["checkout", "sheet"], "description": "checkout: the provider's page; sheet: an app's payment sheet."},
    "checkoutId": {**NULLABLE_TEXT, "description": "The payment's id (a checkout, or a sheet payment), which the issued card keeps as its checkoutId; null "
                                                   "only while the payment is being started."},
    "createdAt": DATE,
    "expiresAt": {"oneOf": [DATE, {"type": "null"}], "description": "When a checkout stops accepting payment: 24 hours after createdAt, as "
                                                                   "com.clodhub/payments gives a checkout without an end; null for a sheet payment, which does not expire."},
    "paidAt": {"oneOf": [DATE, {"type": "null"}], "description": "When the payment issued the card."},
}
SHEET = {"type": "object", "properties": {"id": TEXT, "clientSecret": TEXT, "customer": TEXT, "ephemeralKey": TEXT},
         "required": ["id", "clientSecret", "customer", "ephemeralKey"], "additionalProperties": False,
         "description": "A com.clodhub/payments SheetPayment: what the app's payment sheet needs."}

schemas = {
    "GiftCard": {"type": "object", "properties": {"_id": TEXT, **CARD_FIELDS}, "required": ["_id", *CARD_FIELDS], "additionalProperties": False,
                 "description": "A card as the giftCards collection keeps it (document schema com.clodhub/gift-card)."},
    "GiftCardSettings": {"type": "object", "properties": {
        "minimumAmount": {**MONEY, "minimum": 1, "default": 3000}, "maximumAmount": {**MONEY, "minimum": 1, "default": 50000},
        "validityDays": {"type": "integer", "minimum": 1, "maximum": 3650, "default": 365}},
        "required": ["minimumAmount", "maximumAmount", "validityDays"], "additionalProperties": False,
        "description": "The bounds of a card's amount (not applied to packs) and how long a card is valid."},
    "RawSettings": {"type": "object", "properties": {"minimumAmount": ANY, "maximumAmount": ANY, "validityDays": ANY},
                    "description": "Settings as numbers or as rendered template text; missing and unrendered values take the defaults."},
    "GiftCardPurchase": {"type": "object", "properties": {"_id": TEXT, **PURCHASE_DOCUMENT}, "required": ["_id", *PURCHASE_DOCUMENT],
                         "additionalProperties": False,
                         "description": "A purchase as the giftCardPurchases collection keeps it, from its checkout until its card is issued (document schema "
                                        "com.clodhub/gift-card-purchase)."},
    "PurchaseView": {"allOf": [ref("GiftCardPurchase"), {"type": "object", "properties": {"status": {"enum": ["pending", "paid", "expired"]}}}],
                     "description": "A purchase as it stands now: expired once a pending checkout is past its expiresAt (a payment that still "
                                    "arrives issues the card and makes it paid)."},
    "PurchaseRecord": {"type": "object", "properties": {"purchase": ref("PurchaseView"), "cards": {"type": "array", "items": ref("GiftCard"),
                                                                                                    "description": "The cards its payment issued; none before."}},
                       "required": ["purchase", "cards"], "additionalProperties": False},
    "PaymentChoice": {"oneOf": [
        {"type": "object", "properties": {"kind": {"const": "checkout"}, **{name: value for name, value in [
            ("successUrl", {"type": "string", "description": "May contain {CHECKOUT_ID} (com.clodhub/payments)."}), ("cancelUrl", TEXT)]}},
         "required": ["kind", "successUrl", "cancelUrl"], "description": "The provider's checkout page."},
        {"type": "object", "properties": {"kind": {"const": "sheet"}, "ephemeralKeyVersion": {"type": "string", "minLength": 1,
                                                                                               "description": "The app SDK's Stripe API version."}},
         "required": ["kind", "ephemeralKeyVersion"], "description": "An app's payment sheet (com.clodhub/payments createSheetPayment)."}],
        "description": "How the buyer pays."},
    "SheetPayment": SHEET,
    "CheckoutResult": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "checkout"}, "id": TEXT, "token": TEXT,
                                          "checkout": {"type": "object", "properties": {"id": TEXT, "url": TEXT}, "required": ["id", "url"]}},
         "required": ["ok", "kind", "id", "token", "checkout"], "description": "Send the buyer to checkout.url; id and token read the purchase."},
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "sheet"}, "id": TEXT, "token": TEXT, "sheet": ref("SheetPayment")},
         "required": ["ok", "kind", "id", "token", "sheet"], "description": "Present the app's payment sheet; id and token read the purchase."},
        fails(PURCHASE_CODES),
        fails(["CHECKOUT_FAILED"], {"reason": TEXT, "message": TEXT})]},
    "PurchaseInput": {"type": "object", "properties": {
        "kind": {"enum": ["amount", "item"]}, "amount": {**MONEY, "description": "The face value, or the service's price from the catalogue (never from the browser)."},
        "itemName": TEXT, "itemSlug": TEXT, "minutes": INTEGER, "recipientName": TEXT, "recipientEmail": TEXT, "senderName": TEXT,
        "senderEmail": TEXT, "message": TEXT, "language": TEXT},
        "description": "What a buyer submits. Text is trimmed; limits: names 100 characters, email addresses 254, message 500, item name 200."},
    "Purchase": {"type": "object", "properties": {name: CARD_FIELDS[name] for name in PURCHASE_FIELDS}, "required": PURCHASE_FIELDS,
                 "additionalProperties": False, "description": "A checked purchase: the card it pays for, before it has a code."},
    "PackOffer": {"type": "object", "properties": {
        "promotionId": {"type": "string", "minLength": 1, "maxLength": 100}, "packSize": {"type": "integer", "minimum": 1, "maximum": 1000},
        "discountPercent": {"type": "integer", "minimum": 0, "maximum": 100}, "price": {**MONEY, "minimum": 1, "description": "The whole pack's price."}},
        "required": ["promotionId", "packSize", "discountPercent", "price"], "additionalProperties": False,
        "description": "A promotion's pack of sessions of one service, priced by the application (com.clodhub/promotions packPrice)."},
    "BasketLine": {"type": "object", "properties": {"itemSlug": TEXT, "itemName": TEXT, "price": MONEY}, "required": ["itemSlug", "itemName"]},
    "Usability": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "sessionsLeft": {"type": "integer", "minimum": 1}}, "required": ["ok", "sessionsLeft"]},
        {"type": "object", "properties": {"ok": {"const": False}, "reason": REASON}, "required": ["ok", "reason"]}]},
    "PublicGiftCard": {"type": "object", "properties": {
        "code": CODE, "kind": CARD_FIELDS["kind"], "amount": MONEY, "currency": CURRENCY, "itemName": TEXT, "itemSlug": NULLABLE_TEXT,
        "minutes": CARD_FIELDS["minutes"], "pack": BOOLEAN, "sessionsTotal": INTEGER, "sessionsLeft": INTEGER, "balance": CARD_FIELDS["balance"],
        "expiresAt": DATE},
        "required": ["code", "kind", "amount", "currency", "itemName", "itemSlug", "minutes", "pack", "sessionsTotal", "sessionsLeft", "balance", "expiresAt"],
        "additionalProperties": False, "description": "What anyone holding the code may see: no names, addresses or message."},
    "AdminGiftCard": {"type": "object", "properties": {
        "code": CODE, "kind": CARD_FIELDS["kind"], "amount": MONEY, "currency": CURRENCY, "itemName": TEXT, "itemSlug": NULLABLE_TEXT,
        "minutes": CARD_FIELDS["minutes"], "recipientName": TEXT, "senderName": TEXT,
        "status": {"enum": ["issued", "redeemed", "expired"]}, "issuedBy": CARD_FIELDS["issuedBy"], "issuedAt": DATE,
        "redeemedAt": CARD_FIELDS["redeemedAt"], "expiresAt": DATE, "promotionId": NULLABLE_TEXT, "sessionsTotal": INTEGER,
        "sessionsUsed": INTEGER, "sessionsLeft": INTEGER, "balance": CARD_FIELDS["balance"]},
        "required": ["code", "kind", "amount", "currency", "itemName", "itemSlug", "minutes", "recipientName", "senderName", "status", "issuedBy",
                     "issuedAt", "redeemedAt", "expiresAt", "promotionId", "sessionsTotal", "sessionsUsed", "sessionsLeft", "balance"],
        "additionalProperties": False, "description": "What staff see when they look a card up."},
    "CheckoutSummary": {"type": "object", "description": "A com.clodhub/payments CheckoutSummary.", "properties": {
        "id": TEXT, "paid": BOOLEAN, "amountTotal": MONEY, "currency": CURRENCY,
        "metadata": {"type": "object", "additionalProperties": {"type": "string"}}, "paymentReference": NULLABLE_TEXT,
        "customerEmail": NULLABLE_TEXT}, "required": ["id", "paid", "metadata"]},
    "CheckoutOptions": {"type": "object", "properties": {
        "productName": {"type": "string", "minLength": 1, "maxLength": 250, "description": "The line item's name on the payment page; Gift card, "
                                                                                           "Gift card: <item> or <n> x <item> by default."},
        "description": {"type": "string", "maxLength": 500, "description": "The line item's description; Gift for <recipient> from <sender>, or "
                                                                           "<n> x <item> (<d>% off) for a pack, by default."},
        "pack": ref("PackOffer")}, "additionalProperties": False},
    "Dependencies": {"type": "object", "properties": {
        "records": {"description": "A com.clodhub/records store; the cards live in its giftCards collection and the purchases in giftCardPurchases."},
        "codes": {"description": "A com.clodhub/voucher-codes VoucherCodes; cards get generate() codes and lookups normalise() what people type."},
        "payments": {"description": "A com.clodhub/payments Payments client; checkout uses createCheckout or createSheetPayment."},
        "currency": {**CURRENCY, "description": "The currency of cards and purchases; payments.currency by default, and it must equal it."},
        "now": {"description": "Returns the current Date."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones."},
        "newToken": {"description": "Returns a purchase's new secret; crypto.randomUUID by default."}},
        "required": ["records", "codes", "payments"], "additionalProperties": False},
    "GiftCards": {"type": "object", "properties": {"settings": ref("GiftCardSettings"), "currency": CURRENCY}, "required": ["settings", "currency"],
                  "description": "The gift card service over one store, with the settings and currency in use."},
}

errors = {
    "InvalidSettings": (-32040, "RangeError: a setting is not a whole number in its range, or maximumAmount is below minimumAmount"),
    "InvalidDependencies": (-32041, "TypeError or RangeError: records, codes or payments (with createCheckout and createSheetPayment) is missing, "
                                    "or the currency is not an ISO 4217 code or differs from the payments client's"),
    "InvalidPayment": (-32044, "TypeError: checkout was given no payment choice (kind checkout with successUrl and cancelUrl, or kind sheet with "
                               "ephemeralKeyVersion)"),
    "InvalidPack": (-32042, "RangeError: a pack offer field is missing or out of range"),
    "StoreError": (-32043, "A com.clodhub/records error (unavailable, ...) is passed on unchanged"),
}

STORE = ("StoreError",)
methods = [
    method("matchesItem", "Whether an item card or pack is for this basket line: by slug when the card has one, else by name ignoring case and "
           "surrounding space. Amount cards match nothing.", [param("card", ref("GiftCard")), param("line", ref("BasketLine"))], BOOLEAN,
           tags=("web", "server"), result_name="matches"),
    method("cardValue", "What the card takes off a basket: an amount card what is left on it (balance); an item card or pack the full price of "
           "the first matching line, whatever was paid for the card; 0 when no line matches.",
           [param("card", ref("GiftCard")), param("lines", {"type": "array", "items": ref("BasketLine")})], MONEY, tags=("web", "server"),
           result_name="value"),
    method("usability", "Whether the card can pay for a booking at `now`: not_found without a card, expired after expiresAt, redeemed when "
           "every session is used; otherwise the sessions left.", [param("card", {"oneOf": [ref("GiftCard"), {"type": "null"}]}), param("now", DATE)],
           ref("Usability"), tags=("web", "server"), result_name="usability"),
    method("publicView", "The card as anyone holding its code may see it.", [param("card", ref("GiftCard"))], ref("PublicGiftCard"),
           tags=("web", "server"), result_name="view"),
    method("adminView", "The card as staff see it, with the status at `now` (an issued card past expiresAt is expired).",
           [param("card", ref("GiftCard")), param("now", DATE)], ref("AdminGiftCard"), tags=("web", "server"), result_name="view"),
    method("validatePurchase", "Checks and tidies a purchase: the four names and addresses present (MISSING_FIELDS) and addresses well formed "
           "(INVALID_EMAIL), kept in lower case; an item card names its item (MISSING_ITEM); the amount a whole number from minimumAmount to maximumAmount "
           "(INVALID_AMOUNT); text within its limit (TOO_LONG). With a pack offer the card is an item card for pack.packSize sessions at "
           "pack.price, which the amount bounds do not limit, and needs the item's slug. A missing or unknown language becomes en.",
           [param("input", ANY), param("settings", ref("GiftCardSettings"), required=False, description="The installed settings by default."),
            param("pack", ref("PackOffer"), required=False)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "purchase": ref("Purchase")}, "required": ["ok", "purchase"]},
                      fails(PURCHASE_CODES)]}, ("InvalidPack",), tags=("web", "server"), result_name="result"),
    method("bookingPath", "Where the card's emails send the recipient to book: <prefix>/reserve?item=<slug>&minutes=<m>&locked=true&gift=<code> "
           "for a card with an item slug (minutes only when known), else <prefix>/reserve?gift=<code>.",
           [param("card", ref("GiftCard")), param("prefix", {"type": "string", "description": "A language prefix such as /en, or an origin with it; empty by default."},
                                                  required=False)], TEXT, tags=("web", "server"), result_name="path"),
    method("settingsFrom", "Converts and checks settings; unset and unrendered values take the defaults (DEFAULT_SETTINGS).",
           [param("raw", ref("RawSettings"))], ref("GiftCardSettings"), ("InvalidSettings",), tags=("web", "server"), result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("GiftCardSettings"), ("InvalidSettings",),
           tags=("web", "server"), result_name="settings"),
    method("createGiftCards", "The gift card service over the store's giftCards collection (GIFT_CARDS_COLLECTION).",
           [param("deps", ref("Dependencies"))], ref("GiftCards"), ("InvalidDependencies", "InvalidSettings"), result_name="giftCards"),
    method("GiftCards.ensureIndexes", "Creates the indexes: of the cards code and checkoutId unique, status, expiresAt, senderEmail and "
           "recipientEmail; of the purchases senderEmail and createdAt (newest first).", [], {"type": "null"}, STORE),
    method("GiftCards.checkout", "Checks the purchase (as validatePurchase, with options.pack), keeps it pending under a new id and token, and starts "
           "its payment: one line item at the purchase amount, the sender as the customer and metadata kind gift with purchaseId. A checkout "
           "payment (createCheckout, in the purchase's language) ends 24 hours later; a sheet payment (createSheetPayment in the SDK's API "
           "version) does not end. When the payment cannot start, the purchase is deleted and CHECKOUT_FAILED carries the payments failure "
           "code as reason.",
           [param("input", ANY), param("payment", ref("PaymentChoice")), param("options", ref("CheckoutOptions"), required=False)],
           ref("CheckoutResult"), ("InvalidPack", "InvalidPayment", "StoreError"), result_name="result"),
    method("GiftCards.fulfil", "Issues the card a completed gift payment (a checkout or a sheet payment) paid for, from the purchase its metadata "
           "purchaseId names, and marks the purchase paid, once: a second call for the same payment id (a repeated webhook, or two at once) returns "
           "the first card with created false. NOT_GIFT when metadata.kind is not gift, NOT_PAID when unpaid, INVALID_METADATA when purchaseId "
           "names no purchase, PAYMENT_MISMATCH when the payment's amount or currency is not the purchase's. A payment arriving after a checkout's "
           "expiresAt still issues the card. The amount bounds are not applied again. The card expires validityDays after issue.",
           [param("summary", ref("CheckoutSummary"))],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "card": ref("GiftCard"), "created": BOOLEAN}, "required": ["ok", "card", "created"]},
                      fails(["NOT_GIFT", "NOT_PAID", "INVALID_METADATA", "PAYMENT_MISMATCH"])]}, STORE),
    method("GiftCards.purchase", "The purchase with this id whose token this is, as it stands now, with the cards its payment issued; null for any "
           "other id or token (text of 1 to 200 characters).", [param("id", ANY), param("token", ANY)],
           {"oneOf": [ref("PurchaseRecord"), {"type": "null"}]}, STORE, result_name="record"),
    method("GiftCards.purchasesByEmail", "The purchases an address made (its senderEmail), newest first (by createdAt, then _id), each with its "
           "cards; text that is not an address gives []. For a customer's wallet: the application confirms the address "
           "(com.clodhub/email-verification) first.", [param("email", ANY)], {"type": "array", "items": ref("PurchaseRecord")}, STORE,
           result_name="records"),
    method("GiftCards.cardsByEmail", "The cards an address bought or received (its senderEmail or recipientEmail), newest first (by issuedAt, then "
           "_id), in every state; text that is not an address gives []. For a customer's wallet, as purchasesByEmail.", [param("email", ANY)],
           {"type": "array", "items": ref("GiftCard")}, STORE, result_name="cards"),
    method("GiftCards.issueFree", "Issues a card the shop gives away (issuedBy admin, checkoutId admin-<code>) after the checks of validatePurchase.",
           [param("input", ANY)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "card": ref("GiftCard")}, "required": ["ok", "card"]}, fails(PURCHASE_CODES)]},
           STORE),
    method("GiftCards.lookup", "The card with the code a person typed (normalised by com.clodhub/voucher-codes), or null.", [param("code", ANY)],
           {"oneOf": [ref("GiftCard"), {"type": "null"}]}, STORE, result_name="card"),
    method("GiftCards.validate", "The public check of a code before booking: valid with the public view, or the reason it cannot be used.",
           [param("code", ANY)],
           {"oneOf": [{"allOf": [ref("PublicGiftCard"), {"type": "object", "properties": {"valid": {"const": True}}, "required": ["valid"]}]},
                      {"type": "object", "properties": {"valid": {"const": False}, "reason": REASON}, "required": ["valid", "reason"]}]},
           STORE),
    method("GiftCards.usable", "The card and its sessions left when it can pay for a booking now, else the reason (as usability).", [param("code", ANY)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "card": ref("GiftCard"), "sessionsLeft": INTEGER},
                       "required": ["ok", "card", "sessionsLeft"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "reason": REASON}, "required": ["ok", "reason"]}]}, STORE),
    method("GiftCards.redeem", "Staff use the card when the customer comes in: one session of an item card or pack; of an amount card the "
           "options' amount, or without one all that is left. The use that leaves no session or no balance marks the card redeemed. Refusals: 400 "
           "INVALID_AMOUNT (an amount that is not a whole number from 1 to 2147483647, or an amount for an item card or pack), 404 NOT_FOUND, 410 "
           "EXPIRED (with expiresAt), 409 REDEEMED (with redeemedAt) and 409 INSUFFICIENT_BALANCE (an amount above the balance, given). Staff "
           "redeeming at once each take from what the other left, never more than the card has.",
           [param("code", ANY), param("options", {"type": "object", "properties": {"amount": {**MONEY, "minimum": 1,
                                                                                            "description": "Part of an amount card's balance to take."}}},
                                      required=False)],
           {"oneOf": [{"type": "object", "properties": {
               "ok": {"const": True}, "sessionsUsed": INTEGER, "sessionsTotal": INTEGER, "fullyRedeemed": BOOLEAN,
               "taken": {"oneOf": [MONEY, {"type": "null"}], "description": "What was taken from an amount card; null for an item card or pack."},
               "balance": {"oneOf": [MONEY, {"type": "null"}], "description": "What is left on an amount card; null for an item card or pack."}},
                       "required": ["ok", "sessionsUsed", "sessionsTotal", "fullyRedeemed", "taken", "balance"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "status": {"enum": [400, 404, 409, 410]},
                                                        "code": {"enum": ["INVALID_AMOUNT", "NOT_FOUND", "REDEEMED", "INSUFFICIENT_BALANCE", "EXPIRED"]},
                                                        "expiresAt": DATE, "redeemedAt": {"oneOf": [DATE, {"type": "null"}]}, "balance": MONEY},
                       "required": ["ok", "status", "code"]}]}, STORE),
    method("GiftCards.consume", "Uses the card without the expiry check, as a late cancellation forfeits it: one session of an item card or pack, "
           "all that is left of an amount card; false when the card is unknown or nothing is left.", [param("code", ANY)], BOOLEAN, STORE,
           result_name="consumed"),
    method("GiftCards.cardValue", "cardValue, for a caller that holds only the service (reservations).",
           [param("card", ref("GiftCard")), param("lines", {"type": "array", "items": ref("BasketLine")})], MONEY, result_name="value"),
]

doc = document("com.clodhub/gift-cards", "Gift cards bought online or given by the shop: amount cards that keep a balance, item cards worth one "
               "service, and packs of sessions bought under a promotion. A purchase is kept from its payment (the provider's checkout or an app's "
               "payment sheet, through com.clodhub/payments) until fulfilment issues its card; codes come from com.clodhub/voucher-codes and cards and "
               "purchases are kept in com.clodhub/records. The rules (value against a basket, usability, views, purchase checks, booking links) run "
               "in the browser and on the server; the service is server only. Amounts are integers in minor units.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "gift-cards.json")

STORED_DATE = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
               "additionalProperties": False, "description": "A date as a records export writes it."}


def stored(schema):
    """The JSON form of a field in a records export: dates as {"$date": ...}; JSON Schema without union types."""
    if schema is DATE:
        return {"$ref": "#/$defs/date"}
    if "oneOf" in schema:
        return {**{k: v for k, v in schema.items() if k != "oneOf"}, "oneOf": [stored(item) for item in schema["oneOf"]]}
    return schema


card = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/gift-card", "x-version": "1.0.0",
    "description": "A document of the giftCards collection as com.clodhub/records exports it.",
    "type": "object",
    "properties": {"_id": {"type": "string", "minLength": 1}, **{name: stored(schema) for name, schema in CARD_FIELDS.items()}},
    "required": ["_id", *CARD_FIELDS],
    "additionalProperties": False,
    "$defs": {"date": STORED_DATE},
    "x-clodhub-modules": {},
}
(CLASS / "gift-card.schema.json").write_text(json.dumps(card, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
purchase = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/gift-card-purchase", "x-version": "1.0.0",
    "description": "A document of the giftCardPurchases collection as com.clodhub/records exports it.",
    "type": "object",
    "properties": {"_id": {"type": "string", "minLength": 1}, **{name: stored(schema) for name, schema in PURCHASE_DOCUMENT.items()}},
    "required": ["_id", *PURCHASE_DOCUMENT],
    "additionalProperties": False,
    "$defs": {"date": STORED_DATE},
    "x-clodhub-modules": {},
}
(CLASS / "gift-card-purchase.schema.json").write_text(json.dumps(purchase, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "gift-cards.json", CLASS / "gift-card.schema.json", CLASS / "gift-card-purchase.schema.json")
