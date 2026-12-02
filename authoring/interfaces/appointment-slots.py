#!/usr/bin/env python3
"""Writes classes/appointment-slots-class/appointment-slots.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "appointment-slots-class"
BOTH = ("web", "server")
WALL_DATE = {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$", "description": "A calendar date on the shop's wall clock, YYYY-MM-DD."}
WALL_TIME = {"type": "string", "pattern": "^\\d{2}:\\d{2}$", "description": "A time on the shop's wall clock, HH:MM."}
ZONE = {"type": "string", "minLength": 1, "description": "An IANA time zone name, such as Europe/Madrid."}
MINUTES = {"type": "integer", "minimum": 0}

schemas = {
    "Window": {"type": "object", "properties": {"open": WALL_TIME, "close": WALL_TIME}, "required": ["open", "close"], "additionalProperties": False,
               "description": "An opening window of the day, as com.clodhub/opening-hours gives it (windowsOn); close may be 24:00."},
    "Busy": {"type": "object", "properties": {
        "start": {"type": ["string", "null"], "description": "An instant as text, such as 2026-03-02T10:00:00Z."},
        "end": {"type": ["string", "null"], "description": "An instant as text."}},
        "description": "A busy period as a calendar returns it (com.clodhub/calendar busy). A block missing a start or an end, or with an instant "
                       "that cannot be read, is not busy."},
    "Slot": {"type": "object", "properties": {"start": WALL_TIME, "end": WALL_TIME}, "required": ["start", "end"], "additionalProperties": False,
             "description": "A bookable start and the end of the booking on the wall clock. On the night the clocks go back, a time in the "
                            "repeated hour may start two slots; it names the first."},
    "OpeningHoursModule": {"type": "object", "description": "The com.clodhub/opening-hours module (its web or server entry), passed in: these "
                                                          "functions use its zonedInstant and wallTime."},
    "SlotRequest": {"type": "object", "properties": {
        "date": WALL_DATE, "windows": {"type": "array", "items": ref("Window"), "description": "The day's windows in order; none gives no slots."},
        "timeZone": ZONE, "durationMinutes": {"type": "integer", "minimum": 1, "description": "The whole booking, gaps between services included."},
        "bufferMinutes": {**MINUTES, "description": "Free time a slot needs before the next busy block and that a busy block keeps after "
                                                    "it; the bufferMinutes setting by default (10; the source used 30 for home visits)."},
        "stepMinutes": {"type": "integer", "minimum": 1, "description": "Minutes between candidate starts; the stepMinutes setting by default (30)."},
        "busy": {"type": "array", "items": ref("Busy")}},
        "required": ["date", "windows", "timeZone", "durationMinutes", "busy"], "additionalProperties": False},
    "IntervalRequest": {"type": "object", "properties": {
        "date": WALL_DATE, "time": WALL_TIME, "timeZone": ZONE, "durationMinutes": {"type": "integer", "minimum": 1},
        "travelMinutes": {**MINUTES, "default": 0, "description": "Travel time added before and after, for a visit away from the shop."}},
        "required": ["date", "time", "timeZone", "durationMinutes"], "additionalProperties": False},
    "Interval": {"type": "object", "properties": {"start": DATE, "end": DATE}, "required": ["start", "end"], "additionalProperties": False},
    "Range": {"type": "object", "properties": {"from": DATE, "to": DATE}, "required": ["from", "to"], "additionalProperties": False},
    "AppointmentSlotsSettings": {"type": "object", "properties": {
        "stepMinutes": {"type": "integer", "minimum": 5, "maximum": 240, "default": 30},
        "bufferMinutes": {"type": "integer", "minimum": 0, "maximum": 240, "default": 10}},
        "required": ["stepMinutes", "bufferMinutes"], "additionalProperties": False},
    "RawSettings": {"type": "object", "properties": {"stepMinutes": ANY, "bufferMinutes": ANY},
                    "description": "Settings as numbers or as the text clod renders into the settings template; a missing value, or one still "
                                   "in its {{name}} form, takes the default."},
}

errors = {
    "InvalidArgument": (-32040, "RangeError: a duration, buffer, step or travel time that is not a whole number in range, or a date, time or "
                                "time zone outside its form (programmer error)"),
    "InvalidSettings": (-32041, "RangeError: stepMinutes is not a whole number from 5 to 240, or bufferMinutes from 0 to 240"),
}

methods = [
    method("availableSlots", "The slots in which a booking fits each window, in order. Candidates start at the window's opening and follow "
           "every stepMinutes. Busy blocks are taken by start time: before a block, a candidate is offered when the booking plus the buffer "
           "ends by the block's start (and the booking ends by the window's close); a block then moves the next candidate to its end plus "
           "the buffer, off the step grid when that is where it ends. After the last block a candidate needs only to end by the close. "
           "Each window's opening and close are read in its own offset, so daylight saving days are right.",
           [param("hours", ref("OpeningHoursModule")), param("request", ref("SlotRequest"))], {"type": "array", "items": ref("Slot")},
           ("InvalidArgument",), tags=BOTH, result_name="slots"),
    method("eventInterval", "The instants a booking occupies: from its wall-clock start for its duration, widened by travelMinutes on both "
           "sides (the source's home visits: 30).",
           [param("hours", ref("OpeningHoursModule")), param("request", ref("IntervalRequest"))], ref("Interval"), ("InvalidArgument",),
           tags=BOTH, result_name="interval"),
    method("overlaps", "Whether the interval meets a busy block: a block counts when it starts before the end and ends after the start, so "
           "touching edges do not overlap. Blocks missing a start or an end are not busy.",
           [param("start", DATE), param("end", DATE), param("busy", {"type": "array", "items": ref("Busy")})], BOOLEAN, tags=BOTH,
           result_name="overlaps"),
    method("busyWindow", "The range to ask a calendar for busy blocks on a date: from the first window's opening to the last window's close; "
           "null when there are no windows.",
           [param("hours", ref("OpeningHoursModule")), param("date", WALL_DATE), param("windows", {"type": "array", "items": ref("Window")}),
            param("timeZone", ZONE)], {"oneOf": [ref("Range"), {"type": "null"}]}, ("InvalidArgument",), tags=BOTH, result_name="range"),
    method("settingsFrom", "Converts and checks settings given as numbers or as rendered template text; unset and unrendered values take the "
           "defaults (DEFAULT_SETTINGS).", [param("raw", ref("RawSettings"))], ref("AppointmentSlotsSettings"), ("InvalidSettings",),
           tags=BOTH, result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("AppointmentSlotsSettings"),
           ("InvalidSettings",), tags=BOTH, result_name="settings"),
]

doc = document("com.clodhub/appointment-slots", "The free start times of a day for a booking of a given length, from the day's opening windows and the "
               "busy blocks of the shop's calendars, with a buffer after each booking and a fixed step between starts; the instants a "
               "booking occupies, its re-check against busy blocks, and the range to ask calendars for. Takes the com.clodhub/opening-hours module "
               "as an argument for the wall-clock arithmetic.",
               {"web": "web/index.ts", "server": "server/index.ts"}, methods, schemas, errors, version="1.1.0")
write(doc, CLASS / "appointment-slots.json")
print("wrote", CLASS / "appointment-slots.json")
