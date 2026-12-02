#!/usr/bin/env python3
"""Writes classes/calendar-class/calendar.json (the contract of records-calendar and google-calendar) and
classes/calendar-class/calendar-event.schema.json (the event documents both keep in a records store)."""
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import BOOLEAN, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "calendar-class"

INSTANT = {"type": "string", "format": "date-time", "description": "An instant as ISO 8601 text in UTC, as Date.toISOString writes it."}
NAME = {"type": "string", "minLength": 1,
        "description": "A calendar the owner names: any text for records-calendar (such as bookings), the calendar's id for google-calendar. "
                       "A name that is empty or not text counts as not configured."}
TIME_ZONE = {"type": "string", "minLength": 1, "description": "An IANA time zone name, such as Europe/Madrid: the shop's wall clock for the event."}
NULL = {"type": "null"}

schemas = {
    "BusyBlock": {"type": "object", "properties": {"start": INSTANT, "end": INSTANT}, "required": ["start", "end"], "additionalProperties": False,
                  "description": "A time when one of the calendars is busy, cut to the queried range, so start is before end and both lie within it."},
    "BusyQuery": {"type": "object", "properties": {
        "calendars": {"type": "array", "items": NAME,
                      "description": "The calendars to look at. Names that are empty or not text are left out with a warning in the log."},
        "from": {**DATE, "description": "The start of the range (a JavaScript Date)."},
        "to": {**DATE, "description": "The end of the range (a JavaScript Date), after from."}},
        "required": ["calendars", "from", "to"], "additionalProperties": False},
    "NewEvent": {"type": "object", "properties": {
        "calendar": NAME,
        "start": {**DATE, "description": "When the event starts (a JavaScript Date)."},
        "end": {**DATE, "description": "When the event ends (a JavaScript Date), after start."},
        "summary": {"type": "string", "description": "The event's title, such as the service and the client's name."},
        "description": {"type": "string", "description": "The event's details as plain text; lines are separated by newlines."},
        "timeZone": TIME_ZONE},
        "required": ["calendar", "start", "end", "summary", "description", "timeZone"], "additionalProperties": False},
    "CreatedEvent": {"type": "object", "properties": {
        "id": {"type": "string", "minLength": 1, "description": "The event's id on its calendar; deleteEvent takes it."},
        "link": {"type": ["string", "null"], "description": "Where the owner opens the event (Google Calendar's event page); null when there is none."},
        "calendar": NAME},
        "required": ["id", "link", "calendar"], "additionalProperties": False},
    "EventReference": {"type": "object", "properties": {"calendar": NAME, "id": {"type": "string", "minLength": 1}},
                       "required": ["calendar", "id"], "additionalProperties": False,
                       "description": "An event as createEvent returned it: its calendar and id."},
    "CreateOptions": {"type": "object", "properties": {
        "env": {"type": "object", "additionalProperties": {"type": "string"},
                "description": "Environment variables to read the service account from (google-calendar); the server's environment by default."},
        "settings": {"type": "object", "description": "Settings that replace the installed ones."},
        "fetch": {"description": "The fetch function for provider requests (google-calendar); the global fetch by default."},
        "records": {"description": "A com.clodhub/records store (an object with collection(name)). Every implementation keeps its events there as "
                                   "com.clodhub/calendar-event documents in the collection its collection setting names: records-calendar keeps the "
                                   "events themselves; google-calendar keeps a copy of each event it creates and removes the copy when it "
                                   "deletes the event, and never reads the copies for busy times. Without a store records-calendar keeps "
                                   "the events in the process and google-calendar keeps no copies. Not used in simulated mode."},
        "now": {"description": "A function returning the current Date."},
        "simulate": {"type": "boolean", "default": False,
                     "description": "Keep events in the server process instead: no store, account or network. Every simulated calendar "
                                    "with the same settings in one process shares them. For local use and checks."}},
        "additionalProperties": False},
    "Calendar": {"type": "object", "properties": {
        "kind": {"type": "string", "minLength": 1, "description": "Which implementation: records or google."}},
        "required": ["kind"],
        "description": "A calendar client. Its operations fail open: when the calendars cannot be reached they log the failure and give null "
                       "or false instead of throwing, and callers decide (a booking goes ahead when busy is null)."},
}

errors = {
    "InvalidArgument": (-32020, "RangeError: an argument outside its documented shape: not an object, a calendar list that is not a list, "
                                "a Date that is not valid, an end that is not after its start, text that is not text, an unknown time zone"),
    "InvalidSettings": (-32021, "RangeError: a setting outside its grammar, or a records option that is not a store"),
}

methods = [
    method("createCalendar",
           "A calendar with the installed settings (or `options.settings`). records-calendar keeps the events in the records store it is given, "
           "or in the server process without one; google-calendar calls the Google Calendar API with the service account the environment names "
           "and keeps a copy of its events in the records store when it is given one. With `simulate` true every implementation keeps the "
           "events in the process and uses no store.",
           [param("options", ref("CreateOptions"), required=False)], ref("Calendar"), ("InvalidSettings",), result_name="calendar"),
    method("Calendar.busy",
           "The busy times of the calendars within the range, cut to it, sorted by start then end; an event that only touches the range "
           "(ends at from or starts at to) is not in it. An empty calendar list gives []. Null when the calendars cannot be reached, the "
           "implementation has no account configured, or no calendar in the list has a name; the failure is logged. A calendar the provider "
           "reports an error for counts as free and the error is logged.",
           [param("query", ref("BusyQuery"))], {"oneOf": [{"type": "array", "items": ref("BusyBlock")}, NULL]}, ("InvalidArgument",),
           result_name="blocks"),
    method("Calendar.createEvent",
           "Adds an event to a calendar; it is busy from start to end from then on. Null when the calendar has no name, the implementation "
           "has no account configured, or the calendar cannot be reached; the failure is logged.",
           [param("event", ref("NewEvent"))], {"oneOf": [ref("CreatedEvent"), NULL]}, ("InvalidArgument",), result_name="created"),
    method("Calendar.deleteEvent",
           "Removes an event; true when it was removed. False when there is no such event on that calendar (an unknown id, another calendar's "
           "event, an event already removed), and when the calendar cannot be reached (logged).",
           [param("event", ref("EventReference"))], BOOLEAN, ("InvalidArgument",), result_name="deleted"),
    method("Calendar.ics",
           "Present only on implementations that keep the events themselves (records-calendar; Google Calendar has its own secret iCal "
           "address): one calendar's events that overlap the range as iCalendar text (RFC 5545), for the owner to subscribe to from any "
           "calendar application. Lines end with CRLF and are folded at 75 octets, times are UTC, text is escaped, each event's UID is its id. "
           "Null when the calendar has no name or the events cannot be read (logged).",
           [param("calendar", NAME), param("from", DATE), param("to", DATE)], {"oneOf": [TEXT, NULL]}, ("InvalidArgument",), result_name="text"),
]

doc = document("com.clodhub/calendar", "Events on calendars the owner names, the busy times of those calendars, and deletion: what the shop's booking "
               "needs from a calendar. records-calendar keeps the events in the shop's own records store and serves them as an iCalendar feed; "
               "google-calendar keeps them in Google Calendar, with a copy in the records store. Both write the same com.clodhub/calendar-event "
               "documents, so a shop moves from one to the other with its events. Every implementation has a simulated mode, so the shop and "
               "the class checks run without a store, an account or a network. Server only.",
               {"server": "server/index.ts"}, methods, schemas, errors, version="1.1.0")
write(doc, CLASS / "calendar.json")

DATE_VALUE = {"type": "object", "properties": {"$date": {"type": "string", "format": "date-time"}}, "required": ["$date"],
              "additionalProperties": False, "description": "A date, written as a records export writes dates."}
event = {
    "$schema": "https://json-schema.org/draft/2020-12/schema", "title": "com.clodhub/calendar-event", "x-version": "1.0.0",
    "description": "One calendar event kept in a records store, in the collection the component's collection setting names (calendarEvents "
                   "by default), as a records export writes it: the document of a com.clodhub/records-line, dates as {\"$date\": ISO text}. "
                   "records-calendar keeps its events so; google-calendar keeps a copy of each event it made in Google Calendar, with "
                   "Google's event id and calendar id, so records-calendar can take the events over unchanged.",
    "type": "object",
    "properties": {
        "_id": {"type": "string", "minLength": 1,
                "description": "The event's id on its calendar, as createEvent returned it: a random UUID from records-calendar (also the "
                               "iCalendar UID), Google Calendar's event id on a copy google-calendar keeps."},
        "calendar": {"type": "string", "minLength": 1,
                     "description": "The calendar, as createEvent was given it: a name the owner chose (such as bookings), or a Google calendar id."},
        "start": DATE_VALUE,
        "end": DATE_VALUE,
        "summary": {"type": "string"},
        "description": {"type": "string"},
        "timeZone": {"type": "string", "minLength": 1, "description": "The IANA time zone the event was made in, such as Europe/Madrid."},
        "createdAt": DATE_VALUE,
        "provider": {"enum": ["google"], "description": "On a copy: the calendar service that holds the event. Absent on records-calendar's own events."},
    },
    "required": ["_id", "calendar", "start", "end", "summary", "description", "timeZone", "createdAt"],
    "additionalProperties": False,
    "x-clodhub-modules": {},
}
(CLASS / "calendar-event.schema.json").write_text(json.dumps(event, indent=2) + "\n", encoding="utf-8")
print("wrote", CLASS / "calendar.json", CLASS / "calendar-event.schema.json")
