package com.clodhub.webshop.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.clodhub.wallet.CustomerWallet
import com.clodhub.wallet.WalletItem
import com.clodhub.wallet.WalletItemKind
import com.clodhub.webshop.api.giftcards.GiftCard
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.giftcards.Purchase
import com.clodhub.webshop.api.memberpricing.Member
import com.clodhub.webshop.api.memberpricing.MemberPricingHTTP
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingCancelled
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.CancelRequest
import com.clodhub.webshop.api.reservations.ReservationsHTTP
import com.clodhub.webshop.api.shop.ShopHTTP
import com.clodhub.webshop.api.shop.Wallet
import com.clodhub.webshop.api.shop.WalletRequest
import java.time.Instant
import kotlinx.serialization.KSerializer
import com.clodhub.webshop.api.shop.WalletItem as ShopWalletItem

// The wallet's items with the shop's last answer about each, decoded.
data class WalletBooking(val item: WalletItem, val booking: Booking) {
    val id: String get() = item.id
    val token: String get() = item.secret
}

data class WalletCard(val item: WalletItem, val card: GiftCard) {
    val id: String get() = item.id
}

data class WalletPurchase(val item: WalletItem, val purchase: Purchase) {
    val id: String get() = item.id
}

data class WalletMember(val item: WalletItem, val member: Member) {
    val id: String get() = item.id
}

// customer-wallet's store on this device, refreshed from the shop: bookings with their tokens, gift cards, purchases and
// member codes, each with the answer of its own route. Booking reminders follow the bookings.
class WalletModel(val wallet: CustomerWallet, private val client: ShopClient, val reminders: ReminderScheduling) {
    var now: () -> Instant = Instant::now
    private var remindedFor: List<String> = emptyList()
    // The shop's name, which every reminder's title carries: the reminders wait for it, and are scheduled again when it changes.
    var shopName = ""
        set(value) {
            if (value == field) return
            field = value
            remindedFor = emptyList()
            sync()
        }
    var bookings by mutableStateOf<List<WalletBooking>>(emptyList())
        private set
    var cards by mutableStateOf<List<WalletCard>>(emptyList())
        private set
    var purchases by mutableStateOf<List<WalletPurchase>>(emptyList())
        private set
    var members by mutableStateOf<List<WalletMember>>(emptyList())
        private set
    var failure by mutableStateOf<String?>(null)
    var offline by mutableStateOf(false)
    var refreshing by mutableStateOf(false)

    init {
        try {
            wallet.prune()
        } catch (ignored: Exception) {
        }
        sync()
    }

    val isEmpty: Boolean get() = bookings.isEmpty() && cards.isEmpty() && purchases.isEmpty() && members.isEmpty()

    // The soonest booking that has not ended and is confirmed or waiting for its payment.
    val nextBooking: WalletBooking?
        get() = bookings.firstOrNull { entry ->
            (entry.booking.status == BookingStatus.Confirmed || entry.booking.status == BookingStatus.Pending) &&
                (Dates.instant(entry.booking.endsAt) ?: Instant.MIN).isAfter(now())
        }

    fun keepBooking(booking: Fetched<Booking>, token: String) {
        put(listOf(WalletItem(WalletItemKind.BOOKING, booking.value.id, token, booking.text, now(), Dates.instant(booking.value.endsAt))))
    }

    // A purchase, and once it is paid its cards, each with the answer GET /gift-cards/{code} gives.
    fun keepPurchase(purchase: Fetched<Purchase>, token: String) {
        val value = purchase.value
        val ends = value.cards.mapNotNull { Dates.instant(it.expiresAt) }.maxOrNull() ?: Dates.instant(value.expiresAt)
        val items = mutableListOf(WalletItem(WalletItemKind.GIFT_CARD_PURCHASE, value.id, token, purchase.text, now(), ends))
        for (card in value.cards) {
            items.add(WalletItem(WalletItemKind.GIFT_CARD, card.code, card.code, shopJson.encodeToString(GiftCard.serializer(), card), now(), Dates.instant(card.expiresAt)))
        }
        put(items)
    }

    // Reads every item again from the shop. An item the shop cannot answer for keeps its last answer.
    suspend fun refresh() {
        refreshing = true
        offline = false
        try {
            for (item in wallet.items) {
                try {
                    when (item.kind) {
                        WalletItemKind.BOOKING -> keepBooking(client.get(ReservationsHTTP.Operation.BOOKING_GET.route, Booking.serializer(), path = mapOf("id" to item.id),
                            query = mapOf("token" to item.secret)), item.secret)
                        WalletItemKind.GIFT_CARD -> {
                            val fetched = client.get(GiftCardsHTTP.Operation.GIFT_CARD_GET.route, GiftCard.serializer(), path = mapOf("code" to item.secret))
                            put(listOf(WalletItem(WalletItemKind.GIFT_CARD, item.id, item.secret, fetched.text, now(), Dates.instant(fetched.value.expiresAt))))
                        }
                        WalletItemKind.GIFT_CARD_PURCHASE -> keepPurchase(client.get(GiftCardsHTTP.Operation.GIFT_CARD_PURCHASE_GET.route, Purchase.serializer(),
                            path = mapOf("id" to item.id), query = mapOf("token" to item.secret)), item.secret)
                        WalletItemKind.MEMBER -> {
                            val fetched = client.get(MemberPricingHTTP.Operation.MEMBER_GET.route, Member.serializer(), path = mapOf("code" to item.secret))
                            put(listOf(WalletItem(WalletItemKind.MEMBER, item.id, item.secret, fetched.text, now(), Dates.instant(fetched.value.expiresAt))))
                        }
                    }
                } catch (ignored: ShopError.Offline) {
                    offline = true
                    return
                } catch (ignored: ShopError) {
                    continue
                }
            }
        } finally {
            refreshing = false
        }
    }

    // Cancels a booking with its token; the answer says what is refunded.
    suspend fun cancel(entry: WalletBooking): BookingCancelled? = try {
        val answer = client.send(ReservationsHTTP.Operation.BOOKING_CANCEL.route, CancelRequest(entry.token, client.language), CancelRequest.serializer(),
            BookingCancelled.serializer(), path = mapOf("id" to entry.id)).value
        failure = null
        reminders.cancel(entry.id)
        try {
            keepBooking(client.get(ReservationsHTTP.Operation.BOOKING_GET.route, Booking.serializer(), path = mapOf("id" to entry.id), query = mapOf("token" to entry.token)), entry.token)
        } catch (ignored: ShopError) {
        }
        answer
    } catch (error: Exception) {
        failure = ShopError.from(error).message
        null
    }

    // What a confirmed address has at the shop (POST /wallet), merged in; answers how many items came.
    suspend fun importItems(verificationToken: String): Int? = try {
        val answer = client.send(ShopHTTP.Operation.WALLET_IMPORT.route, WalletRequest(verificationToken, client.language), WalletRequest.serializer(),
            Wallet.serializer()).value
        val at = now()
        fun items(list: List<ShopWalletItem>, kind: WalletItemKind) = list.map { WalletItem(kind, it.id, it.secret, it.snapshot, at, Dates.instant(it.expiresAt)) }
        val found = items(answer.bookings, WalletItemKind.BOOKING) + items(answer.giftCards, WalletItemKind.GIFT_CARD) +
            items(answer.giftCardPurchases, WalletItemKind.GIFT_CARD_PURCHASE) + items(answer.members, WalletItemKind.MEMBER)
        failure = null
        put(found)
        found.size
    } catch (error: Exception) {
        failure = ShopError.from(error).message
        null
    }

    // Schedules the reminders of the confirmed bookings again, as when the customer has just allowed notifications.
    fun remind() {
        reminders.update(bookings.map { it.booking }, shopName)
    }

    private fun put(items: List<WalletItem>) {
        try {
            wallet.put(items)
        } catch (ignored: Exception) {
            failure = AppText.commonFailed
        }
        sync()
    }

    private fun sync() {
        fun <T> decoded(kind: WalletItemKind, serializer: KSerializer<T>): List<Pair<WalletItem, T>> = wallet.items.filter { it.kind == kind }.mapNotNull { item ->
            item.snapshot?.let { snapshot -> runCatching { shopJson.decodeFromString(serializer, snapshot) }.getOrNull()?.let { item to it } }
        }
        bookings = decoded(WalletItemKind.BOOKING, Booking.serializer()).map { WalletBooking(it.first, it.second) }.sortedBy { it.booking.startsAt }
        cards = decoded(WalletItemKind.GIFT_CARD, GiftCard.serializer()).map { WalletCard(it.first, it.second) }
        purchases = decoded(WalletItemKind.GIFT_CARD_PURCHASE, Purchase.serializer()).map { WalletPurchase(it.first, it.second) }
        members = decoded(WalletItemKind.MEMBER, Member.serializer()).map { WalletMember(it.first, it.second) }
        val signature = bookings.map { "${it.id} ${it.booking.status.value} ${it.booking.startsAt}" }
        if (signature != remindedFor && shopName.isNotEmpty()) {
            remindedFor = signature
            remind()
        }
    }
}
