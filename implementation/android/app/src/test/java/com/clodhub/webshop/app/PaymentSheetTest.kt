package com.clodhub.webshop.app

import com.clodhub.webshop.api.giftcards.PurchaseStatus
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.shop.PaymentMode
import com.clodhub.webshop.api.shop.Shop
import com.clodhub.webshop.api.shopcatalogue.Catalogue
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test

// Paying with a card in the app's payment sheet: the booking's deposit and a gift card, on a live shop (Stripe's sheet) and on
// a simulated one (the app's simulated sheet, settled through the shop), and other ways to pay on the payment page.
class PaymentSheetTest : ShopTest() {
    private val presented = mutableListOf<SheetRequest>()
    private val opened = mutableListOf<String>()
    private val sheetPayment = """{"payment": {"kind": "sheet", "clientSecret": "pi_test_1_secret_2", "customer": "cus_test_1", "ephemeralKey": "ek_test_1"}}"""
    private val booked = "/bookings/6a1f00000000000000000008"
    private val bought = "/gift-cards/purchases/6a1f00000000000000000002"

    @Before
    fun sheets() {
        assumeTrue("the app has the payments slot's sheet", Payments.AVAILABLE)
    }

    private fun live(): Shop = shop.copy(live = true, payment = shop.payment.copy(mode = PaymentMode.Live, publishableKey = "pk_test_example"))

    private fun booking(shop: Shop): BookingModel {
        val catalogue = FixtureTransport.value("shop-catalogue/catalogue-get.es", Catalogue.serializer())
        val item = catalogue.categories.flatMap { it.items }.first { it.slug == "example-service-1" }
        return BookingModel(item, item.options.first { it.minutes == 60 }, shop, client, wallet).also {
            it.openPage = { page -> opened.add(page) }
            it.presentSheet = { request -> presented.add(request) }
            it.pause = {}
            it.verification.now = { now }
        }
    }

    // A day, a time and the customer's details, then the quote with its deposit.
    private suspend fun quoted(booking: BookingModel) {
        transport.queue("opening-hours/availability-days.month", "reservations/availability-get.day", "reservations/booking-quote.deposit")
        booking.start()
        booking.chooseDay("2027-03-01")
        booking.chooseTime("09:00")
        booking.name = "Sam Example"
        booking.phone = "+34 600 000 001"
        booking.email = "deposit@example.com"
        booking.review()
        assertEquals(BookingModel.Step.SUMMARY, booking.step)
    }

    private fun bookingRead(status: String) = FixtureTransport.changing("reservations/booking-get.$status", """{"id": "6a1f00000000000000000008"}""", booked)

    @Test
    fun aDepositPaidInTheSheetIsConfirmedOnceTheShopHasThePayment(): Unit = runBlocking {
        val booking = booking(live())
        quoted(booking)
        assertTrue(booking.sheetOffered)
        transport.queue(FixtureTransport.changing("reservations/booking-create.sheet", sheetPayment))
        transport.queue(bookingRead("pending"))
        booking.book()
        val sent = transport.body(transport.requests.size - 2)
        assertEquals("sheet", sent["payment"]?.jsonPrimitive?.content)
        assertEquals("the ephemeral key is made for the sheet's own API version", "2020-03-02", sent["sheetApiVersion"]?.jsonPrimitive?.content)
        assertEquals(BookingModel.Step.PAYING, booking.step)
        assertEquals(listOf(SheetRequest("pk_test_example", "pi_test_1_secret_2", "cus_test_1", "ek_test_1", "Example Shop", "Sam Example", "deposit@example.com")), presented)
        assertTrue("the sheet opens no page", opened.isEmpty())

        // Paid: the booking is read until the payment's event has reached the shop and confirmed it.
        transport.queue(bookingRead("pending"))
        transport.queue(bookingRead("confirmed"))
        booking.sheetFinished(PayOutcome.Completed)
        assertEquals(BookingModel.Step.DONE, booking.step)
        assertFalse(booking.confirming)
        assertEquals(BookingStatus.Confirmed, wallet.bookings.first().booking.status)
        assertEquals(0, transport.pending)
    }

    @Test
    fun aClosedSheetCanBePaidAgainAndAFailedOneSaysSo(): Unit = runBlocking {
        val booking = booking(live())
        quoted(booking)
        transport.queue(FixtureTransport.changing("reservations/booking-create.sheet", sheetPayment))
        transport.queue(bookingRead("pending"))
        booking.book()
        booking.sheetFinished(PayOutcome.Cancelled)
        assertEquals("closed unpaid, the booking waits for its payment", BookingModel.Step.PAYING, booking.step)
        assertNull(booking.failure)
        booking.pay()
        assertEquals("the same payment, shown again", 2, presented.size)
        assertEquals(presented[0], presented[1])
        booking.sheetFinished(PayOutcome.Failed("No such payment_intent"))
        assertEquals("the app's own words, not Stripe's", AppText.commonFailed, booking.failure)
        assertEquals(BookingModel.Step.PAYING, booking.step)
    }

    @Test
    fun aPaymentTheShopHasNotConfirmedInTimeLeavesTheCheckToTheCustomer(): Unit = runBlocking {
        val booking = booking(live())
        quoted(booking)
        transport.queue(FixtureTransport.changing("reservations/booking-create.sheet", sheetPayment))
        transport.queue(bookingRead("pending"))
        booking.book()
        repeat(BookingModel.CONFIRMATION_READS) { transport.queue(bookingRead("pending")) }
        booking.sheetFinished(PayOutcome.Completed)
        assertEquals(BookingModel.Step.PAYING, booking.step)
        assertEquals(AppText.paymentNotYet, booking.notice)
        assertFalse(booking.confirming)
        transport.queue(bookingRead("confirmed"))
        booking.checkPayment(asked = true)
        assertEquals(BookingModel.Step.DONE, booking.step)
    }

    @Test
    fun otherWaysToPayOpenThePaymentPage(): Unit = runBlocking {
        val booking = booking(live())
        quoted(booking)
        transport.queue(FixtureTransport.changing("reservations/booking-create.deposit", """{"payment": {"kind": "checkout", "url": "https://checkout.stripe.com/c/pay/cs_test_1"}}"""))
        transport.queue("reservations/booking-get.pending")
        booking.book(PayWay.PAGE)
        val sent = transport.body(transport.requests.size - 2)
        assertEquals("checkout", sent["payment"]?.jsonPrimitive?.content)
        assertNull(sent["sheetApiVersion"])
        assertEquals(listOf("https://checkout.stripe.com/c/pay/cs_test_1"), opened)
        assertTrue(presented.isEmpty())
        assertEquals(Paying.Page("https://checkout.stripe.com/c/pay/cs_test_1"), booking.paying)
    }

    @Test
    fun aShopThatIsNotLiveTakesTheSheetsPaymentThroughItsSimulatedSheet(): Unit = runBlocking {
        val booking = booking(shop)
        quoted(booking)
        transport.queue("reservations/booking-create.sheet")
        transport.queue(bookingRead("pending"))
        booking.book()
        assertEquals(Paying.Simulated("pi_sim_000000000000000000000003", "€25"), booking.paying)
        assertTrue(booking.simulatedOpen)
        assertTrue(presented.isEmpty())

        transport.queue("payments/payment-simulate.sheet-paid")
        assertEquals(PayOutcome.Completed, booking.settleSimulated())
        assertEquals("pay", transport.body(transport.requests.size - 1)["action"]?.jsonPrimitive?.content)
        transport.queue(bookingRead("confirmed"))
        booking.sheetFinished(PayOutcome.Completed)
        assertFalse(booking.simulatedOpen)
        assertEquals(BookingModel.Step.DONE, booking.step)
    }

    @Test
    fun aGiftCardPaidInTheSheetLandsInTheWallet(): Unit = runBlocking {
        val gift = GiftCardModel(live(), client, wallet).also {
            it.openPage = { page -> opened.add(page) }
            it.presentSheet = { request -> presented.add(request) }
            it.pause = {}
            it.verification.now = { now }
        }
        transport.queue("gift-cards/gift-card-options.en")
        gift.load()
        gift.choose(GiftCardModel.Choice.Amount(gift.options!!.amounts.first()))
        gift.buyerName = "Alex Buyer"
        gift.buyerEmail = "buyer@example.com"
        gift.recipientName = "Kim Friend"
        gift.recipientEmail = "friend@example.com"
        gift.next()
        assertEquals(GiftCardModel.Step.VERIFY, gift.step)
        transport.queue("email-verification/verification-send.sent", "email-verification/verification-confirm.confirmed")
        transport.queue(FixtureTransport.changing("gift-cards/gift-card-purchase.app-sheet", sheetPayment))
        transport.queue(FixtureTransport.changing("gift-cards/gift-card-purchase-get.pending", """{"id": "6a1f00000000000000000002", "expiresAt": null}""", bought))
        gift.verification.send()
        gift.verification.code = "K7QM4X"
        assertTrue(gift.verification.confirm())
        gift.verified()
        val sent = transport.body(3)
        assertEquals("sheet", sent["payment"]?.jsonPrimitive?.content)
        assertEquals("2020-03-02", sent["sheetApiVersion"]?.jsonPrimitive?.content)
        assertEquals(GiftCardModel.Step.PAYING, gift.step)
        assertEquals(listOf(SheetRequest("pk_test_example", "pi_test_1_secret_2", "cus_test_1", "ek_test_1", "Example Shop", "Alex Buyer", "buyer@example.com")), presented)

        transport.queue(FixtureTransport.changing("gift-cards/gift-card-purchase-get.paid", """{"id": "6a1f00000000000000000002", "expiresAt": null}""", bought))
        gift.sheetFinished(PayOutcome.Completed)
        assertEquals(GiftCardModel.Step.DONE, gift.step)
        assertEquals(listOf("TEST-CODE-ABAB"), gift.cards.map { it.code })
        assertEquals(PurchaseStatus.Paid, wallet.purchases.first().purchase.status)
        assertEquals(0, transport.pending)
    }
}
