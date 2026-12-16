package com.clodhub.webshop.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.clodhub.devicecalendar.CalendarEntry
import com.clodhub.devicecalendar.CalendarEntryStatus
import com.clodhub.reminders.BookingReminders
import com.clodhub.reminders.BookingRemindersSettings
import com.clodhub.reminders.PlannedReminder
import com.clodhub.reminders.ReminderBooking
import com.clodhub.reminders.ReminderText
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.PlaceHome
import com.clodhub.webshop.api.reservations.PlaceShop
import com.clodhub.webshop.api.shop.Shop
import java.net.URI

// booking-reminders' notifications for the wallet's bookings, as the models use them; the unit tests keep them in memory.
interface ReminderScheduling {
    // Whether the customer has been asked already.
    val asked: Boolean

    // True when reminders may be shown; the first call asks the customer.
    suspend fun askOnce(): Boolean

    fun allowed(): Boolean

    // Replaces the scheduled reminders with those the bookings need now: confirmed bookings only, the soonest first.
    fun update(bookings: List<Booking>, shopName: String)

    fun cancel(bookingId: String)
}

// The bookings as booking-reminders plans them.
fun reminderBookings(bookings: List<Booking>): List<ReminderBooking> =
    bookings.mapNotNull { booking -> Dates.instant(booking.startsAt)?.let { ReminderBooking(booking.id, booking.status.value, it) } }

// Each planned reminder's text, in the shop's language.
fun reminderTexts(bookings: List<Booking>, shopName: String): (PlannedReminder) -> ReminderText {
    val known = bookings.associateBy { it.id }
    return { reminder -> known[reminder.bookingId]?.let { ReminderText(AppText.remindersTitle(shopName), describe(it)) } ?: ReminderText(shopName, "") }
}

// "Example service 1 on Monday, 1 March 2027 at 09:00.", in the shop's language.
fun describe(booking: Booking): String = AppText.remindersBody(booking.services.joinToString(", ") { it.itemName }, Dates.day(booking.date), Dates.time(booking.time))

// The customer is asked once, after their first booking, whether the app may show notifications: Android 13 and later ask for
// POST_NOTIFICATIONS, through askPermission, the activity's request.
class ReminderScheduler(private val context: Context) : ReminderScheduling {
    @Volatile
    var askPermission: (suspend () -> Boolean)? = null
    private val preferences = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)
    private val leadMinutes = runCatching { BookingRemindersSettings.installed() }.getOrDefault(BookingRemindersSettings.DEFAULTS).leadMinutes
    private val reminders = BookingReminders(context, leadMinutes, AppText.remindersChannel, R.drawable.ic_reminder)

    override val asked: Boolean
        get() = preferences.getBoolean(ASKED, false)

    override suspend fun askOnce(): Boolean {
        if (!asked) {
            preferences.edit().putBoolean(ASKED, true).apply()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                askPermission?.invoke()
            }
        }
        return reminders.canNotify()
    }

    override fun allowed(): Boolean = reminders.canNotify()

    override fun update(bookings: List<Booking>, shopName: String) {
        if (!reminders.canNotify()) return
        reminders.replaceAll(reminderBookings(bookings), reminderTexts(bookings, shopName))
    }

    override fun cancel(bookingId: String) = reminders.cancel(bookingId)

    companion object {
        const val PREFERENCES = "shop-app"
        const val ASKED = "remindersAsked"
    }
}

// A booking as an entry for the customer's own calendar, as the shop's calendar file has it: the same uid, title, place and
// notes, so adding both leaves one event.
fun bookingCalendarEntry(booking: Booking, shop: Shop): CalendarEntry? {
    val start = Dates.instant(booking.startsAt) ?: return null
    val end = Dates.instant(booking.endsAt) ?: return null
    val host = runCatching { URI(shop.siteAddress).host }.getOrNull() ?: "shop"
    val (place, address) = when (val at = booking.place) {
        is PlaceShop -> at.name to at.address
        is PlaceHome -> "" to listOf(at.street, "${at.postalCode} ${at.city}".trim()).filter { it.isNotEmpty() }.joinToString(", ")
        else -> shop.name to (shop.address?.text ?: "")
    }
    val status = when (booking.status) {
        BookingStatus.Cancelled, BookingStatus.Expired -> CalendarEntryStatus.CANCELLED
        BookingStatus.Pending -> CalendarEntryStatus.TENTATIVE
        else -> CalendarEntryStatus.CONFIRMED
    }
    return CalendarEntry(
        uid = "${booking.id}@$host", title = "${booking.services.joinToString(", ") { it.itemName }} - ${shop.name}", start = start, end = end,
        place = place, address = address, notes = booking.services.joinToString("\n") { "${it.itemName} (${it.minutes} min)" },
        status = status, sequence = if (status == CalendarEntryStatus.CANCELLED) 1 else 0,
    )
}
