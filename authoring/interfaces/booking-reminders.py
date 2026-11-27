#!/usr/bin/env python3
"""Writes classes/booking-reminders-class/booking-reminders.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, BOOLEAN, DATE, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "booking-reminders-class"
ALL = ("web", "swift", "kotlin")
NATIVE = ("swift", "kotlin")
LEAD = {"type": "integer", "minimum": 1, "maximum": 40320, "description": "Minutes before the start."}
SETTING = {"type": "integer", "minimum": 0, "maximum": 40320, "description": "Minutes before the start; 0 sends no reminder."}
NOTHING = {"type": "null"}

schemas = {
    "ReminderBooking": {"type": "object", "description": "A booking reduced to what a reminder needs.",
                        "properties": {"id": {"type": "string", "minLength": 1}, "status": {"type": "string", "description": "Only confirmed gets reminders."},
                                       "startsAt": {**DATE, "description": "The start (Swift Date, Kotlin java.time.Instant)."}},
                        "required": ["id", "status", "startsAt"], "additionalProperties": False},
    "PlannedReminder": {"type": "object", "properties": {
        "id": {"type": "string", "description": "booking-<bookingId>-<minutes>, the notification's id on every platform."},
        "bookingId": {"type": "string"}, "minutes": LEAD, "at": {**DATE, "description": "When it is shown: the start less the minutes."}},
        "required": ["id", "bookingId", "minutes", "at"], "additionalProperties": False},
    "ReminderText": {"type": "object", "description": "What a reminder says, in the customer's language; the application writes it.",
                     "properties": {"title": TEXT, "body": TEXT}, "required": ["title", "body"], "additionalProperties": False},
    "BookingRemindersSettings": {"type": "object", "properties": {"firstLeadMinutes": {**SETTING, "default": 1440}, "secondLeadMinutes": {**SETTING, "default": 120}},
                                 "required": ["firstLeadMinutes", "secondLeadMinutes"], "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": ANY,
                    "description": "Settings as the text clod renders into the settings templates (or, in TypeScript, numbers); a missing value, or "
                                   "one still in its {{name}} form, takes the default."},
}

errors = {
    "InvalidArgument": (-32060, "RangeError (Swift: precondition failure; Kotlin: IllegalArgumentException): a lead time outside 1 to 40320 minutes, "
                                "an empty booking id or a Date that is not valid (programmer error)"),
    "InvalidSettings": (-32061, "RangeError (Swift: BookingRemindersSettings.OutOfRange; Kotlin: IllegalArgumentException): a setting that is not a "
                                "whole number from 0 to 40320"),
}

methods = [
    method("reminderPlan", "The reminders to schedule now: one per confirmed booking and lead time, at the start less the lead time. Times not after "
           "now and bookings in any other state are left out; a booking id given twice counts once (the first) and a lead time given twice once. "
           "The soonest 60 come back (iOS keeps at most 64 pending notifications for an app), in time order and, at the same time, in id order "
           "(UTF-16 code units). TypeScript MAXIMUM_REMINDERS, Swift PlannedReminder.maximumPending and Kotlin MAXIMUM_REMINDERS hold the 60. "
           "Swift reminderPlan(_:leadMinutes:now:); Kotlin reminderPlan(bookings, leadMinutes, now) with java.time.Instant.",
           [param("bookings", {"type": "array", "items": ref("ReminderBooking")}), param("leadMinutes", {"type": "array", "items": LEAD}),
            param("now", DATE)], {"type": "array", "items": ref("PlannedReminder"), "maxItems": 60}, ("InvalidArgument",), tags=ALL, result_name="plan"),
    method("reminderId", "booking-<bookingId>-<minutes>: the id of a booking's reminder, as the platform's notification id. Swift "
           "reminderId(bookingId:minutes:).", [param("bookingId", {"type": "string", "minLength": 1}), param("minutes", LEAD)], TEXT,
           ("InvalidArgument",), tags=ALL, result_name="id"),
    method("settingsFrom", "Converts and checks raw settings; the defaults are 1440 and 120 minutes.", [param("raw", ref("RawSettings"))],
           ref("BookingRemindersSettings"), ("InvalidSettings",), tags=("web",), result_name="settings"),
    method("installedSettings", "The settings clod rendered into web/settings.ts at install.", [], ref("BookingRemindersSettings"), ("InvalidSettings",),
           tags=("web",), result_name="settings"),
    method("leadMinutes", "The lead times the settings ask for, first then second, without 0 and without a repeat: what reminderPlan takes.",
           [param("settings", ref("BookingRemindersSettings"))], {"type": "array", "items": LEAD}, tags=("web",), result_name="leadMinutes"),
    method("BookingRemindersSettings.from", "Swift static func from(_ raw: [String: String]) throws; Kotlin companion from(raw: Map<String, String>): "
           "as settingsFrom, for the rendered text.", [param("raw", ref("RawSettings"))], ref("BookingRemindersSettings"), ("InvalidSettings",),
           tags=NATIVE, result_name="settings"),
    method("BookingRemindersSettings.installed", "The settings clod rendered at install into apple/Sources/BookingRemindersRawSettings.swift or "
           "android/.../Settings.kt. Swift static func installed() throws; Kotlin companion installed().", [], ref("BookingRemindersSettings"),
           ("InvalidSettings",), tags=NATIVE, result_name="settings"),
    method("BookingRemindersSettings.leadMinutes", "The property: as leadMinutes(settings).", [], {"type": "array", "items": LEAD}, tags=NATIVE,
           result_name="leadMinutes"),
    method("BookingReminders.init", "Swift: BookingReminders(center: ReminderCenter = UNUserNotificationCenter.current(), leadMinutes:, now:), on iOS and "
           "Mac Catalyst, absent on Apple TV. Kotlin: BookingReminders(context, leadMinutes, channelName, smallIcon = the application's icon, now), "
           "which creates the notification channel booking-reminders with the name given in the customer's language.",
           [param("leadMinutes", {"type": "array", "items": LEAD}),
            param("center", {"description": "Swift only: the notification center, or a double conforming to ReminderCenter."}, required=False),
            param("context", {"description": "Kotlin only: android.content.Context."}, required=False),
            param("channelName", TEXT, required=False, description="Kotlin only: the channel's name the person sees in the system settings."),
            param("smallIcon", {"type": "integer"}, required=False, description="Kotlin only: a drawable resource id for the status bar."),
            param("now", {"description": "A function giving the current Date or Instant."}, required=False)],
           {"description": "BookingReminders."}, tags=NATIVE, result_name="reminders"),
    method("BookingReminders.authorize", "Swift: asks the person, once, to allow alerts and sounds (UNUserNotificationCenter.requestAuthorization); "
           "true when allowed. On Android 13 and later the application asks for POST_NOTIFICATIONS itself.", [], BOOLEAN, tags=("swift",),
           result_name="allowed"),
    method("BookingReminders.canNotify", "Whether reminders can appear now: allowed (Swift: authorized or provisional; async) or, on Android, "
           "notifications on for the application and the channel not muted.", [], BOOLEAN, tags=NATIVE, result_name="allowed"),
    method("BookingReminders.replaceAll", "Schedules the plan for these bookings with the texts the application gives for each reminder, and removes "
           "every booking reminder scheduled before that is not in the plan; returns the plan. Swift: async throws, one UNNotificationRequest per "
           "reminder with a time-interval trigger (the instant holds across time zone changes) and userInfo bookingId; requests whose id does not "
           "start with booking- stay. Kotlin: one AlarmManager alarm per reminder (exact when the application may set exact alarms, else allowed "
           "while idle), the reminders and texts kept in the application's preferences.",
           [param("bookings", {"type": "array", "items": ref("ReminderBooking")}),
            param("texts", {"description": "A function (PlannedReminder) -> ReminderText."})],
           {"type": "array", "items": ref("PlannedReminder")}, ("InvalidArgument",), tags=NATIVE, result_name="plan"),
    method("BookingReminders.cancel", "Removes the booking's scheduled and shown reminders, as when it is cancelled (Swift async).",
           [param("bookingId", {"type": "string", "minLength": 1})], NOTHING, tags=NATIVE, result_name="none"),
    method("BookingReminders.restore", "Kotlin companion restore(context): schedules again the kept reminders still to come and forgets the rest; "
           "BookingReminderReceiver calls it after a restart (BOOT_COMPLETED) or an update (MY_PACKAGE_REPLACED).",
           [param("context", {"description": "android.content.Context."})], NOTHING, tags=("kotlin",), result_name="none"),
    method("BookingReminderReceiver.onReceive", "Kotlin: the BroadcastReceiver the application's manifest declares "
           "(android/src/main/AndroidManifest.xml lists it with RECEIVE_BOOT_COMPLETED and POST_NOTIFICATIONS): shows a reminder when its alarm "
           "goes off (opening the application's launch activity with the extra BookingReminders.EXTRA_BOOKING_ID) and restores after a restart.",
           [param("context", {"description": "android.content.Context."}), param("intent", {"description": "android.content.Intent."})],
           NOTHING, tags=("kotlin",), result_name="none"),
]

doc = document("com.clodhub/booking-reminders", "Local notifications before each booking, with no server: a plan that is the same on every platform "
               "(TypeScript, Swift and Kotlin, checked against one set of fixtures) and the platforms' own schedulers: UNUserNotificationCenter on "
               "iPhone, iPad and Mac, AlarmManager and NotificationManager on Android. The website uses the plan only. Lead times are the "
               "settings firstLeadMinutes and secondLeadMinutes; the application gives the texts, already in the customer's language.",
               {"web": "web/index.ts", "apple": "apple/Sources", "android": "android/src/main/java"}, methods, schemas, errors)
write(doc, CLASS / "booking-reminders.json")
print("wrote", CLASS / "booking-reminders.json")
