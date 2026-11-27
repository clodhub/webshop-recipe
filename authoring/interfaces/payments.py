#!/usr/bin/env python3
"""Writes classes/payments-class/payments.json: the contract of every payments component (stripe-payments first)."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "payments-class"
METADATA = {"type": "object", "additionalProperties": {"type": "string", "maxLength": 500}, "maxProperties": 50,
            "propertyNames": {"maxLength": 40},
            "description": "Text values the payment carries back on completion; `kind` names what was bought (reservation, gift). "
                           "A key is 1 to 40 characters without square brackets; a key whose value is empty is left out, as the "
                           "provider leaves it out."}
ADDRESS = "an absolute http or https address"

schemas = {
    "LineItem": {"type": "object", "properties": {
        "name": {"type": "string", "minLength": 1, "maxLength": 250, "description": "Shown on the payment page."},
        "description": {"type": "string", "maxLength": 500, "description": "Shown under the name; left out when empty."},
        "amount": {**MONEY, "minimum": 1, "description": "Unit price in minor units."},
        "quantity": {"type": "integer", "minimum": 1, "default": 1}},
        "required": ["name", "amount"], "additionalProperties": False},
    "CheckoutRequest": {"type": "object", "properties": {
        "lineItems": {"type": "array", "items": ref("LineItem"), "minItems": 1, "maxItems": 20},
        "customerEmail": {"type": "string", "description": "The customer's email address, filled in on the payment page; none when empty."},
        "language": {"type": "string", "description": "A language code for the payment page, such as en, es or pt-BR; the customer's "
                                                      "browser language when the provider has no page in it, or when empty."},
        "metadata": METADATA,
        "successUrl": {"type": "string", "description": f"Where the customer goes after paying, {ADDRESS}; {{CHECKOUT_ID}} in it is "
                                                        "replaced by the checkout id."},
        "cancelUrl": {"type": "string", "description": f"Where the customer goes on leaving the payment page, {ADDRESS}."},
        "expiresAt": {**DATE, "description": "When the checkout stops accepting payment: from 30 minutes to 24 hours ahead (give at least "
                                             "31 minutes, so the provider still counts 30 when the request arrives); 24 hours after "
                                             "creation when omitted."}},
        "required": ["lineItems", "metadata", "successUrl", "cancelUrl"], "additionalProperties": False},
    "SheetRequest": {"type": "object", "properties": {
        "lineItems": {"type": "array", "items": ref("LineItem"), "minItems": 1, "maxItems": 20,
                      "description": "What is paid for: the sheet charges their total, and their names describe the payment to the provider."},
        "customerEmail": {"type": "string", "description": "The customer's email address, kept on the provider's customer; none when empty."},
        "metadata": METADATA,
        "ephemeralKeyVersion": {"type": "string", "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}(\\.[a-z]+)?$",
                                "description": "The provider API version of the app's payment sheet SDK (Stripe's apiVersion, such as 2020-08-27); "
                                               "the ephemeral key is made for it, because the SDK refuses a key of another version."}},
        "required": ["lineItems", "metadata", "ephemeralKeyVersion"], "additionalProperties": False,
        "description": "A payment for an app's native payment sheet (cards, and Apple Pay or Google Pay where the app offers them)."},
    "SheetPayment": {"type": "object", "properties": {
        "id": {"type": "string", "description": "The payment's id (a Stripe payment intent, pi_...): what completion events, checkout and the "
                                                "simulated route name it by."},
        "clientSecret": {"type": "string", "description": "The payment's client secret, for the sheet."},
        "customer": {"type": "string", "description": "The provider's customer the payment is for."},
        "ephemeralKey": {"type": "string", "description": "The secret of a short-lived key for that customer, in the SDK's API version."}},
        "required": ["id", "clientSecret", "customer", "ephemeralKey"], "additionalProperties": False,
        "description": "What the app's payment sheet needs; a simulated client gives the same fields, which only its simulated sheet uses."},
    "CheckoutSummary": {"type": "object", "properties": {
        "id": {"type": "string", "description": "The checkout id, or a sheet payment's id."},
        "paid": {"type": "boolean", "description": "Whether the payment succeeded."},
        "amountTotal": {**MONEY, "description": "What the checkout charges in all, in minor units."},
        "currency": {"type": "string", "pattern": "^[A-Z]{3}$", "description": "An upper-case ISO 4217 code."},
        "metadata": METADATA,
        "paymentReference": {"type": ["string", "null"], "description": "What a refund names (a Stripe payment intent; a sheet payment's own id); "
                                                                        "null until paid."},
        "customerEmail": {"type": ["string", "null"], "description": "The email address on the payment page; null when none is known, and for "
                                                                     "a sheet payment, whose address stays with the provider's customer."}},
        "required": ["id", "paid", "amountTotal", "currency", "metadata", "paymentReference", "customerEmail"], "additionalProperties": False},
    "PaymentEvent": {"type": "object", "properties": {"type": TEXT, "data": ANY}, "required": ["type", "data"],
                     "description": "A verified provider event; read it with completedCheckout."},
    "SimulatedCheckout": {"type": "object", "properties": {
        "kind": {"enum": ["checkout", "sheet"], "description": "A checkout (createCheckout) or a sheet payment (createSheetPayment)."},
        "summary": ref("CheckoutSummary", "The payment's current summary."),
        "lineItems": {"type": "array", "items": ref("LineItem"),
                      "description": "The request's line items, each with its quantity (1 when the request gave none)."},
        "successUrl": {"type": ["string", "null"], "description": "The request's successUrl with {CHECKOUT_ID} replaced by the checkout id; "
                                                                  "null for a sheet payment."},
        "cancelUrl": {"type": ["string", "null"], "description": "The request's cancelUrl; null for a sheet payment."},
        "expiresAt": {"oneOf": [DATE, {"type": "null"}],
                      "description": "The request's expiresAt; null when it gave none (the checkout then expires 24 hours after creation) "
                                     "and for a sheet payment, which does not expire."},
        "language": {"type": ["string", "null"], "description": "The request's language; null when it gave none or an empty one, and for a "
                                                                "sheet payment."}},
        "required": ["kind", "summary", "lineItems", "successUrl", "cancelUrl", "expiresAt", "language"], "additionalProperties": False,
        "description": "What the application's simulated payment page or route shows, and where a checkout sends the customer after "
                       "paying or cancelling."},
    "CreateOptions": {"type": "object", "properties": {
        "env": {"type": "object", "additionalProperties": {"type": "string"},
                "description": "Where the secret key, the webhook secret and the publishable key are read, in the variables the settings "
                               "name; the server's environment by default."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones, such as currency (a lower-case ISO 4217 code)."},
        "fetch": {"description": "The fetch function for provider requests; the global fetch by default. A simulated client never calls it."},
        "now": {"description": "Returns the current Date; the system clock by default."},
        "simulate": {"type": "boolean", "default": False,
                     "description": "Take payments without a provider account. Every simulated client in the process shares the checkouts, "
                                    "which keep every request field, expire as the provider's do and are completed by simulated.complete; "
                                    "events are signed with a fixed published secret; refunds are recorded by idempotency key. For local "
                                    "use and checks only: anyone can sign events with the published secret."},
        "simulatedCheckoutUrl": {"description": "(id) => the address of the application's simulated payment page; /simulated-checkout?id= "
                                                "followed by the URL-encoded id by default."}},
        "additionalProperties": False},
    "Payments": {"type": "object", "properties": {
        "mode": {"enum": ["live", "simulated"]},
        "currency": {"type": "string", "pattern": "^[A-Z]{3}$", "description": "The client's currency, an upper-case ISO 4217 code."},
        "signatureHeader": {"type": "string", "pattern": "^[a-z][a-z0-9-]*$",
                            "description": "The request header the provider puts the webhook signature in, lower case (stripe-signature for "
                                           "Stripe), the same in simulated mode. The webhook route passes "
                                           "request.headers.get(signatureHeader) to verifyEvent."},
        "publishableKey": {"type": ["string", "null"],
                           "description": "The provider's publishable key, which an app's payment sheet needs (not a secret); null when it is "
                                          "not set, and always in simulated mode."}},
                 "required": ["mode", "currency", "signatureHeader", "publishableKey"]},
}

errors = {
    "InvalidSettings": (-32020, "RangeError: a setting outside its grammar, a currency that is not a three-letter code, or a "
                                "simulatedCheckoutUrl that is not a function"),
    "NotSimulated": (-32021, "Error: a simulated method called on a live client"),
}

fail = lambda codes: {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": codes}, "message": TEXT}, "required": ["ok", "code", "message"]}
summary_or_null = {"oneOf": [ref("CheckoutSummary"), {"type": "null"}]}
methods = [
    method("createPayments", "A payments client with the installed settings, or `options.settings` over them: live with the provider, or "
           "simulated when `simulate` is true. Returns the client itself, not a promise.",
           [param("options", ref("CreateOptions"), required=False)], ref("Payments"), ("InvalidSettings",), result_name="payments"),
    method("Payments.createCheckout", "Starts a hosted card payment for the line items in the client's currency and resolves to the checkout "
           "id and the address to send the customer to. A request outside CheckoutRequest is INVALID_REQUEST, a live client without its "
           "secret key NOT_CONFIGURED, a provider refusal or outage PROVIDER_ERROR.",
           [param("request", ref("CheckoutRequest"))],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "id": TEXT, "url": TEXT}, "required": ["ok", "id", "url"]},
                      fail(["INVALID_REQUEST", "NOT_CONFIGURED", "PROVIDER_ERROR"])]}),
    method("Payments.createSheetPayment", "Starts a payment for an app's native payment sheet: for a live client a provider customer with "
           "the email, an ephemeral key for it in the SDK's API version and a card payment for the line items' total in the client's "
           "currency, each requested once under its own idempotency key; for a simulated client a payment kept in the process, which "
           "simulated.complete pays. The payment does not expire. A request outside SheetRequest is INVALID_REQUEST, a live client "
           "without its secret key NOT_CONFIGURED, a provider refusal or outage PROVIDER_ERROR.",
           [param("request", ref("SheetRequest"))],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "id": TEXT, "clientSecret": TEXT, "customer": TEXT, "ephemeralKey": TEXT},
                       "required": ["ok", "id", "clientSecret", "customer", "ephemeralKey"]},
                      fail(["INVALID_REQUEST", "NOT_CONFIGURED", "PROVIDER_ERROR"])]}),
    method("Payments.verifyEvent", "Resolves to the event when the signature (the value of the request header named by signatureHeader) "
           "signs this exact body with the webhook secret within 300 seconds of now, either way. A null or empty signature is "
           "MISSING_SIGNATURE; otherwise a live client without its webhook secret is NOT_CONFIGURED, whatever the event; anything else "
           "(another body, a changed or old signature, a body that is not an event) is INVALID_SIGNATURE.",
           [param("rawBody", TEXT, description="The request body exactly as received."), param("signature", {"type": ["string", "null"]})],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "event": ref("PaymentEvent")}, "required": ["ok", "event"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": ["MISSING_SIGNATURE", "NOT_CONFIGURED", "INVALID_SIGNATURE"]}},
                       "required": ["ok", "code"]}]}),
    method("Payments.completedCheckout", "The summary of a completed checkout event, or of a succeeded sheet payment's event "
           "(payment_intent.succeeded), carrying the metadata its request gave, returned itself; null for any other event. Both reach "
           "what was bought by the same path.",
           [param("event", ref("PaymentEvent"))], summary_or_null, result_name="summary"),
    method("Payments.checkout", "Resolves to the current summary of a checkout or a sheet payment by id; null when there is none, when the id "
           "cannot name one, when a live client has no secret key, or when the provider cannot be reached.",
           [param("id", TEXT)], summary_or_null, result_name="summary"),
    method("Payments.refund", "Refunds a payment of a checkout or a sheet, all that is left of it or `amount`, and resolves to the refund id. The same idempotency key "
           "with the same values repeats the first refund's id with `already` true; a payment already refunded in full gives `id` null and "
           "`already` true. A request the provider refuses or would refuse (an unknown or empty payment reference, a key that is empty, over "
           "255 characters or not printable ASCII, an amount that is not a positive integer or is more than is left, a key reused with other "
           "values) is PROVIDER_ERROR; a live client without its secret key is NOT_CONFIGURED.",
           [param("request", {"type": "object", "properties": {
               "paymentReference": {"type": "string", "description": "A CheckoutSummary's paymentReference."},
               "idempotencyKey": {"type": "string", "description": "Names this refund, such as refund:<reservation id>."},
               "amount": {**MONEY, "description": "In minor units; all that is left when omitted."}},
               "required": ["paymentReference", "idempotencyKey"], "additionalProperties": False})],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "id": {"type": ["string", "null"]}, "already": BOOLEAN},
                       "required": ["ok", "id", "already"]}, fail(["NOT_CONFIGURED", "PROVIDER_ERROR"])]}),
    method("Payments.simulated.complete", "Simulated mode only (a live client throws): marks a checkout or a sheet payment paid with a payment "
           "reference and returns its summary itself, not a promise. A paid one returns the same summary again; a checkout past its expiry "
           "is not completed and returns its unpaid summary; null for an unknown id.",
           [param("id", TEXT)], summary_or_null, ("NotSimulated",), result_name="summary"),
    method("Payments.simulated.signedEvent", "Simulated mode only (a live client throws): resolves to the webhook body and signature the "
           "provider would send for a completed checkout or a succeeded sheet payment, signed now with the simulated webhook secret, which "
           "every simulated client's verifyEvent accepts.",
           [param("summary", ref("CheckoutSummary"))], {"type": "object", "properties": {"body": TEXT, "signature": TEXT}, "required": ["body", "signature"]},
           ("NotSimulated",)),
    method("Payments.simulated.details", "Simulated mode only (a live client throws): resolves to what the application's simulated payment "
           "page or route shows of a checkout or a sheet payment, and where a checkout sends the customer after paying or cancelling; null "
           "for an unknown id.",
           [param("id", TEXT)], {"oneOf": [ref("SimulatedCheckout"), {"type": "null"}]}, ("NotSimulated",), result_name="details"),
]

doc = document("com.clodhub/payments", "Hosted checkout, payments for an app's native payment sheet, signed completion events and refunds, in "
               "the shop's currency. Amounts are integers in minor units. Every implementation has a simulated mode, so the shop and the "
               "class checks run without a provider account. Server only: keys are read from the environment variables the settings name. "
               "createPayments, completedCheckout and simulated.complete return their results; createCheckout, createSheetPayment, "
               "verifyEvent, checkout, refund, simulated.signedEvent and simulated.details return promises of them.",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "payments.json")
print("wrote", CLASS / "payments.json")
