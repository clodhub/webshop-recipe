package com.clodhub.webshop.app

import com.clodhub.wallet.WalletItemKind
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.giftcards.Purchase
import com.clodhub.webshop.api.giftcards.PurchaseStatus
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.ReservationsHTTP
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WalletModelTest : ShopTest() {
    @Test
    fun anAddressConfirmedByEmailBringsBackEverythingItHas(): Unit = runBlocking {
        transport.queue("shop/wallet-import.items")
        val found = wallet.importItems("YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV3")
        assertEquals(4, found)
        assertEquals("YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV3", transport.body(0)["verificationToken"]?.jsonPrimitive?.content)
        assertEquals(listOf("6a1f00000000000000000010"), wallet.bookings.map { it.id })
        assertEquals("00000000-0000-4000-8000-000000000008", wallet.bookings.first().token)
        assertEquals("€50", wallet.cards.first().card.balance?.text)
        assertEquals(PurchaseStatus.Paid, wallet.purchases.first().purchase.status)
        assertEquals("Neighbours", wallet.members.first().member.plan.title)
        assertEquals("a booking waiting for its payment is still the next one", "6a1f00000000000000000010", wallet.nextBooking?.id)
        assertEquals(Dates.instant("2027-03-06T10:00:00.000Z"), wallet.wallet.items.first { it.kind == WalletItemKind.BOOKING }.expiresAt)
    }

    @Test
    fun anUnconfirmedAddressIsRefusedWithTheShopsMessage(): Unit = runBlocking {
        transport.queue("shop/wallet-import.not-verified")
        assertNull(wallet.importItems("expired"))
        assertNotNull(wallet.failure)
        assertTrue(wallet.isEmpty)
    }

    @Test
    fun cancellingUsesTheTokenAndKeepsTheShopsNewAnswer(): Unit = runBlocking {
        transport.queue("reservations/booking-get.pending")
        val fetched = client.get(ReservationsHTTP.Operation.BOOKING_GET.route, Booking.serializer(), path = mapOf("id" to "6a1f00000000000000000006"),
            query = mapOf("token" to "00000000-0000-4000-8000-000000000004"))
        wallet.keepBooking(fetched, "00000000-0000-4000-8000-000000000004")
        val entry = wallet.bookings.first()

        transport.queue("reservations/booking-cancel.refunded", "reservations/booking-get.cancelled")
        val answer = wallet.cancel(entry)
        assertEquals("€35", answer?.refund?.amount?.text)
        assertEquals("00000000-0000-4000-8000-000000000004", transport.body(1)["token"]?.jsonPrimitive?.content)
        assertEquals(BookingStatus.Cancelled, wallet.bookings.first().booking.status)
        assertTrue(reminders.removed.contains("booking-6a1f00000000000000000006-1440"))
        assertNull(wallet.nextBooking)
    }

    @Test
    fun aRefreshReadsEachItemAndAPaidPurchaseBringsItsCards(): Unit = runBlocking {
        transport.queue("gift-cards/gift-card-purchase-get.pending")
        val pending = client.get(GiftCardsHTTP.Operation.GIFT_CARD_PURCHASE_GET.route, Purchase.serializer(), path = mapOf("id" to "6a1f00000000000000000001"),
            query = mapOf("token" to "00000000-0000-4000-8000-000000000001"))
        wallet.keepPurchase(pending, "00000000-0000-4000-8000-000000000001")
        assertTrue(wallet.cards.isEmpty())
        assertEquals(PurchaseStatus.Pending, wallet.purchases.first().purchase.status)

        transport.queue("gift-cards/gift-card-purchase-get.paid")
        wallet.refresh()
        assertEquals(PurchaseStatus.Paid, wallet.purchases.first().purchase.status)
        assertEquals(listOf("TEST-CODE-ABAB"), wallet.cards.map { it.id })
        assertEquals("TEST-CODE-ABAB", wallet.cards.first().item.secret)
        assertFalse(wallet.offline)
    }

    @Test
    fun remindersWaitForTheShopsNameAndCarryIt(): Unit = runBlocking {
        transport.queue("reservations/booking-get.confirmed")
        val fetched = client.get(ReservationsHTTP.Operation.BOOKING_GET.route, Booking.serializer(), path = mapOf("id" to "6a1f00000000000000000006"),
            query = mapOf("token" to "00000000-0000-4000-8000-000000000004"))
        wallet.keepBooking(fetched, "00000000-0000-4000-8000-000000000004")
        // The app opened again: the wallet is read before the shop has answered.
        val later = FakeReminders { now }
        val reopened = WalletModel(wallet.wallet, client, later)
        assertTrue("no reminder is scheduled before the shop's name is known", later.scheduled.isEmpty())
        reopened.shopName = "Example Studio"
        assertEquals(2, later.scheduled.size)
        assertTrue(later.scheduled.all { it.second.title == "Booking at Example Studio" })
    }

    @Test
    fun withNoConnectionTheWalletKeepsItsItems(): Unit = runBlocking {
        transport.queue("shop/wallet-import.items")
        wallet.importItems("token")
        val away = WalletModel(wallet.wallet, ShopClient(client.address, FixtureTransport(), language = "en"), wallet.reminders)
        away.refresh()
        assertTrue(away.offline)
        assertEquals(1, away.bookings.size)
        assertEquals(1, away.cards.size)
    }
}
