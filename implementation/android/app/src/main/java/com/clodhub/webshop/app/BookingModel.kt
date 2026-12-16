package com.clodhub.webshop.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.clodhub.bookingcalendar.BookingDayStatus
import com.clodhub.bookingcalendar.bookingMonths
import com.clodhub.devicecalendar.CalendarEntry
import com.clodhub.webshop.api.openinghours.BookableDays
import com.clodhub.webshop.api.openinghours.OpeningHoursHTTP
import com.clodhub.webshop.api.reservations.Availability
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingCreated
import com.clodhub.webshop.api.reservations.BookingLine
import com.clodhub.webshop.api.reservations.BookingRequest
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.ErrorCode
import com.clodhub.webshop.api.reservations.PaymentCheckout
import com.clodhub.webshop.api.reservations.PaymentChoice
import com.clodhub.webshop.api.reservations.PaymentSimulated
import com.clodhub.webshop.api.reservations.Quote
import com.clodhub.webshop.api.reservations.QuoteRequest
import com.clodhub.webshop.api.reservations.ReservationsHTTP
import com.clodhub.webshop.api.reservations.Slot
import com.clodhub.webshop.api.shop.Shop
import com.clodhub.webshop.api.shopcatalogue.CatalogueItem
import com.clodhub.webshop.api.shopcatalogue.PriceOption
import kotlin.math.min

// Booking one length of one service: a day, a time, the customer's details, the quote, the payment, then the confirmation.
// The shop decides every price, free time and rule; the model only carries the customer's choices and the shop's answers.
class BookingModel(val item: CatalogueItem, val option: PriceOption, val shop: Shop, private val client: ShopClient, private val wallet: WalletModel) {
    enum class Step { DAY, TIME, DETAILS, SUMMARY, VERIFY, PAYING, DONE }

    // The confirmation's reminders: offered the first time, then on or off as the customer chose; null until known.
    enum class Reminders { OFFERED, ON, OFF }

    // Opens an address in the default browser.
    var openPage: (String) -> Unit = {}
    val verification = EmailVerificationModel(client)

    var step by mutableStateOf(Step.DAY)
    var busy by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)

    var month by mutableStateOf(Dates.today(shop.timeZone).take(7))
    var months by mutableStateOf<List<String>>(emptyList())
    var statuses by mutableStateOf<Map<String, BookingDayStatus>>(emptyMap())
    var date by mutableStateOf<String?>(null)
    var slots by mutableStateOf<List<Slot>>(emptyList())
    var time by mutableStateOf<String?>(null)

    var name by mutableStateOf("")
    var phone by mutableStateOf("")
    var email by mutableStateOf("")
    var message by mutableStateOf("")
    var memberCode by mutableStateOf("")
    var giftCardCode by mutableStateOf("")

    var quote by mutableStateOf<Quote?>(null)
    var created by mutableStateOf<BookingCreated?>(null)
    var paymentPage by mutableStateOf<String?>(null)
    var booking by mutableStateOf<Booking?>(null)
    var reminders by mutableStateOf<Reminders?>(null)

    val minutes: Int get() = option.minutes ?: 0
    val lines: List<BookingLine> get() = listOf(BookingLine(item.slug, minutes, item.categorySlug))
    val nothingToPay: Boolean get() = quote?.deposit?.amount == 0L
    val detailsComplete: Boolean get() = listOf(name, phone, email).all { it.isNotBlank() }

    // The step's number among the five the customer goes through, for "Step 2 of 5".
    val stepNumber: Int get() = min(step.ordinal, Step.PAYING.ordinal - 1) + 1

    suspend fun start() = show(month)

    // A month's bookable days. The first answer names the earliest bookable date, which fixes the months shown.
    suspend fun show(month: String) {
        busy = true
        try {
            var days = bookableDays(month)
            if (months.isEmpty()) {
                months = bookingMonths(days.earliestDate, 6)
                val first = months.firstOrNull()
                if (first != null && first > days.month) days = bookableDays(first)
            }
            this.month = days.month
            val found = LinkedHashMap<String, BookingDayStatus>()
            for (day in days.days) BookingDayStatus.of(day.status.value)?.let { found.putIfAbsent(day.date, it) }
            statuses = found
            failure = null
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        } finally {
            busy = false
        }
    }

    private suspend fun bookableDays(month: String): BookableDays =
        client.get(OpeningHoursHTTP.Operation.AVAILABILITY_DAYS.route, BookableDays.serializer(), query = mapOf("month" to month, "minutes" to minutes.toString())).value

    suspend fun chooseDay(day: String) {
        date = day
        time = null
        busy = true
        try {
            slots = client.get(ReservationsHTTP.Operation.AVAILABILITY_GET.route, Availability.serializer(), query = mapOf("date" to day, "minutes" to minutes.toString())).value.slots
            failure = null
            step = Step.TIME
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        } finally {
            busy = false
        }
    }

    fun chooseTime(time: String) {
        this.time = time
        failure = null
        step = Step.DETAILS
    }

    // The details are complete: the shop prices the booking.
    suspend fun review() {
        if (!detailsComplete) {
            failure = AppText.commonFillIn
            return
        }
        busy = true
        try {
            quote = client.send(ReservationsHTTP.Operation.BOOKING_QUOTE.route,
                QuoteRequest(language = client.language, lines = lines, date = date, time = time, memberCode = optional(memberCode), giftCardCode = optional(giftCardCode)),
                QuoteRequest.serializer(), Quote.serializer()).value
            failure = null
            step = Step.SUMMARY
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        } finally {
            busy = false
        }
    }

    // Books, paying the deposit on the payment provider's page in the browser; a booking with nothing to pay first confirms
    // the customer's email address.
    suspend fun book() {
        val date = date ?: return
        val time = time ?: return
        if (nothingToPay && !verification.confirmed(email)) {
            askForCode()
            return
        }
        busy = true
        try {
            val request = BookingRequest(
                language = client.language, lines = lines, date = date, time = time, name = name.trim(), phone = phone.trim(), email = email.trim(),
                message = optional(message), memberCode = optional(memberCode), giftCardCode = optional(giftCardCode),
                verificationToken = if (verification.confirmed(email)) verification.token else null, payment = PaymentChoice.Checkout,
            )
            val created = client.send(ReservationsHTTP.Operation.BOOKING_CREATE.route, request, BookingRequest.serializer(), BookingCreated.serializer()).value
            this.created = created
            failure = null
            read(created)
            when (val payment = created.payment) {
                null -> finish()
                is PaymentCheckout -> pay(payment.url)
                is PaymentSimulated -> pay(shop.simulatedPaymentPage(payment.id))
                else -> failure = AppText.commonFailed
            }
        } catch (error: Exception) {
            val refusal = ShopError.from(error)
            when (refusal.code) {
                ErrorCode.EmailNotVerified.value -> askForCode()
                ErrorCode.SlotTaken.value -> {
                    chooseDay(date)
                    failure = refusal.message
                }
                else -> failure = refusal.message
            }
        } finally {
            busy = false
        }
    }

    // The address is confirmed: the booking goes ahead.
    suspend fun verified() {
        email = verification.sentTo ?: email
        step = Step.SUMMARY
        book()
    }

    private fun askForCode() {
        if (verification.sentTo != email.trim().lowercase()) verification.email = email
        step = Step.VERIFY
    }

    private fun pay(page: String) {
        paymentPage = page
        step = Step.PAYING
        openPage(page)
    }

    fun openPaymentPageAgain() {
        paymentPage?.let(openPage)
    }

    // Back from the browser, or "I have paid": the booking's state says whether the payment arrived.
    suspend fun checkPayment(asked: Boolean = false) {
        if (step != Step.PAYING) return
        val created = created ?: return
        busy = true
        try {
            read(created)
            when (booking?.status) {
                BookingStatus.Confirmed, BookingStatus.Completed -> {
                    notice = null
                    finish()
                }
                BookingStatus.Pending -> notice = if (asked) AppText.paymentNotYet else null
                BookingStatus.Cancelled, BookingStatus.Expired -> failure = AppText.paymentExpired
                else -> {}
            }
        } finally {
            busy = false
        }
    }

    // The booking as the shop has it now, into the wallet with its token.
    private suspend fun read(created: BookingCreated) {
        try {
            val fetched = client.get(ReservationsHTTP.Operation.BOOKING_GET.route, Booking.serializer(), path = mapOf("id" to created.id), query = mapOf("token" to created.token))
            booking = fetched.value
            wallet.keepBooking(fetched, created.token)
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        }
    }

    // Booked. A customer asked about reminders before gets them as they chose; the first time, the confirmation offers them
    // (askForReminders), so the question comes with its reason.
    private fun finish() {
        client.clearBookingRequest()
        step = Step.DONE
        if (!wallet.reminders.asked) {
            reminders = Reminders.OFFERED
            return
        }
        settle(wallet.reminders.allowed())
    }

    suspend fun askForReminders() {
        reminders = null
        settle(wallet.reminders.askOnce())
    }

    private fun settle(allowed: Boolean) {
        reminders = if (allowed) Reminders.ON else Reminders.OFF
        if (allowed) wallet.remind()
    }

    val calendarEntry: CalendarEntry? get() = booking?.let { bookingCalendarEntry(it, shop) }

    private fun optional(text: String): String? = text.trim().ifEmpty { null }
}
