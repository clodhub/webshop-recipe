package com.clodhub.webshop.app

import com.clodhub.bookingcalendar.BookingDayStatus
import com.clodhub.devicecalendar.icsText
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.Money
import com.clodhub.webshop.api.reservations.Quote
import com.clodhub.webshop.api.shopcatalogue.Catalogue
import java.time.Instant
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BookingModelTest : ShopTest() {
    private val opened = mutableListOf<String>()

    // Example service 1, 60 minutes, as the catalogue has it.
    private fun model(): BookingModel {
        val catalogue = FixtureTransport.value("shop-catalogue/catalogue-get.es", Catalogue.serializer())
        val item = catalogue.categories.flatMap { it.items }.first { it.slug == "example-service-1" }
        val option = item.options.first { it.minutes == 60 }
        return BookingModel(item, option, shop, client, wallet).also {
            it.openPage = { page -> opened.add(page) }
            it.verification.now = { now }
        }
    }

    // Day, time and details as booking-create.deposit's request has them.
    private suspend fun chosen(booking: BookingModel) {
        transport.queue("opening-hours/availability-days.month", "reservations/availability-get.day")
        booking.start()
        assertEquals(BookingDayStatus.BOOKABLE, booking.statuses["2027-03-01"])
        assertEquals(BookingDayStatus.CLOSED, booking.statuses["2027-03-07"])
        assertEquals("the months start at the earliest bookable date", "2026-11", booking.months.first())
        booking.chooseDay("2027-03-01")
        assertEquals(BookingModel.Step.TIME, booking.step)
        assertEquals("09:00", booking.slots.first().time)
        booking.chooseTime("09:00")
        assertEquals(BookingModel.Step.DETAILS, booking.step)
        booking.review()
        assertEquals("name, phone and email are needed", AppText.commonFillIn, booking.failure)
        booking.name = "Sam Example"
        booking.phone = "+34 600 000 001"
        booking.email = "deposit@example.com"
    }

    // Other ways to pay: the payment page, in a Custom Tab.
    @Test
    fun aDepositIsPaidOnThePaymentPageAndTheReturnConfirmsTheBooking(): Unit = runBlocking {
        val booking = model()
        chosen(booking)
        transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.deposit", "reservations/booking-get.pending")
        booking.review()
        assertEquals(BookingModel.Step.SUMMARY, booking.step)
        assertFalse(booking.nothingToPay)
        assertEquals("€25", booking.quote?.deposit?.text)

        booking.book(PayWay.PAGE)
        assertNull(booking.failure)
        assertEquals(BookingModel.Step.PAYING, booking.step)
        assertEquals(listOf("https://www.example.com/simulated-checkout?id=cs_sim_000000000000000000000004"), opened)
        val sent = transport.body(transport.requests.size - 2)
        assertEquals("checkout", sent["payment"]?.jsonPrimitive?.content)
        assertNull(sent["sheetApiVersion"])
        assertEquals("2027-03-01", sent["date"]?.jsonPrimitive?.content)
        assertEquals("09:00", sent["time"]?.jsonPrimitive?.content)
        assertEquals("deposit@example.com", sent["email"]?.jsonPrimitive?.content)
        assertEquals("example-service-1", sent["lines"]?.jsonArray?.first()?.jsonObject?.get("itemSlug")?.jsonPrimitive?.content)
        assertNull(sent["verificationToken"])
        assertEquals(BookingStatus.Pending, wallet.bookings.first().booking.status)
        assertEquals("00000000-0000-4000-8000-000000000004", wallet.bookings.first().token)

        // Back in front before paying: still waiting.
        transport.queue("reservations/booking-get.pending")
        booking.checkPayment(asked = true)
        assertEquals(BookingModel.Step.PAYING, booking.step)
        assertEquals(AppText.paymentNotYet, booking.notice)

        transport.queue("reservations/booking-get.confirmed")
        booking.checkPayment()
        assertEquals(BookingModel.Step.DONE, booking.step)
        assertEquals(BookingStatus.Confirmed, wallet.bookings.first().booking.status)
        assertEquals("6a1f00000000000000000006", wallet.nextBooking?.id)
        assertEquals("the first time, the customer asks for reminders on the confirmation", 0, reminders.prompts)
        assertEquals(BookingModel.Reminders.OFFERED, booking.reminders)
        booking.askForReminders()
        assertEquals(1, reminders.prompts)
        assertEquals(BookingModel.Reminders.ON, booking.reminders)
        assertEquals(listOf("booking-6a1f00000000000000000006-120", "booking-6a1f00000000000000000006-1440"), reminders.scheduled.map { it.first }.sorted())
        assertTrue(reminders.scheduled.first().second.title.contains("Example Shop"))
        assertEquals(0, transport.pending)
    }

    @Test
    fun aBookingWithNothingToPayConfirmsTheEmailAddressFirst(): Unit = runBlocking {
        val booking = model()
        chosen(booking)
        val deposit = FixtureTransport.answer("reservations/booking-quote.deposit")
        val quote = shopJson.decodeFromString(Quote.serializer(), deposit.body.decodeToString()).copy(deposit = Money(0, "EUR", "€0"))
        transport.queue(FixtureTransport.Answer(deposit.method, deposit.path, deposit.status, shopJson.encodeToString(Quote.serializer(), quote).toByteArray()))
        booking.review()
        assertTrue(booking.nothingToPay)

        val before = transport.requests.size
        booking.book()
        assertEquals("no booking is sent before the address is confirmed", BookingModel.Step.VERIFY, booking.step)
        assertEquals(before, transport.requests.size)
        assertEquals("deposit@example.com", booking.verification.email)

        transport.queue("email-verification/verification-send.sent", "email-verification/verification-confirm.confirmed", "reservations/booking-create.gift-card")
        transport.queue(FixtureTransport.answer("reservations/booking-get.confirmed", path = "/bookings/6a1f00000000000000000007"))
        booking.verification.email = "BUYER@EXAMPLE.COM"
        booking.verification.send()
        assertEquals("buyer@example.com", booking.verification.sentTo)
        booking.verification.code = "K7QM4X"
        assertTrue(booking.verification.confirm())
        booking.verified()
        assertEquals(BookingModel.Step.DONE, booking.step)
        val sent = transport.body(transport.requests.size - 2)
        assertEquals("YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV1", sent["verificationToken"]?.jsonPrimitive?.content)
        assertEquals("buyer@example.com", sent["email"]?.jsonPrimitive?.content)
        assertTrue("nothing to pay opens no payment page", opened.isEmpty())
        assertEquals(0, transport.pending)
    }

    @Test
    fun theShopAskingForAConfirmedAddressLeadsToTheCode(): Unit = runBlocking {
        val booking = model()
        chosen(booking)
        transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.email-not-verified")
        booking.review()
        booking.book(PayWay.PAGE)
        assertEquals(BookingModel.Step.VERIFY, booking.step)
        assertNull(booking.failure)
    }

    @Test
    fun aTakenTimeGoesBackToTheDaysFreeTimes(): Unit = runBlocking {
        val booking = model()
        chosen(booking)
        transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.slot-taken", "reservations/availability-get.day")
        booking.review()
        booking.book(PayWay.PAGE)
        assertEquals(BookingModel.Step.TIME, booking.step)
        assertEquals("Someone else has just taken that time. Please choose another one.", booking.failure)
        assertNull(booking.time)
    }

    @Test
    fun theCalendarEntryIsTheShopsOwnCalendarFile() {
        val booking = FixtureTransport.value("reservations/booking-get.pending", Booking.serializer()).copy(status = BookingStatus.Confirmed)
        val entry = bookingCalendarEntry(booking, shop)!!
        val mine = icsText(entry, Instant.now(), "-//clodhub//webshop//EN").split("\r\n").filter { !it.startsWith("DTSTAMP") }
        val file = Json.parseToJsonElement(FixtureTransport.answer("reservations/booking-calendar.confirmed").body.decodeToString()).jsonPrimitive.contentOrNull!!
        assertEquals(file.split("\r\n").filter { !it.startsWith("DTSTAMP") }, mine)
    }
}
