#!/usr/bin/env python3
"""Writes classes/reservations-class/reservations.json (the contract of the reservations component) and
classes/reservations-class/reservation.schema.json (the reservation documents it keeps)."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, INTEGER, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "reservations-class"

WALL_DATE = {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "A date on the shop's wall clock, YYYY-MM-DD."}
WALL_TIME = {"type": "string", "pattern": "^\\d{2}:\\d{2}$", "description": "A time on the shop's wall clock, HH:MM."}
LANGUAGE = {"type": "string", "pattern": "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$", "description": "A language code such as en or es."}
CURRENCY = {"type": "string", "pattern": "^[A-Z]{3}$", "description": "An upper-case ISO 4217 code."}
WHOLE = {"type": "integer", "minimum": 0}
NULL = {"type": "null"}
LOCAL_TEMPLATE = {"type": "object", "additionalProperties": {"type": "string"},
                  "description": "Text by language code; {date} and {time} are replaced."}
STATUSES = ["awaiting_payment", "confirmed", "cancelled", "completed"]
CANCEL_REASONS = ["too_late", "slot_lost", "business", "checkout_failed"]
REFUND_STATUSES = ["pending", "refunded", "not_eligible", "failed"]
RESERVE_CODES = ["MISSING_FIELDS", "INVALID_EMAIL", "TOO_LONG", "INVALID_FORMAT", "TOO_SOON", "CLOSED_DAY", "OUTSIDE_HOURS", "INVALID_DURATION",
                 "HOME_VISIT_INELIGIBLE", "HOME_VISIT_TOO_SHORT", "OUTSIDE_AREA", "MEMBER_CODE_INVALID", "GIFT_CARD_INVALID", "GIFT_CARD_IN_USE",
                 "GIFT_CARD_NOT_APPLICABLE", "UNKNOWN_ITEM", "SLOT_TAKEN", "CHECKOUT_FAILED"]

ITEM = {"type": "object", "properties": {
    "itemSlug": {"type": "string", "minLength": 1}, "itemName": {"type": "string", "description": "The catalogue title in the booking's language."},
    "categorySlug": {"type": "string"}, "minutes": {"type": "integer", "minimum": 1}, "price": {**MONEY, "minimum": 0, "description": "What this item costs the customer."}},
    "required": ["itemSlug", "itemName", "categorySlug", "minutes", "price"], "additionalProperties": False}
ADDRESS = {"type": "object", "properties": {
    "street": TEXT, "city": TEXT, "postalCode": TEXT, "notes": {"type": "string", "description": "Directions for the visit; may be empty."},
    "lat": {"type": "number", "minimum": -90, "maximum": 90}, "lng": {"type": "number", "minimum": -180, "maximum": 180}},
    "required": ["street", "city", "postalCode", "notes", "lat", "lng"], "additionalProperties": False,
    "description": "The address as home-visits' parseAddress gives it."}
HOME_VISIT = {"type": "object", "properties": {
    "address": ADDRESS, "distanceKm": {"type": "number", "minimum": 0},
    "travelMinutes": {**WHOLE, "description": "Travel time kept free before and after the visit."}},
    "required": ["address", "distanceKm", "travelMinutes"], "additionalProperties": False}
EVENT_REFERENCE = {"type": "object", "properties": {"id": TEXT, "calendar": TEXT}, "required": ["id", "calendar"], "additionalProperties": False,
                   "description": "The calendar event as com.clodhub/calendar createEvent returned it."}


def reservation_properties(date):
    nullable = lambda schema: {"oneOf": [schema, NULL]}
    return {
        "_id": {"type": "string", "minLength": 1, "description": "The records id; the checkout's metadata.reservationId."},
        "status": {"enum": STATUSES, "description": "awaiting_payment until the deposit is paid; completed is set by the application."},
        "items": {"type": "array", "items": ITEM, "minItems": 1},
        "date": WALL_DATE, "time": WALL_TIME,
        "timeZone": {"type": "string", "minLength": 1, "description": "The shop's IANA time zone when the booking was made."},
        "startsAt": {**date, "description": "The start as an instant."},
        "minutes": {"type": "integer", "minimum": 1, "description": "The whole booking: the items and the gaps between them."},
        "clientName": TEXT, "clientPhone": TEXT, "clientEmail": {"type": "string", "description": "Trimmed and in lower case."},
        "message": {"type": "string", "description": "May be empty."},
        "language": LANGUAGE, "currency": CURRENCY,
        "total": {**MONEY, "minimum": 0, "description": "The items and the call-out fee."},
        "deposit": {**MONEY, "minimum": 0, "description": "Paid online; 0 confirms the booking at once."},
        "balance": {**MONEY, "minimum": 0, "description": "Paid at the appointment."},
        "calloutFee": {**MONEY, "minimum": 0},
        "homeVisit": nullable(HOME_VISIT),
        "memberCode": nullable(TEXT), "memberName": nullable(TEXT),
        "giftCardCode": nullable({"type": "string", "description": "The card's code as the gift cards service stores it."}),
        "giftCardValue": {**MONEY, "minimum": 0, "description": "What the card takes off the total; 0 without a card."},
        "giftCardConsumed": {"type": "boolean", "description": "A late customer cancellation used up the card's session."},
        "cancelToken": {"type": "string", "minLength": 1, "description": "The customer's cancellation secret."},
        "ownerCancelToken": {"type": "string", "minLength": 1, "description": "The owner's cancellation secret."},
        "calendarEvent": nullable(EVENT_REFERENCE),
        "createdAt": date,
        "checkoutId": {"type": "string", "description": "The deposit's payment: a checkout, or an app's sheet payment; absent without a deposit."},
        "paymentReference": {"type": "string", "description": "What a refund names (com.clodhub/payments CheckoutSummary.paymentReference)."},
        "paidAt": date,
        "refundStatus": {"enum": REFUND_STATUSES},
        "refundId": {"type": "string"},
        "refundedAt": date,
        "cancelledAt": date,
        "cancelledBy": {"enum": ["customer", "owner", "shop"], "description": "shop: the booking was cancelled when its payment arrived or its checkout failed."},
        "cancelReason": {"enum": CANCEL_REASONS, "description": "Absent when the customer cancelled."},
    }


RESERVATION_REQUIRED = ["_id", "status", "items", "date", "time", "timeZone", "startsAt", "minutes", "clientName", "clientPhone", "clientEmail", "message",
                        "language", "currency", "total", "deposit", "balance", "calloutFee", "homeVisit", "memberCode", "memberName", "giftCardCode",
                        "giftCardValue", "giftCardConsumed", "cancelToken", "ownerCancelToken", "calendarEvent", "createdAt"]

BOOKING_STATES = [*STATUSES, "expired"]
SHEET = {"type": "object", "properties": {"id": TEXT, "clientSecret": TEXT, "customer": TEXT, "ephemeralKey": TEXT},
         "required": ["id", "clientSecret", "customer", "ephemeralKey"], "additionalProperties": False,
         "description": "A com.clodhub/payments SheetPayment: what the app's payment sheet needs."}
QUOTE_LINE = {"type": "object", "properties": {
    "itemSlug": TEXT, "itemName": {"type": "string", "description": "The catalogue title in the quote's language; the slug for an unknown item."},
    "minutes": INTEGER, "price": {**MONEY, "description": "What the line costs the customer; 0 when it is not sold."},
    "listPrice": {**MONEY, "description": "The catalogue price at that length, before member prices."},
    "available": {"type": "boolean", "description": "Whether the item is sold at that length (to this member)."}},
    "required": ["itemSlug", "itemName", "minutes", "price", "listPrice", "available"], "additionalProperties": False}

fail = lambda statuses, codes: {"type": "object", "properties": {"ok": {"const": False}, "status": {"enum": statuses}, "code": {"enum": codes}},
                                "required": ["ok", "status", "code"]}

schemas = {
    "Reservation": {"type": "object", "properties": reservation_properties(DATE), "required": RESERVATION_REQUIRED, "additionalProperties": False,
                    "description": "A booking as the reservations collection keeps it (reservation.schema.json is its export form)."},
    "ReservationsDeps": {"type": "object", "properties": {
        "records": {"description": "A com.clodhub/records store; the bookings live in its reservations collection (RESERVATIONS_COLLECTION)."},
        "payments": {"description": "A com.clodhub/payments client; deposits are its checkouts or sheet payments, and its refunds give them back. Its "
                                   "currency is the shop's."},
        "calendar": {"description": "A com.clodhub/calendar client: busy times, an event per confirmed booking, deleted on cancellation."},
        "calendars": {"type": "object", "properties": {
            "bookings": {"type": "string", "minLength": 1, "description": "The calendar bookings at the shop go into."},
            "travel": {"type": "string", "minLength": 1, "description": "The calendar home visits go into; bookings when absent."},
            "busy": {"type": "array", "items": {"type": "string", "minLength": 1}, "minItems": 1,
                     "description": "The calendars whose busy times block a booking (the source checked its two rooms and its home visits)."}},
            "required": ["bookings", "busy"], "additionalProperties": False},
        "hours": {"description": "The com.clodhub/opening-hours module (checkBooking, windowsOn, closedDays, earliestBookableDate, isDate, isTime, zonedInstant, wallTime)."},
        "slots": {"description": "The com.clodhub/appointment-slots module (availableSlots, eventInterval, overlaps, busyWindow)."},
        "policy": {"description": "The com.clodhub/booking-policy module with `settings`, its BookingPolicySettings."},
        "catalogue": {"description": "A com.clodhub/shop-catalogue CatalogueQuery: item names, categories and prices."},
        "basket": {"description": "The com.clodhub/basket module (parseRequestedLines, totalMinutes) with `gapMinutes` and, optionally, `maximumLines`."},
        "money": {"description": "The com.clodhub/money module with `currency`, which equals the payments client's."},
        "bookingCalendar": {"description": "The shop's com.clodhub/opening-hours BookingCalendar; its timeZone is the shop's."},
        "activeSchedule": {"description": "() => Promise of the schedule in force, as com.clodhub/opening-hours ActiveSchedule.get gives it: {schedule, updatedAt}."},
        "leadDays": {**WHOLE, "description": "Whole days from today to the first bookable date (opening-hours' leadDays setting)."},
        "bufferMinutes": {**WHOLE, "description": "Free time between bookings at the shop (appointment-slots' bufferMinutes setting)."},
        "stepMinutes": {"type": "integer", "minimum": 1, "description": "Minutes between offered starts (appointment-slots' stepMinutes setting)."},
        "giftCards": {"description": "Optional: a com.clodhub/gift-cards service (usable, cardValue, consume, currency). Without it every gift card code is GIFT_CARD_INVALID."},
        "memberPricing": {"description": "Optional: a com.clodhub/member-pricing service (activeRule, resolveItemPrice). Without it every member code is MEMBER_CODE_INVALID."},
        "homeVisits": {"description": "Optional: the com.clodhub/home-visits module with `base` (the shop's Point), `eligibleSlugs` and `settings` (HomeVisitSettings). "
                                     "Without it a home visit is HOME_VISIT_INELIGIBLE."},
        "notify": {"description": "(event: ReservationEvent) => Promise: the application renders and sends the emails. A failure is logged and never undoes a booking."},
        "siteAddress": {"type": "string", "pattern": "^https?://[^/]+$", "description": "The site's origin, such as https://example.com, for the cancellation addresses."},
        "pathPrefix": {"description": "(language) => the path prefix of the site's pages in that language: \"\" for the default language, \"/en\" for another."},
        "ownerLanguage": {**LANGUAGE, "description": "The language of the owner's cancellation page; the catalogue's first language by default."},
        "labels": {"type": "object", "description": "EventLabels that replace the defaults, for the calendar event text."},
        "depositLabel": LOCAL_TEMPLATE,
        "now": {"description": "Returns the current Date."},
        "newToken": {"description": "Returns a new cancellation secret; crypto.randomUUID by default."}},
        "required": ["records", "payments", "calendar", "calendars", "hours", "slots", "policy", "catalogue", "basket", "money", "bookingCalendar",
                     "activeSchedule", "leadDays", "bufferMinutes", "stepMinutes", "notify", "siteAddress", "pathPrefix"],
        "additionalProperties": False},
    "ReserveRequest": {"type": "object", "properties": {
        "date": WALL_DATE, "time": WALL_TIME,
        "name": {"type": "string", "minLength": 1, "maxLength": 100}, "phone": {"type": "string", "minLength": 1, "maxLength": 40},
        "email": {"type": "string", "minLength": 3, "maxLength": 254}, "message": {"type": "string", "maxLength": 2000},
        "honeypot": {"description": "A hidden form field; any true value makes the request a bot's."},
        "items": {"type": "array", "minItems": 1, "description": "The basket lines as com.clodhub/basket parseRequestedLines reads them (item slug and minutes)."},
        "language": {**LANGUAGE, "description": "The page's language; the catalogue's first language when absent or not a code."},
        "isHomeVisit": BOOLEAN,
        "homeVisitAddress": {"description": "With isHomeVisit: street, city, postalCode, notes and lat, lng, as com.clodhub/home-visits parseAddress reads it."},
        "memberCode": {"type": "string", "description": "A member voucher code as typed."},
        "giftCardCode": {"type": "string", "description": "A gift card code as typed."}},
        "required": ["date", "time", "name", "phone", "email", "items"],
        "description": "The body of the booking form, as the source's POST /api/reserve took it (itemSlug for treatmentSlug, language for locale, "
                       "memberCode for specialPricingCode)."},
    "ReserveResult": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "ignored"}, "path": {"type": "string", "description": "The home page path to answer with."}},
         "required": ["ok", "kind", "path"], "description": "The honeypot was filled: nothing was stored."},
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "confirmed"}, "id": TEXT, "token": TEXT}, "required": ["ok", "kind", "id", "token"],
         "description": "No deposit was due: the booking is confirmed, its event made and the confirmed notice sent."},
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "checkout"}, "id": TEXT, "token": TEXT,
                                          "checkout": {"type": "object", "properties": {"id": TEXT, "url": TEXT}, "required": ["id", "url"]}},
         "required": ["ok", "kind", "id", "token", "checkout"], "description": "Send the customer to checkout.url to pay the deposit."},
        {"type": "object", "properties": {"ok": {"const": True}, "kind": {"const": "sheet"}, "id": TEXT, "token": TEXT, "sheet": ref("SheetPayment")},
         "required": ["ok", "kind", "id", "token", "sheet"], "description": "Present the app's payment sheet for the deposit."},
        fail([400, 409, 500], RESERVE_CODES)],
        "description": "id is the booking's and token the customer's secret (cancelToken), which together read it (find). SLOT_TAKEN is 409 and "
                       "CHECKOUT_FAILED 500; every other code is 400."},
    "PaymentChoice": {"oneOf": [
        {"type": "object", "properties": {
            "kind": {"const": "checkout"},
            "successUrl": {"type": "string", "description": "Where the customer goes after paying; {CHECKOUT_ID} is replaced by the checkout id."},
            "cancelUrl": {"type": "string", "description": "Where the customer goes on leaving the payment page."}},
         "required": ["kind", "successUrl", "cancelUrl"], "description": "The provider's checkout page, which ends at booking-policy's checkoutExpiry."},
        {"type": "object", "properties": {"kind": {"const": "sheet"}, "ephemeralKeyVersion": {"type": "string", "minLength": 1,
                                                                                               "description": "The app SDK's Stripe API version."}},
         "required": ["kind", "ephemeralKeyVersion"], "description": "An app's payment sheet (com.clodhub/payments createSheetPayment), which does not end."}],
        "description": "How the customer pays the deposit."},
    "SheetPayment": SHEET,
    "BookingView": {"type": "object", "properties": {
        "id": TEXT, "token": {"type": "string", "description": "The customer's secret (cancelToken)."},
        "status": {"enum": BOOKING_STATES, "description": "The stored status, or expired for a booking awaiting payment past paymentExpiresAt: a payment "
                                                          "that still arrives confirms it while the time is free, and is refunded otherwise."},
        "language": LANGUAGE, "date": WALL_DATE, "time": WALL_TIME, "timeZone": TEXT, "startsAt": DATE,
        "endsAt": {**DATE, "description": "startsAt plus minutes."}, "minutes": INTEGER, "items": {"type": "array", "items": ITEM}, "currency": CURRENCY,
        "total": MONEY, "calloutFee": MONEY, "deposit": MONEY, "balance": MONEY,
        "depositPaid": {"type": "boolean", "description": "A deposit was due and its payment arrived."},
        "homeVisit": {"oneOf": [HOME_VISIT, NULL]}, "memberCode": {"oneOf": [TEXT, NULL]}, "giftCardCode": {"oneOf": [TEXT, NULL]}, "giftCardValue": MONEY,
        "freeCancellationDeadline": DATE,
        "refundOnCancel": {"type": "boolean", "description": "The booking is confirmed and its customer cancelling now gets the deposit back."},
        "paymentExpiresAt": {"oneOf": [DATE, NULL], "description": "While the booking awaits payment, booking-policy's checkoutExpiry from createdAt; "
                                                                   "null otherwise."},
        "createdAt": DATE, "cancelledAt": {"oneOf": [DATE, NULL]}, "cancelledBy": {"oneOf": [{"enum": ["customer", "owner", "shop"]}, NULL]},
        "cancelReason": {"oneOf": [{"enum": CANCEL_REASONS}, NULL]}, "refundStatus": {"oneOf": [{"enum": REFUND_STATUSES}, NULL]}},
        "required": ["id", "token", "status", "language", "date", "time", "timeZone", "startsAt", "endsAt", "minutes", "items", "currency", "total",
                     "calloutFee", "deposit", "balance", "depositPaid", "homeVisit", "memberCode", "giftCardCode", "giftCardValue",
                     "freeCancellationDeadline", "refundOnCancel", "paymentExpiresAt", "createdAt", "cancelledAt", "cancelledBy", "cancelReason",
                     "refundStatus"],
        "additionalProperties": False, "description": "A booking as its customer's token shows it, with the booking policy's answers for now."},
    "QuoteRequest": {"type": "object", "properties": {
        "items": {"description": "The basket lines as com.clodhub/basket parseRequestedLines reads them."},
        "language": {**LANGUAGE, "description": "The item names' language; the catalogue's first language when absent or not one of its own."},
        "date": WALL_DATE, "time": WALL_TIME, "isHomeVisit": BOOLEAN,
        "point": {"type": "object", "properties": {"lat": {"type": "number"}, "lng": {"type": "number"}}, "description": "With isHomeVisit: the address's point."},
        "memberCode": {"type": "string"}, "giftCardCode": {"type": "string"}},
        "required": ["items"], "description": "A booking request before it is sent; the date and time only set freeCancellationDeadline."},
    "QuoteLine": QUOTE_LINE,
    "QuoteResult": {"oneOf": [
        {"type": "object", "properties": {
            "ok": {"const": True}, "lines": {"type": "array", "items": ref("QuoteLine")},
            "minutes": {"type": "integer", "description": "The whole length with the gaps between items (basket totalMinutes)."},
            "calloutFee": MONEY, "total": {**MONEY, "description": "The lines sold and the call-out fee."}, "deposit": MONEY, "balance": MONEY,
            "depositPercent": INTEGER,
            "member": {"enum": ["none", "applied", "invalid"], "description": "applied: an active member code priced the lines."},
            "giftCard": {"type": "object", "properties": {"status": {"enum": ["none", "applied", "invalid", "not_applicable"]}, "value": MONEY},
                         "required": ["status", "value"]},
            "homeVisit": {"type": "object", "properties": {"status": {"enum": ["none", "inside", "outside", "unavailable"]},
                                                           "distanceKm": {"oneOf": [{"type": "number"}, NULL]}}, "required": ["status", "distanceKm"],
                          "description": "unavailable: no home visits, no point, or items not offered at home or too short."},
            "freeCancellationDeadline": {"oneOf": [DATE, NULL], "description": "Null without a valid date and time."}},
         "required": ["ok", "lines", "minutes", "calloutFee", "total", "deposit", "balance", "depositPercent", "member", "giftCard", "homeVisit",
                      "freeCancellationDeadline"]},
        fail([400], ["MISSING_FIELDS"])],
        "description": "The price of a booking as reserve prices it: catalogue prices (through member pricing with an active member code), the "
                       "call-out fee within the area, the gift card's value (com.clodhub/gift-cards cardValue against the lines sold) and the deposit "
                       "(booking-policy's depositAndBalance). Unlike reserve, it takes neither the gift card's holds nor the calendars into account."},
    "ConfirmOutcome": {"oneOf": [
        {"type": "object", "properties": {"outcome": {"const": "confirmed"}}, "required": ["outcome"]},
        {"type": "object", "properties": {"outcome": {"const": "cancelled"}, "reason": {"enum": ["too_late", "slot_lost"]},
                                          "refund": {"enum": ["refunded", "failed"]}}, "required": ["outcome", "reason", "refund"]},
        {"type": "object", "properties": {"outcome": {"const": "ignored"},
                                          "reason": {"enum": ["not_reservation", "not_found", "not_awaiting_payment", "payment_mismatch", "already_handled"]}},
         "required": ["outcome", "reason"]}]},
    "CancelResult": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "refund": {"enum": ["none", "refunded", "not_eligible", "failed"]},
                                          "by": {"enum": ["customer", "owner"]}, "cardConsumed": BOOLEAN},
         "required": ["ok", "refund", "by", "cardConsumed"]},
        fail([400, 404], ["MISSING_TOKEN", "NOT_FOUND", "ALREADY_CANCELLED", "ALREADY_COMPLETED"])]},
    "CancelPreview": {"type": "object", "properties": {
        "items": {"type": "array", "items": {"type": "object", "properties": {"itemName": TEXT, "minutes": INTEGER}, "required": ["itemName", "minutes"]}},
        "date": WALL_DATE, "time": WALL_TIME, "timeZone": TEXT, "startsAt": DATE, "minutes": INTEGER, "clientName": TEXT,
        "status": {"enum": STATUSES}, "by": {"enum": ["customer", "owner"]},
        "refundEligible": {"type": "boolean", "description": "Cancelling now gives the deposit back."},
        "giftCardForfeited": {"type": "boolean", "description": "Cancelling now uses up the gift card's session."},
        "freeCancellationDeadline": DATE, "language": LANGUAGE,
        "deposit": {"oneOf": [MONEY, NULL], "description": "The deposit paid; null when none was."}, "currency": CURRENCY,
        "giftCardCode": {"oneOf": [TEXT, NULL]}, "homeVisit": BOOLEAN},
        "required": ["items", "date", "time", "timeZone", "startsAt", "minutes", "clientName", "status", "by", "refundEligible", "giftCardForfeited",
                     "freeCancellationDeadline", "language", "deposit", "currency", "giftCardCode", "homeVisit"],
        "description": "What the cancellation page shows to the holder of a token."},
    "ScheduleInfo": {"type": "object", "properties": {
        "id": TEXT, "hours": {"description": "The schedule's com.clodhub/opening-hours WeekHours."},
        "closedDays": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": 6}},
        "byAppointmentDays": {"type": "array", "items": {"type": "integer", "minimum": 0, "maximum": 6}},
        "updatedAt": {"oneOf": [DATE, NULL]}},
        "required": ["id", "hours", "closedDays", "byAppointmentDays", "updatedAt"], "additionalProperties": False},
    "AvailabilityQuery": {"type": "object", "properties": {
        "date": {"description": "YYYY-MM-DD, as the query string gives it."},
        "minutes": {"description": "The booking's length: a whole number, or its digits as text."},
        "travel": {"type": "boolean", "description": "A home visit: home-visits' travelMinutes is the buffer, as the source's 30."}},
        "required": ["date", "minutes"]},
    "AvailabilityResult": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "date": WALL_DATE, "minutes": INTEGER,
                                          "slots": {"type": "array", "items": {"type": "object", "properties": {"start": WALL_TIME, "end": WALL_TIME},
                                                                               "required": ["start", "end"]}}},
         "required": ["ok", "date", "minutes", "slots"], "description": "No slots on a closed day or when the calendars cannot be reached."},
        fail([400], ["INVALID_DURATION", "INVALID_DATE", "TOO_SOON"])]},
    "ReservationEvent": {"oneOf": [
        {"type": "object", "properties": {
            "type": {"const": "confirmed"}, "reservation": ref("Reservation"), "language": LANGUAGE, "deposit": MONEY, "balance": MONEY,
            "cancelUrl": {"type": "string", "description": "The customer's cancellation page."},
            "ownerCancelUrl": {"type": "string", "description": "The owner's cancellation page, for the owner's email only."},
            "freeCancellationDeadline": {**DATE, "description": "The last moment the customer may cancel and get the deposit back."}},
         "required": ["type", "reservation", "language", "deposit", "balance", "cancelUrl", "ownerCancelUrl", "freeCancellationDeadline"]},
        {"type": "object", "properties": {
            "type": {"const": "cancelled"}, "reservation": ref("Reservation"), "language": LANGUAGE, "by": {"enum": ["customer", "owner"]},
            "refund": {"enum": ["none", "refunded", "not_eligible", "failed"]}, "cardConsumed": BOOLEAN, "deposit": MONEY},
         "required": ["type", "reservation", "language", "by", "refund", "cardConsumed", "deposit"]},
        {"type": "object", "properties": {
            "type": {"const": "payment-cancelled"}, "reservation": ref("Reservation"), "language": LANGUAGE, "reason": {"enum": ["too_late", "slot_lost"]},
            "refund": {"enum": ["refunded", "failed"]}, "deposit": MONEY},
         "required": ["type", "reservation", "language", "reason", "refund", "deposit"]},
        {"type": "object", "properties": {
            "type": {"const": "refund-failed"}, "reservation": ref("Reservation"), "language": LANGUAGE,
            "reason": {"enum": ["too_late", "slot_lost", "business_cancel", "customer_cancel"]}, "deposit": MONEY, "error": TEXT},
         "required": ["type", "reservation", "language", "reason", "deposit"], "description": "For the owner: a refund to make by hand."}],
        "description": "What the application emails about. Every event carries the stored reservation (with both tokens) and its language."},
    "EventLabels": {"type": "object", "additionalProperties": {"type": "string"},
                    "description": "The words of the calendar event text, English by default (DEFAULT_LABELS): client, phone, email, notes, items, gap, "
                                   "totalDuration, minutes, more, homeVisitMark, homeVisit, address, instructions, calloutFee, travel, treatmentTime, "
                                   "memberCode, giftCard, deposit, balance, and language (for amounts). {minutes} and {count} are replaced."},
    "EventText": {"type": "object", "properties": {"summary": TEXT, "description": TEXT}, "required": ["summary", "description"], "additionalProperties": False},
    "Reservations": {"type": "object", "description": "The booking service over one store and its collaborators."},
}

errors = {
    "InvalidDeps": (-32030, "RangeError: a collaborator or value of ReservationsDeps is missing or wrong, or the money, payments and gift card "
                            "currencies differ"),
    "InvalidPayment": (-32031, "RangeError: reserve was given no payment choice (kind checkout with successUrl and cancelUrl, or kind sheet with "
                               "ephemeralKeyVersion), or bookingsByEmail an endsAfter that is not a Date"),
}

methods = [
    method("createReservations", "The booking service: it checks the collaborators it is given and keeps bookings in the records store.",
           [param("deps", ref("ReservationsDeps"))], ref("Reservations"), ("InvalidDeps",), result_name="reservations"),
    method("Reservations.ensureIndexes", "Creates the reservations collection's indexes: clientEmail, date and time, status, createdAt (newest first), "
           "checkoutId (sparse), and both cancellation tokens (unique, sparse).", [], NULL),
    method("Reservations.scheduleInfo", "The schedule in force for the booking page: its hours, closed days, days by appointment and when it was chosen.",
           [], ref("ScheduleInfo"), result_name="info"),
    method("Reservations.availability", "The starts a booking of this length can take on a date: INVALID_DURATION outside booking-policy's limits, "
           "INVALID_DATE when the date is not YYYY-MM-DD, TOO_SOON before the earliest bookable date; no slots on a closed day or when the calendars "
           "cannot be reached.", [param("query", ref("AvailabilityQuery"))], ref("AvailabilityResult")),
    method("Reservations.quote", "The price of a booking before it is asked for, as reserve prices it, in the request's language; MISSING_FIELDS "
           "when the lines cannot be read.", [param("input", ref("QuoteRequest"))], ref("QuoteResult"), result_name="quote"),
    method("Reservations.reserve", "Checks a booking request and books it: confirmed at once when no deposit is due, else the deposit's payment "
           "with metadata kind reservation and reservationId: a checkout that ends at booking-policy's checkoutExpiry from the booking's createdAt, "
           "or an app's sheet payment. A payment that cannot start cancels the booking (checkout_failed) and answers CHECKOUT_FAILED. The answer "
           "names the booking's id and the customer's token. A filled honeypot stores nothing. The address is kept in lower case. Prices come "
           "from the catalogue, through member pricing with a member code; a gift card must be usable and not held by more open bookings (confirmed, "
           "or awaiting payment for less than holdMinutes) than it has sessions left. The time is checked against the busy calendars just before "
           "the booking is stored (SLOT_TAKEN stores nothing); a calendar that cannot be reached lets it through. Store failures throw.",
           [param("input", ref("ReserveRequest")), param("payment", ref("PaymentChoice"))], ref("ReserveResult"), ("InvalidPayment",)),
    method("Reservations.find", "The booking with this id whose customer's token this is (not the owner's), as BookingView; null for any other id "
           "or token (text of 1 to 200 characters).", [param("id", ANY), param("token", ANY)], {"oneOf": [ref("BookingView"), NULL]},
           result_name="booking"),
    method("Reservations.bookingsByEmail", "The bookings made with an address (trimmed, in lower case), soonest first (by startsAt, then id), in "
           "every state, as BookingView; with endsAfter only those ending after it. Text that is not an address gives []. For a customer's "
           "wallet: the application confirms the address (com.clodhub/email-verification) first.",
           [param("email", ANY), param("options", {"type": "object", "properties": {"endsAfter": DATE}, "additionalProperties": False}, required=False)],
           {"type": "array", "items": ref("BookingView")}, ("InvalidPayment",), result_name="bookings"),
    method("Reservations.confirmPayment", "Settles a booking from its completed checkout (a com.clodhub/payments CheckoutSummary with metadata kind reservation): "
           "ignored unless the booking awaits payment and the checkout paid exactly its deposit in its currency. The lead time is checked again "
           "against the booking's createdAt and the time against the calendars; if either fails the booking is cancelled (too_late, slot_lost) and "
           "the deposit refunded with the idempotency key refund:<id>, else it is confirmed, its event made and the confirmed notice sent. "
           "A repeated or concurrent call settles a booking once.", [param("summary", {"description": "A com.clodhub/payments CheckoutSummary."})],
           ref("ConfirmOutcome"), result_name="outcome"),
    method("Reservations.preview", "What a cancellation token shows: null for an unknown token or a booking still awaiting payment.",
           [param("token", ANY)], {"oneOf": [ref("CancelPreview"), NULL]}, result_name="preview"),
    method("Reservations.cancel", "Cancels a confirmed booking by either token, once (the booking is claimed before anything else): the owner's token "
           "refunds the deposit in full, the customer's only before the free cancellation deadline; a late customer cancellation uses up the gift "
           "card's session; the calendar event is deleted and the cancelled notice sent.", [param("token", ANY)], ref("CancelResult")),
    method("Reservations.status", "The status of the booking a checkout paid for, for the success page: null for an unknown checkout.",
           [param("checkoutId", ANY)], {"oneOf": [{"type": "object", "properties": {"status": {"enum": STATUSES}, "cancelReason": {"enum": CANCEL_REASONS}},
                                                   "required": ["status"]}, NULL]}, result_name="status"),
    method("Reservations.eventText", "The calendar event's summary and description for a booking, in the labels' words (the deps' labels by default).",
           [param("reservation", ref("Reservation")), param("labels", ref("EventLabels"), required=False)], ref("EventText"), result_name="text"),
]

doc = document("com.clodhub/reservations", "The shop's bookings: availability from the calendars and opening hours, a booking request quoted, "
               "checked and priced (member prices, gift cards, home visits, deposits), the deposit paid through a checkout or an app's payment sheet, "
               "the booking read by its id and the customer's token or by the customer's address, and cancellation by the customer or the owner. "
               "Server only; every collaborator is passed in, and emails are the application's (notify).",
               {"server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "reservations.json")

DATE_VALUE = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
              "additionalProperties": False, "description": "A date, written as a records export writes dates."}
schema = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/reservation", "x-version": "1.0.0",
    "description": "One booking in the reservations collection, as a records export writes it: the document of a com.clodhub/records-line, dates as "
                   "{\"$date\": ISO text}.",
    "type": "object", "properties": reservation_properties(DATE_VALUE), "required": RESERVATION_REQUIRED, "additionalProperties": False,
    "x-clodhub-modules": {},
}
(CLASS / "reservation.schema.json").write_text(json.dumps(schema, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("wrote", CLASS / "reservations.json", CLASS / "reservation.schema.json")
