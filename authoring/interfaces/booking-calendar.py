#!/usr/bin/env python3
"""Writes classes/booking-calendar-class/booking-calendar.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "booking-calendar-class"
ALL = ("web", "swift", "kotlin")
NATIVE = ("swift", "kotlin")
MONTH = {"type": "string", "pattern": "^[0-9]{4}-(0[1-9]|1[0-2])$", "description": "YYYY-MM from 1900 on the business's clock."}
DATE = {"type": "string", "format": "date", "description": "YYYY-MM-DD from 1900 on the business's clock."}
WEEKDAY = {"type": "integer", "minimum": 0, "maximum": 6, "description": "0 Sunday to 6 Saturday, as opening-hours numbers them."}
VIEW = {"description": "A view: a React element on the web, a SwiftUI view, a Compose function."}

schemas = {
    "DayStatus": {"enum": ["bookable", "closed", "by_appointment", "too_soon", "too_short"],
                  "description": "The day statuses the server gives. Swift BookingDayStatus (rawValue the code); Kotlin BookingDayStatus (code)."},
    "MonthGrid": {"type": "object", "description": "Swift BookingMonthGrid; Kotlin BookingMonthGrid.", "properties": {
        "month": MONTH, "firstWeekday": WEEKDAY, "weekdays": {"type": "array", "items": WEEKDAY, "minItems": 7, "maxItems": 7, "description": "Each column's weekday."},
        "weeks": {"type": "array", "minItems": 4, "maxItems": 6, "items": {"type": "array", "minItems": 7, "maxItems": 7,
                                                                            "items": {"oneOf": [DATE, {"type": "null"}]}},
                  "description": "Seven cells a week: a date, or null outside the month."}},
        "required": ["month", "firstWeekday", "weekdays", "weeks"], "additionalProperties": False},
    "CalendarDay": {"type": "object", "description": "What one cell shows. Swift BookingCalendarDay; Kotlin BookingCalendarDay.", "properties": {
        "date": DATE, "day": {"type": "integer", "minimum": 1, "maximum": 31},
        "status": {"oneOf": [ref("DayStatus"), {"type": "null"}], "description": "From the server; null when it gave none."},
        "booked": {"type": "boolean", "description": "The customer has a booking that day."}, "selected": {"type": "boolean"},
        "selectable": {"type": "boolean", "description": "A bookable day or a booked one."}},
        "required": ["date", "day", "status", "booked", "selected", "selectable"], "additionalProperties": False},
    "CalendarLabels": {"type": "object", "description": "Texts in the customer's language, read after a day's date. Swift BookingCalendarLabels; Kotlin "
                                                        "BookingCalendarLabels.",
                       "properties": {name: TEXT for name in ("bookable", "closed", "byAppointment", "tooSoon", "tooShort", "booked", "previousMonth", "nextMonth")},
                       "required": ["bookable", "closed", "byAppointment", "tooSoon", "tooShort", "booked", "previousMonth", "nextMonth"], "additionalProperties": False},
    "CalendarStyle": {"type": "object", "description": "The application's look: colours (CSS colours on the web, SwiftUI Color, Compose Color) and the corner "
                                                       "radius (pixels, points, dp). Web {colors: {...}, corner}; Swift BookingCalendarStyle and Kotlin "
                                                       "BookingCalendarStyle with the colours as fields.",
                      "properties": {"colors": {"type": "object", "properties": {name: TEXT for name in ("text", "muted", "accent", "onAccent", "border", "surface", "booked")},
                                                "required": ["text", "muted", "accent", "onAccent", "border", "surface", "booked"]},
                                     "corner": {"type": "number", "minimum": 0}},
                      "required": ["colors", "corner"]},
    "MonthViewProps": {"type": "object", "properties": {
        "grid": ref("MonthGrid"), "language": {"type": "string", "description": "Web: a BCP 47 language; Swift and Kotlin take a Locale."},
        "statuses": {"type": "object", "additionalProperties": ref("DayStatus"), "description": "By date; days without one are shown plain."},
        "booked": {"type": "array", "items": DATE}, "selected": {"oneOf": [DATE, {"type": "null"}]},
        "months": {"type": "array", "items": MONTH, "description": "The months the arrows move between (bookingMonths); none hides the arrows."},
        "style": ref("CalendarStyle"), "labels": ref("CalendarLabels"),
        "onSelect": {"description": "Function (date) called when a selectable day is chosen."},
        "onMonth": {"description": "Function (month) called by the arrows."}},
        "required": ["grid", "language", "style", "labels", "onSelect"]},
    "TimesViewProps": {"type": "object", "properties": {
        "times": {"type": "array", "items": {"type": "string", "pattern": "^[0-2][0-9]:[0-5][0-9]$"}, "description": "HH:MM, from the server."},
        "selected": {"oneOf": [TEXT, {"type": "null"}]}, "label": {"type": "string", "description": "What the group is called, for screen readers."},
        "columns": {"type": "integer", "minimum": 1, "maximum": 8, "default": 3}, "style": ref("CalendarStyle"),
        "onSelect": {"description": "Function (time) called when a time is chosen."}},
        "required": ["times", "label", "style", "onSelect"]},
}

errors = {
    "InvalidValue": (-32090, "RangeError (Swift: precondition failure; Kotlin: IllegalArgumentException): a month or date that is not a real one from 1900, "
                             "a weekday outside 0 to 6, a count outside 1 to 36, a shift past 9999, columns outside 1 to 8 or an unknown day status "
                             "(programmer error)"),
}

methods = [
    method("monthGrid", "The month's weeks starting on firstWeekday: leading and trailing cells outside the month are null; four to six weeks. Swift "
           "monthGrid(month:firstWeekday:); Kotlin monthGrid(month, firstWeekday).", [param("month", MONTH), param("firstWeekday", WEEKDAY)],
           ref("MonthGrid"), ("InvalidValue",), tags=ALL, result_name="grid"),
    method("shiftMonth", "The month delta months after (negative: before) month, within 1900 to 9999. Swift shiftMonth(_:by:).",
           [param("month", MONTH), param("delta", {"type": "integer"})], MONTH, ("InvalidValue",), tags=ALL, result_name="month"),
    method("bookingMonths", "The months a booking may reach: the month of the earliest bookable date and those "
           "after it, count in all (1 to 36). Swift bookingMonths(earliestDate:count:).",
           [param("earliestDate", DATE), param("count", {"type": "integer", "minimum": 1, "maximum": 36})], {"type": "array", "items": MONTH},
           ("InvalidValue",), tags=ALL, result_name="months"),
    method("monthDays", "What each cell of the grid shows: the status from the server, the customer's bookings, the selected day, and whether the day "
           "may be chosen (bookable or booked). Swift monthDays(_:statuses:booked:selected:) with a Set of booked dates.",
           [param("grid", ref("MonthGrid")), param("statuses", {"type": "object", "additionalProperties": ref("DayStatus")}, required=False),
            param("booked", {"type": "array", "items": DATE}, required=False), param("selected", {"oneOf": [DATE, {"type": "null"}]}, required=False)],
           {"type": "array", "items": {"type": "array", "items": {"oneOf": [ref("CalendarDay"), {"type": "null"}]}}}, ("InvalidValue",), tags=ALL,
           result_name="weeks"),
    method("spokenDate", "The full date as a screen reader says it, from the platform's own locale data (Intl, DateFormatter, java.time). Swift "
           "spokenDate(_:locale:); Kotlin spokenDate(date, locale).", [param("date", DATE), param("language", TEXT)], TEXT, tags=ALL, result_name="text"),
    method("monthTitle", "The month's name and year in the language. Swift monthTitle(_:locale:); Kotlin monthTitle(month, locale).",
           [param("month", MONTH), param("language", TEXT)], TEXT, tags=ALL, result_name="text"),
    method("dayLabel", "What a screen reader says for a day: the full date, the status's label and, for a booked day, the booked label, joined by commas. "
           "Swift dayLabel(_:locale:labels:); Kotlin dayLabel(day, locale, labels).",
           [param("day", ref("CalendarDay")), param("language", TEXT), param("labels", ref("CalendarLabels"))], TEXT, tags=ALL, result_name="text"),
    method("weekdayNames", "Web: the seven weekday names, 0 Sunday to 6 Saturday, long, short or narrow.",
           [param("language", TEXT), param("width", {"enum": ["long", "short", "narrow"]})], {"type": "array", "items": TEXT}, tags=("web",),
           result_name="names"),
    method("weekdayName", "Kotlin: one weekday's name (java.time.format.TextStyle, short by default).",
           [param("weekday", WEEKDAY), param("locale", TEXT), param("style", TEXT, required=False)], TEXT, tags=("kotlin",), result_name="name"),
    method("createBookingCalendarViews", "Web: the React components {MonthView, TimesView} made with the application's createElement, so the "
           "component imports no package: const views = createBookingCalendarViews(React.createElement). Inline styles only.",
           [param("createElement", {"description": "React.createElement or a function of the same shape."})],
           {"type": "object", "properties": {"MonthView": {"description": "Function component (MonthViewProps)."},
                                             "TimesView": {"description": "Function component (TimesViewProps)."}}}, tags=("web",), result_name="views"),
    method("BookingMonthView", "The month: its title with arrows between months, the weekday names (read as full names), and a button per day at least "
           "44 points (web, Apple) or 48 dp (Android) high with the day's spoken label; bookable days are outlined, booked days filled with the booked "
           "colour, the chosen day with the accent, closed days struck through, and only selectable days answer. Web MonthView inside a role grid of "
           "rows and gridcells; Swift BookingMonthView(grid:locale:statuses:booked:selected:months:style:labels:onSelect:onMonth:), whose days take the "
           "focus on Apple TV and grow when focused; Kotlin @Composable BookingMonthView(grid, locale, style, labels, onSelect, modifier, statuses, "
           "booked, selected, months, onMonth) with TalkBack descriptions, roles and selected states.",
           [param("props", ref("MonthViewProps"))], VIEW, ("InvalidValue",), tags=NATIVE, result_name="view"),
    method("BookingTimesView", "The free times of a day in a grid of columns (3 by default), the chosen one filled. Web TimesView in a labelled group "
           "of pressed buttons; Swift BookingTimesView(times:selected:label:columns:style:onSelect:); Kotlin @Composable BookingTimesView(times, label, "
           "style, onSelect, modifier, selected, columns).", [param("props", ref("TimesViewProps"))], VIEW, ("InvalidValue",), tags=NATIVE,
           result_name="view"),
]

doc = document("com.clodhub/booking-calendar", "The booking calendar: the month with its open days, then the free times of a day, and the customer's "
               "own bookings by month. The month grid and the day states are written the same way in TypeScript, Swift and Kotlin (checked against "
               "one set of fixtures); the views are React (web and Windows), SwiftUI (iPhone, iPad, Mac and Apple TV, with focus) and Compose "
               "(Android), styled by the colours and corner the application passes in and read by VoiceOver and TalkBack with full dates. The "
               "application fills them from its server's answers.",
               {"web": "web/index.ts", "apple": "apple/Sources", "android": "android/src/main/java"}, methods, schemas, errors)
write(doc, CLASS / "booking-calendar.json")
print("wrote", CLASS / "booking-calendar.json")
