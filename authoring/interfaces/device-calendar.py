#!/usr/bin/env python3
"""Writes classes/device-calendar-class/device-calendar.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import BOOLEAN, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "device-calendar-class"
ALL = ("web", "swift", "kotlin")
NOTHING = {"type": "null"}

schemas = {
    "CalendarEntry": {"type": "object", "description": "A booking as an entry for the customer's own calendar (Swift struct CalendarEntry with url: URL?; "
                                                       "Kotlin data class CalendarEntry with java.time.Instant times and a String? url).",
                      "properties": {
                          "uid": {"type": "string", "minLength": 1, "description": "Unique and stable across devices, such as <booking id>@<host>."},
                          "title": TEXT, "start": DATE, "end": {**DATE, "description": "Not before start."},
                          "place": {"type": "string", "description": "The place's name; may be empty (a home visit)."},
                          "address": {"type": "string", "description": "May be empty."}, "notes": TEXT,
                          "url": {"oneOf": [{"type": "string", "pattern": "^https?://\\S+$"}, {"type": "null"}],
                                  "description": "A public address about the booking; never one holding its secret, since calendars are shared and synced."},
                          "status": ref("CalendarEntryStatus"),
                          "sequence": {"type": "integer", "minimum": 0, "default": 0, "description": "Raised each time the booking changes."}},
                      "required": ["uid", "title", "start", "end", "place", "address", "notes"], "additionalProperties": False},
    "CalendarEntryStatus": {"enum": ["confirmed", "tentative", "cancelled"], "default": "confirmed",
                            "description": "Swift CalendarEntryStatus cases of the same names; Kotlin CONFIRMED, TENTATIVE, CANCELLED."},
    "IcsOptions": {"type": "object", "properties": {
        "stamp": {**DATE, "description": "DTSTAMP, when the file was made; now by default."},
        "productId": {"type": "string", "minLength": 1, "default": "-//clodhub//device-calendar//EN", "description": "PRODID."},
        "now": {"description": "TypeScript only: a function giving the current Date, for the default stamp."}},
        "additionalProperties": False},
}

errors = {
    "InvalidEntry": (-32070, "RangeError (Swift: precondition failure; Kotlin: IllegalArgumentException): an empty uid, an end before the start, a "
                             "negative sequence or, in TypeScript, a value of the wrong type (programmer error)"),
}

methods = [
    method("entryLocation", "The location a calendar shows: the place's name and its address, each trimmed, joined by a comma and a space when both "
           "are given. Swift entryLocation(_:).", [param("entry", ref("CalendarEntry"))], TEXT, tags=ALL, result_name="location"),
    method("icsText", "The entry as an iCalendar file of one event (RFC 5545): VCALENDAR with VERSION 2.0, PRODID, CALSCALE GREGORIAN and METHOD "
           "PUBLISH; VEVENT with UID, DTSTAMP, DTSTART, DTEND, SUMMARY, LOCATION (when not empty), DESCRIPTION (when there are notes), URL (when "
           "given), STATUS and SEQUENCE. UTC times to the second; TEXT values escaped (backslash, semicolon, comma, line breaks as \\n, other control "
           "characters but the tab dropped); lines folded at 75 octets without splitting a character; CRLF line ends. "
           "Swift icsText(_:stamp:productId:); "
           "Kotlin icsText(entry, stamp, productId).",
           [param("entry", ref("CalendarEntry")), param("options", ref("IcsOptions"), required=False,
                                                         description="Swift and Kotlin take stamp and productId as arguments with these defaults.")],
           {"type": "string", "contentMediaType": "text/calendar"}, ("InvalidEntry",), tags=ALL, result_name="ics"),
    method("icsDataUrl", "The file as a data address for a download link (data:text/calendar;charset=utf-8,<percent-encoded text>); the website and "
           "the Windows screens offer it as booking.ics.", [param("ics", TEXT)], {"type": "string"}, tags=("web",), result_name="address"),
    method("insertExtras", "Kotlin: the extras of the calendar app's new event screen (CalendarContract): title, beginTime and endTime in "
           "milliseconds, eventLocation, description (the notes, then the url on a line of its own) and availability busy.",
           [param("entry", ref("CalendarEntry"))], {"type": "object", "additionalProperties": True}, tags=("kotlin",), result_name="extras"),
    method("DeviceCalendar.insertIntent", "Kotlin: Intent.ACTION_INSERT on CalendarContract.Events.CONTENT_URI with insertExtras(entry); it needs no "
           "permission.", [param("entry", ref("CalendarEntry"))], {"description": "android.content.Intent."}, tags=("kotlin",), result_name="intent"),
    method("DeviceCalendar.add", "Kotlin: opens the calendar app's new event screen filled from the entry, where the person picks the calendar and "
           "saves; false when the device has no calendar app that takes it (offer the .ics file then).",
           [param("context", {"description": "android.content.Context; outside an Activity the screen opens as a new task."}),
            param("entry", ref("CalendarEntry"))], BOOLEAN, tags=("kotlin",), result_name="opened"),
    method("DeviceCalendar.event", "Swift (iPhone, iPad, Mac Catalyst; not Apple TV): an EKEvent filled from the entry in the given EKEventStore.",
           [param("entry", ref("CalendarEntry")), param("store", {"description": "EKEventStore."})], {"description": "EKEvent."}, tags=("swift",),
           result_name="event"),
    method("DeviceCalendar.requestWriteAccess", "Swift: write-only calendar access, for a Mac Catalyst build whose editor asks for access first; it "
           "needs NSCalendarsWriteOnlyAccessUsageDescription in Info.plist and, on the Mac, the calendars entitlement.",
           [param("store", {"description": "EKEventStore."})], BOOLEAN, tags=("swift",), result_name="granted"),
    method("CalendarEntrySheet", "Swift: the SwiftUI view CalendarEntrySheet(entry:onFinish:) wrapping EventKitUI's EKEventEditViewController, for a "
           ".sheet; the person picks a calendar and saves or cancels, then onFinish(saved) is called and the caller closes the sheet. From iOS 17 the "
           "editor runs outside the application and needs no calendar access. Not on Apple TV.",
           [param("entry", ref("CalendarEntry")), param("onFinish", {"description": "A function (Bool) -> Void: true when the event was saved."})],
           {"description": "A SwiftUI view."}, tags=("swift",), result_name="view"),
]

doc = document("com.clodhub/device-calendar", "A booking added to the customer's own calendar: the calendar entry and its .ics text written the same "
               "way in TypeScript, Swift and Kotlin (checked against one set of fixtures), EventKitUI's event editor on iPhone, iPad and Mac, the "
               "calendar app's new event screen on Android, and the .ics file on the website and Windows. Nothing needs calendar permission.",
               {"web": "web/index.ts", "apple": "apple/Sources", "android": "android/src/main/java"}, methods, schemas, errors)
write(doc, CLASS / "device-calendar.json")
print("wrote", CLASS / "device-calendar.json")
