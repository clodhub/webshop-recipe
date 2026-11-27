#!/usr/bin/env python3
"""Writes classes/opening-hours-class/opening-hours.json and active-schedule.schema.json."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, INTEGER, LOCAL_TEXT, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "opening-hours-class"
BOTH = ("web", "server")
WALL_DATE = {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "A calendar date on the shop's wall clock, YYYY-MM-DD."}
WALL_TIME = {"type": "string", "pattern": "^\\d{2}:\\d{2}$", "description": "A time on the shop's wall clock, HH:MM from 00:00 to 23:59."}
ZONE = {"type": "string", "minLength": 1, "description": "An IANA time zone name, such as Europe/Madrid or Australia/Sydney."}
NOW = {"description": "A function returning the current Date; the clock by default."}
DAY = {"type": "integer", "minimum": 0, "maximum": 6, "description": "A day of the week: 0 Sunday to 6 Saturday."}

schemas = {
    "Window": {"type": "object", "properties": {
        "open": WALL_TIME,
        "close": {"type": "string", "pattern": "^(?:(?:[01]\\d|2[0-3]):[0-5]\\d|24:00)$", "description": "HH:MM after open; 24:00 is the end of the day."}},
        "required": ["open", "close"], "additionalProperties": False,
        "description": "One opening window of a day: bookings may start from open until before close."},
    "WeekHours": {"type": "object", "propertyNames": {"pattern": "^[0-6]$"}, "additionalProperties": {"type": "array", "items": ref("Window")},
                  "description": "Opening windows by day of the week, keys \"0\" (Sunday) to \"6\" (Saturday); a missing or empty day is "
                                 "closed. A day's windows are in order and do not overlap."},
    "Schedule": {"type": "object", "properties": {
        "id": {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,63}$"}, "name": {**LOCAL_TEXT, "description": "The schedule's name by language code."},
        "hours": ref("WeekHours"),
        "byAppointmentDays": {"type": "array", "items": DAY, "uniqueItems": True,
                              "description": "Closed days that are open by prior appointment, outside online booking."}},
        "required": ["id", "hours"], "additionalProperties": False, "description": "A named week of opening hours."},
    "BookingCalendar": {"type": "object", "properties": {
        "timeZone": ZONE, "schedules": {"type": "array", "items": ref("Schedule"), "minItems": 1},
        "defaultSchedule": {"type": "string", "description": "The id of the schedule in force when none is chosen."}},
        "required": ["timeZone", "schedules", "defaultSchedule"], "additionalProperties": False,
        "description": "The shop's time zone and its schedules, one of them in force at a time (summer and winter hours)."},
    "BookingCheck": {"oneOf": [
        {"type": "object", "properties": {"ok": {"const": True}}, "required": ["ok"]},
        {"type": "object", "properties": {"ok": {"const": False}, "code": {"enum": ["INVALID_FORMAT", "TOO_SOON", "CLOSED_DAY", "OUTSIDE_HOURS"]}},
         "required": ["ok", "code"]}],
        "description": "INVALID_FORMAT: not a YYYY-MM-DD date and an HH:MM time; TOO_SOON: before the earliest bookable date or not in the "
                       "future; CLOSED_DAY: no window that day; OUTSIDE_HOURS: the time is in no window."},
    "BookingOptions": {"type": "object", "properties": {"timeZone": ZONE, "leadDays": {"type": "integer", "minimum": 0}, "now": NOW},
                       "required": ["timeZone", "leadDays"], "additionalProperties": False},
    "DescribeOptions": {"type": "object", "properties": {
        "language": {"type": "string", "description": "A language code for the day names, such as en or es."},
        "byAppointment": {"type": "string", "description": "What days open by appointment show; without it they count as closed."},
        "closed": {"type": "string", "description": "What closed days show; without it they are left out."}},
        "required": ["language"], "additionalProperties": False},
    "OpeningHoursSettings": {"type": "object", "properties": {
        "leadDays": {"type": "integer", "minimum": 0, "maximum": 365, "default": 1,
                     "description": "Whole days between today and the first bookable date: 1 books from tomorrow, 0 from later today."}},
        "required": ["leadDays"], "additionalProperties": False},
    "RawSettings": {"type": "object", "properties": {"leadDays": ANY},
                    "description": "Settings as numbers or as the text clod renders into the settings template; a missing value, or one still "
                                   "in its {{name}} form, takes the default."},
    "ActiveScheduleDeps": {"type": "object", "properties": {
        "records": {"description": "A com.clodhub/records store (optional requirement); the choice is kept in its `settings` collection, document "
                                   "`activeSchedule` (the exported constants SETTINGS_COLLECTION and ACTIVE_SCHEDULE_ID), as "
                                   "com.clodhub/active-schedule. Without one the choice lives in this object only."},
        "calendar": ref("BookingCalendar"), "now": NOW,
        "onError": {"description": "Called with the error when the store cannot be read; console.error by default."}},
        "required": ["calendar"], "additionalProperties": False},
    "ActiveSchedule": {"type": "object", "description": "The schedule in force, kept in the records store when there is one."},
    "ActiveScheduleState": {"type": "object", "properties": {
        "schedule": ref("Schedule"), "updatedAt": {"oneOf": [DATE, {"type": "null"}], "description": "When it was chosen; null for the default."}},
        "required": ["schedule", "updatedAt"], "additionalProperties": False},
}

errors = {
    "InvalidArgument": (-32030, "RangeError: a date, time, time zone, language or number outside its form (programmer error)"),
    "InvalidSettings": (-32031, "RangeError: leadDays is not a whole number from 0 to 365"),
    "InvalidCalendar": (-32032, "RangeError: the booking calendar fails validateCalendar, or its default schedule is missing"),
}

methods = [
    method("isDate", "Whether the value is a calendar date in the form YYYY-MM-DD.", [param("text", ANY)], BOOLEAN, tags=BOTH),
    method("isTime", "Whether the value is a time of day from 00:00 to 23:59.", [param("text", ANY)], BOOLEAN, tags=BOTH),
    method("dayOfWeek", "The day of the week of a calendar date (0 Sunday to 6 Saturday); the same in every time zone.",
           [param("date", WALL_DATE)], DAY, ("InvalidArgument",), tags=BOTH, result_name="day"),
    method("addDays", "The date a whole number of days after (or, when negative, before) a date.",
           [param("date", WALL_DATE), param("days", INTEGER)], WALL_DATE, ("InvalidArgument",), tags=BOTH, result_name="date"),
    method("today", "Today's date on the zone's wall clock.", [param("timeZone", ZONE), param("now", NOW, required=False)], WALL_DATE,
           ("InvalidArgument",), tags=BOTH, result_name="date"),
    method("wallTime", "The time (HH:MM) an instant shows on the zone's wall clock.", [param("instant", DATE), param("timeZone", ZONE)],
           WALL_TIME, ("InvalidArgument",), tags=BOTH, result_name="time"),
    method("zonedInstant", "The instant a wall-clock date and time name in a zone, computed with Intl.DateTimeFormat for any IANA zone and "
           "correct on the days the clocks change. As RFC 5545 reads local times, a time skipped when the clocks go forward is read with "
           "the offset before the change (02:30 becomes 03:30) and a time that happens twice when they go back is its first occurrence. "
           "The time may be 24:00, the end of the day.",
           [param("date", WALL_DATE), param("time", {"type": "string", "pattern": "^\\d{2}:\\d{2}$"}), param("timeZone", ZONE)], DATE,
           ("InvalidArgument",), tags=BOTH, result_name="instant"),
    method("offsetOf", "The zone's UTC offset, such as +02:00, -03:00 or +05:30, at a wall-clock time of a date (noon by default).",
           [param("date", WALL_DATE), param("timeZone", ZONE), param("time", WALL_TIME, required=False)],
           {"type": "string", "pattern": "^[+-]\\d{2}:\\d{2}$"}, ("InvalidArgument",), tags=BOTH, result_name="offset"),
    method("validateCalendar", "Every problem with a booking calendar, as text naming where it is; an empty list when it is valid. Checks "
           "the time zone, unique schedule ids, the days and windows of each week, by-appointment days that have no windows, and the "
           "default schedule.", [param("value", ANY)], {"type": "array", "items": TEXT}, tags=BOTH, result_name="problems"),
    method("scheduleFor", "The schedule with this id, or the default schedule when the id is missing or unknown.",
           [param("calendar", ref("BookingCalendar")), param("id", {"type": ["string", "null"]}, required=False)], ref("Schedule"),
           ("InvalidCalendar",), tags=BOTH, result_name="schedule"),
    method("closedDays", "The days of the week with no opening window.", [param("hours", ref("WeekHours"))], {"type": "array", "items": DAY},
           tags=BOTH, result_name="days"),
    method("windowsOn", "The opening windows of a date.", [param("hours", ref("WeekHours")), param("date", WALL_DATE)],
           {"type": "array", "items": ref("Window")}, ("InvalidArgument",), tags=BOTH, result_name="windows"),
    method("earliestBookableDate", "Today on the zone's wall clock plus the lead days.",
           [param("timeZone", ZONE), param("leadDays", {"type": "integer", "minimum": 0}), param("now", NOW, required=False)], WALL_DATE,
           ("InvalidArgument",), tags=BOTH, result_name="date"),
    method("firstBookableDate", "The first date with an opening window from the earliest bookable date, looking a week ahead; the earliest "
           "bookable date when the whole week is closed.",
           [param("hours", ref("WeekHours")), param("timeZone", ZONE), param("leadDays", {"type": "integer", "minimum": 0}),
            param("now", NOW, required=False)], WALL_DATE, ("InvalidArgument",), tags=BOTH, result_name="date"),
    method("checkBooking", "Whether a booking may start at a date and time, checked in this order: the form of both, the earliest bookable "
           "date (and, with no lead days, a start still to come), an open day, a window that holds the start time (open <= time < close).",
           [param("date", ANY), param("time", ANY), param("hours", ref("WeekHours")), param("options", ref("BookingOptions"))],
           ref("BookingCheck"), ("InvalidArgument",), tags=BOTH, result_name="check"),
    method("openingHoursSpecification", "The schema.org openingHours texts of a week, Monday first: days in a row with the same windows "
           "share a day range, one text per window (\"Tu-Fr 09:30-13:30\", \"Tu-Fr 16:00-19:30\", \"Sa 09:00-14:00\").",
           [param("hours", ref("WeekHours"))], {"type": "array", "items": TEXT}, tags=BOTH, result_name="openingHours"),
    method("describeHours", "The opening hours in words, Monday first, with the language's short day names: days with the same windows share "
           "an entry, three or more days in a row become a range, entries are joined by \" | \" (\"Tue\u2013Fri: 09:30\u201313:30, "
           "16:00\u201319:30 | Sat: 09:00\u201314:00\"). Days open by appointment show `byAppointment`, closed days show `closed`, and days "
           "without such a text are left out. French puts a no-break space before the colon.",
           [param("schedule", ref("Schedule")), param("options", ref("DescribeOptions"))], TEXT, ("InvalidArgument",), tags=BOTH,
           result_name="text"),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take the "
           "defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("OpeningHoursSettings"), ("InvalidSettings",), tags=BOTH,
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("OpeningHoursSettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
    method("createActiveSchedule", "Which schedule of the calendar is in force. With a records store the choice is kept in the settings "
           "collection, so every server process sees it; without one it is kept by the returned object. A missing, unknown or unreadable "
           "choice gives the default schedule.",
           [param("deps", ref("ActiveScheduleDeps"))], ref("ActiveSchedule"), ("InvalidCalendar",), result_name="activeSchedule"),
    method("ActiveSchedule.get", "The schedule in force and when it was chosen.", [], ref("ActiveScheduleState"), result_name="state"),
    method("ActiveSchedule.set", "Puts a schedule of the calendar in force; an id the calendar does not have is UNKNOWN_SCHEDULE. Errors of "
           "the store are thrown.", [param("id", ANY)],
           {"oneOf": [{"type": "object", "properties": {"ok": {"const": True}, "id": TEXT, "updatedAt": DATE}, "required": ["ok", "id", "updatedAt"]},
                      {"type": "object", "properties": {"ok": {"const": False}, "code": {"const": "UNKNOWN_SCHEDULE"}}, "required": ["ok", "code"]}]}),
]

doc = document("com.clodhub/opening-hours", "A shop's weekly opening hours in its own time zone: named schedules, the schedule in force, which dates "
               "and times can be booked, the wall-clock arithmetic every booking component shares (any IANA zone, correct across daylight "
               "saving changes, with Intl.DateTimeFormat only), and the hours as schema.org texts and in words.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "opening-hours.json")

INSTANT = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
           "additionalProperties": False, "description": "A date as com.clodhub/records exports it."}
active = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/active-schedule", "x-version": "1.0.0",
    "description": "The document of the records `settings` collection that names the schedule in force, as com.clodhub/records exports it.",
    "type": "object",
    "properties": {
        "_id": {"const": "activeSchedule"},
        "value": {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,63}$", "description": "The id of a schedule of the booking calendar."},
        "updatedAt": INSTANT,
    },
    "required": ["_id", "value", "updatedAt"],
    "additionalProperties": False,
    "x-clodhub-modules": {},
}
(CLASS / "active-schedule.schema.json").write_text(json.dumps(active, indent=2) + "\n", encoding="utf-8")
print("wrote", CLASS / "opening-hours.json", CLASS / "active-schedule.schema.json")
