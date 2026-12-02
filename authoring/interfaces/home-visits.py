#!/usr/bin/env python3
"""Writes classes/home-visits-class/home-visits.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, MONEY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "home-visits-class"
BOTH = ("web", "server")
WHOLE = {"type": "integer", "minimum": 0}
LATITUDE = {"type": "number", "minimum": -90, "maximum": 90}
LONGITUDE = {"type": "number", "minimum": -180, "maximum": 180}
POLICY = "https://operations.osmfoundation.org/policies/nominatim/"

schemas = {
    "Point": {"type": "object", "properties": {"lat": LATITUDE, "lng": LONGITUDE}, "required": ["lat", "lng"], "description": "A point on the map in degrees."},
    "HomeAddress": {"type": "object", "properties": {
        "street": {"type": "string", "minLength": 1, "maxLength": 200}, "city": {"type": "string", "minLength": 1, "maxLength": 100},
        "postalCode": {"type": "string", "minLength": 1, "maxLength": 20}, "notes": {"type": "string", "maxLength": 1000, "description": "Directions for the visit."},
        "lat": LATITUDE, "lng": LONGITUDE},
        "required": ["street", "city", "postalCode", "notes", "lat", "lng"], "additionalProperties": False},
    "SearchAddress": {"type": "object", "properties": {"street": TEXT, "city": TEXT, "postalCode": TEXT}, "required": ["street", "city", "postalCode"]},
    "Line": {"type": "object", "properties": {"itemSlug": TEXT, "minutes": WHOLE}, "required": ["itemSlug", "minutes"], "description": "A basket line."},
    "EligibilityOptions": {"type": "object", "properties": {"minimumMinutes": WHOLE, "gapMinutes": WHOLE}, "required": ["minimumMinutes", "gapMinutes"]},
    "Eligibility": {"oneOf": [
        {"type": "object", "properties": {"status": {"const": "eligible"}}, "required": ["status"]},
        {"type": "object", "properties": {"status": {"const": "duration_shortfall"}, "totalMinutes": WHOLE}, "required": ["status", "totalMinutes"]},
        {"type": "object", "properties": {"status": {"const": "ineligible"}}, "required": ["status"]}]},
    "QuoteOptions": {"type": "object", "properties": {"radiusKm": {"type": "number", "minimum": 0}, "calloutFee": {**MONEY, "minimum": 0}, "travelMinutes": WHOLE},
                     "required": ["radiusKm", "calloutFee", "travelMinutes"]},
    "Quote": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}, "distanceKm": {"type": "number"}, "calloutFee": MONEY, "travelMinutes": WHOLE},
         "required": ["ok", "distanceKm", "calloutFee", "travelMinutes"]},
        {"type": "object", "properties": {"ok": {"const": False}, "code": {"const": "OUTSIDE_AREA"}, "distanceKm": {"type": "number"}},
         "required": ["ok", "code", "distanceKm"]}]},
    "GeocodeOptions": {"type": "object", "properties": {
        "endpoint": {"type": "string", "description": "The search address of a service with Nominatim's search API (format=json, limit, q; answers "
                                                      "[{lat, lon}] as text), chosen by the application's developer and kept in configuration so it can "
                                                      f"be switched without a new release. Using the public OpenStreetMap service is the developer's own "
                                                      f"decision under its usage policy ({POLICY}); there is no default."},
        "userAgent": {"type": "string", "pattern": "^[\\x20-\\x7E]{1,256}$", "description": "Names the application, such as "
                                                                                          "\"Example Shop bookings (https://example.com)\"."},
        "fetch": {"description": "The fetch function; the global fetch by default."}, "signal": {"description": "An AbortSignal."},
        "now": {"description": "Returns the current Date; for the spacing of requests."},
        "wait": {"description": "(milliseconds) => Promise that resolves after that time; a timer by default."}},
        "required": ["endpoint", "userAgent"]},
    "HomeVisitSettings": {"type": "object", "properties": {
        "radiusKm": {"type": "integer", "minimum": 1, "maximum": 1000, "default": 25},
        "calloutFee": {**MONEY, "minimum": 0, "maximum": 10000000, "default": 5000},
        "travelMinutes": {"type": "integer", "minimum": 0, "maximum": 240, "default": 30, "description": "Travel time before and after a visit."},
        "minimumMinutes": {"type": "integer", "minimum": 0, "maximum": 1440, "default": 60, "description": "The shortest basket done at home."},
        "gapMinutes": {"type": "integer", "minimum": 0, "maximum": 120, "default": 5, "description": "Minutes between the items of one visit."}},
        "required": ["radiusKm", "calloutFee", "travelMinutes", "minimumMinutes", "gapMinutes"], "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": ANY,
                    "description": "Settings as numbers or as the text clod renders into the settings template; a missing value, or one still "
                                   "in its {{name}} form, takes the default."},
}

errors = {
    "InvalidArgument": (-32060, "RangeError: a point outside the map, a number of minutes or an amount that is not a whole number at least 0, a "
                                "radius below 0, an endpoint that is not an http or https address, or a User-Agent that is not 1 to 256 printable "
                                "ASCII characters (programmer error)"),
    "InvalidSettings": (-32061, "RangeError: a setting outside its range"),
}

methods = [
    method("eligibility", "Whether a basket can be done at the customer's home: ineligible when it is empty or any line's item is not offered at "
           "home; a duration shortfall when the lines plus a gap between each two last less than minimumMinutes; else eligible.",
           [param("lines", {"type": "array", "items": ref("Line")}), param("eligibleSlugs", {"type": "array", "items": TEXT}),
            param("options", ref("EligibilityOptions"))], ref("Eligibility"), ("InvalidArgument",), tags=BOTH),
    method("distanceKm", "The great-circle distance between two points in kilometres (haversine, mean Earth radius 6371 km).",
           [param("a", ref("Point")), param("b", ref("Point"))], {"type": "number", "minimum": 0}, ("InvalidArgument",), tags=BOTH, result_name="km"),
    method("quote", "What a visit to the point costs and takes: the callout fee and the travel time when the point is within radiusKm of the base "
           "(exactly at the radius is within), else OUTSIDE_AREA with the distance.",
           [param("base", ref("Point")), param("point", ref("Point")), param("options", ref("QuoteOptions"))], ref("Quote"), ("InvalidArgument",),
           tags=BOTH),
    method("parseAddress", "The home address of a booking request: street, city and postal code present after trimming and within their lengths, "
           "notes optional, and a point on the map as numbers; null otherwise.",
           [param("raw", ANY)], {"oneOf": [ref("HomeAddress"), {"type": "null"}]}, tags=BOTH, result_name="address"),
    method("geocodeQuery", "The search text of an address: street, city and postal code, trimmed, the non-empty ones joined by \", \".",
           [param("address", ref("SearchAddress"))], TEXT, tags=BOTH, result_name="query"),
    method("geocode", "The map point of an address, asked of a Nominatim search service: one GET of endpoint with format=json, limit=1 and "
           "q=geocodeQuery(address), with the Accept and User-Agent headers; the first result's lat and lon as numbers. Null when the query is "
           "empty, the signal is aborted, nothing is found, or the service fails. Requests to one service start at least GEOCODE_SPACING_MS "
           f"(1000) apart in the process, the public service's limit of one request a second ({POLICY}); the site-wide limit holds when every "
           "lookup goes through one server process. Answers are reused for the same address in the process. Only street, city and postal code "
           "are sent.",
           [param("address", ref("SearchAddress")), param("options", ref("GeocodeOptions"))], {"oneOf": [ref("Point"), {"type": "null"}]},
           ("InvalidArgument",), tags=BOTH, result_name="point"),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take the "
           "defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("HomeVisitSettings"), ("InvalidSettings",), tags=BOTH,
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("HomeVisitSettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
]

doc = document("com.clodhub/home-visits", "Services at the customer's home: which baskets qualify, the distance from the shop and the callout fee and "
               "travel time within the service area, the home address of a booking request, and the address's map point from a Nominatim "
               "search service at one request a second.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors, version="1.1.0")
write(doc, CLASS / "home-visits.json")
print("wrote", CLASS / "home-visits.json")
