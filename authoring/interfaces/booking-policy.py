#!/usr/bin/env python3
"""Writes classes/booking-policy-class/booking-policy.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, MONEY, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "booking-policy-class"
BOTH = ("web", "server")
WHOLE = {"type": "integer", "minimum": 0}

schemas = {
    "CancellationTerms": {"type": "object", "properties": {
        "startsAt": {**DATE, "description": "When the booking starts."}, "now": {**DATE, "description": "When the cancellation is made."},
        "by": {"enum": ["customer", "owner"], "description": "Who cancels: the customer's link or the owner's."},
        "freeCancellationHours": {**WHOLE, "description": "How long before the start a customer may still cancel for free."}},
        "required": ["startsAt", "now", "by", "freeCancellationHours"]},
    "RefundQuestion": {"allOf": [ref("CancellationTerms"), {"type": "object", "properties": {"hasDeposit": BOOLEAN}, "required": ["hasDeposit"]}]},
    "CardQuestion": {"allOf": [ref("CancellationTerms"), {"type": "object", "properties": {"hasCard": BOOLEAN}, "required": ["hasCard"],
                                                         "description": "hasCard: a gift card pays for part or all of the booking."}]},
    "Amounts": {"type": "object", "properties": {
        "deposit": {**MONEY, "minimum": 0, "description": "Paid now, online."}, "balance": {**MONEY, "minimum": 0, "description": "Paid at the appointment."}},
        "required": ["deposit", "balance"], "additionalProperties": False},
    "DurationLimits": {"type": "object", "properties": {"minimumMinutes": WHOLE, "maximumMinutes": WHOLE},
                       "required": ["minimumMinutes", "maximumMinutes"], "description": "The duration settings (BookingPolicySettings fits)."},
    "DurationCheck": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}}, "required": ["ok"]},
        {"type": "object", "properties": {"ok": {"const": False}, "code": {"const": "INVALID_DURATION"}}, "required": ["ok", "code"]}]},
    "BookingPolicySettings": {"type": "object", "properties": {
        "depositPercent": {"type": "integer", "minimum": 0, "maximum": 100, "default": 50, "description": "The share of the total paid online."},
        "freeCancellationHours": {"type": "integer", "minimum": 0, "maximum": 720, "default": 24},
        "holdMinutes": {"type": "integer", "minimum": 1, "maximum": 2880, "default": 40,
                        "description": "How long a booking waiting for payment holds its time and gift card; at least checkoutMinutes."},
        "checkoutMinutes": {"type": "integer", "minimum": 31, "maximum": 1440, "default": 35,
                            "description": "How long a payment checkout stays open; the provider takes 30 minutes to 24 hours."},
        "minimumMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 15},
        "maximumMinutes": {"type": "integer", "minimum": 1, "maximum": 1440, "default": 360, "description": "At least minimumMinutes."}},
        "required": ["depositPercent", "freeCancellationHours", "holdMinutes", "checkoutMinutes", "minimumMinutes", "maximumMinutes"],
        "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": ANY,
                    "description": "Settings as numbers or as the text clod renders into the settings template; a missing value, or one still "
                                   "in its {{name}} form, takes the default."},
}

errors = {
    "InvalidArgument": (-32050, "RangeError: an amount, percentage, number of hours or minutes that is not a whole number in range, or a Date "
                                "that is not valid (programmer error)"),
    "InvalidSettings": (-32051, "RangeError: a setting out of its range, holdMinutes below checkoutMinutes, or maximumMinutes below minimumMinutes"),
}

methods = [
    method("depositAndBalance", "What the customer pays now and at the appointment: the deposit is round(total x depositPercent / 100) less the "
           "gift card's value, at least 0; the balance is the total less the card (at most the total) less the deposit, at least 0.",
           [param("total", {**MONEY, "minimum": 0}), param("cardValue", {**MONEY, "minimum": 0}),
            param("depositPercent", {"type": "integer", "minimum": 0, "maximum": 100})], ref("Amounts"), ("InvalidArgument",), tags=BOTH,
           result_name="amounts"),
    method("freeCancellationDeadline", "The last moment a customer may cancel and get the deposit back: the start less the free period.",
           [param("startsAt", DATE), param("hours", WHOLE)], DATE, ("InvalidArgument",), tags=BOTH, result_name="deadline"),
    method("freeCancellation", "Whether cancelling now costs nothing: the owner cancels, or the customer cancels more than "
           "freeCancellationHours before the start (exactly at the deadline is late).",
           [param("terms", ref("CancellationTerms"))], BOOLEAN, ("InvalidArgument",), tags=BOTH, result_name="free"),
    method("refundEligible", "Whether cancelling now gives the deposit back: there is a deposit and the cancellation is free.",
           [param("input", ref("RefundQuestion"))], BOOLEAN, ("InvalidArgument",), tags=BOTH, result_name="eligible"),
    method("cardConsumedByCancellation", "Whether cancelling now uses up the gift card: there is a card and the cancellation is not free, "
           "whether or not there is a deposit.",
           [param("input", ref("CardQuestion"))], BOOLEAN, ("InvalidArgument",), tags=BOTH, result_name="consumed"),
    method("holdActive", "Whether a booking still waiting for payment holds its time and its gift card: it was created less than holdMinutes "
           "before now.", [param("createdAt", DATE), param("now", DATE), param("holdMinutes", WHOLE)], BOOLEAN, ("InvalidArgument",),
           tags=BOTH, result_name="active"),
    method("checkoutExpiry", "When a payment checkout opened now stops accepting payment: checkoutMinutes (31 to 1440) after now, in whole seconds.",
           [param("now", DATE), param("checkoutMinutes", {"type": "integer", "minimum": 31, "maximum": 1440})], DATE, ("InvalidArgument",),
           tags=BOTH, result_name="expiresAt"),
    method("checkDuration", "Whether a booking may last this many minutes: a whole number from minimumMinutes to maximumMinutes.",
           [param("minutes", ANY), param("settings", ref("DurationLimits"))], ref("DurationCheck"), tags=BOTH, result_name="check"),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take the "
           "defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("BookingPolicySettings"), ("InvalidSettings",), tags=BOTH,
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("BookingPolicySettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
]

doc = document("com.clodhub/booking-policy", "A shop's booking terms as pure functions: the deposit and the balance after a gift card, the free "
               "cancellation period and who gets a refund, when a late cancellation uses up a gift card, how long an unpaid booking holds "
               "its time, when a payment checkout expires, and the allowed booking lengths.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "booking-policy.json")
print("wrote", CLASS / "booking-policy.json")
