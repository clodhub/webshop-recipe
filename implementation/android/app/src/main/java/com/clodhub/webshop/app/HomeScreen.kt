package com.clodhub.webshop.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.webshop.api.promotions.Promotion
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.PlaceShop
import com.clodhub.webshop.api.shop.Shop
import java.time.Instant

// The shop's welcome, the customer's next booking from the wallet, and the promotions on now.
@Composable
fun HomeScreen(model: AppModel, shop: Shop, wallet: WalletModel) {
    Screen(shop.name) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Heading(AppText.homeWelcome(shop.name), step = ThemeTypeStepName.title)
            BodyText(shop.tagline, colour = Color.textSecondary)
        }
        if (model.offline) Notice(AppText.commonOffline, Color.statusWarning)
        Heading(AppText.homeNextBooking)
        val next = wallet.nextBooking
        if (next != null) {
            BookingCard(next.booking, Modifier.testTag("home-next-booking")) { model.tab = AppTab.WALLET }
        } else {
            ShopCard { BodyText(AppText.homeNoBooking, colour = Color.textMuted) }
        }
        if (shop.features.booking) PrimaryButton(AppText.homeBook, Modifier.testTag("home-book")) { model.tab = AppTab.SERVICES }
        if (model.promotions.isNotEmpty()) {
            Heading(AppText.homePromotions)
            for (promotion in model.promotions) PromotionCard(promotion)
        }
    }
}

// A booking as the shop last answered for it: its services, day and time, place, free cancellation and state, read as one.
@Composable
fun BookingCard(booking: Booking, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    ShopCard(modifier.semantics(mergeDescendants = true) {}, onClick) {
        Heading(booking.services.joinToString(", ") { it.itemName }, step = ThemeTypeStepName.label)
        BodyText(AppText.commonDateAtTime(Dates.day(booking.date), Dates.time(booking.time)))
        (booking.place as? PlaceShop)?.let { place ->
            val where = listOf(place.name, place.address).filter { it.isNotEmpty() }.joinToString(", ")
            if (where.isNotEmpty()) MutedText(where)
        }
        if ((booking.status == BookingStatus.Confirmed || booking.status == BookingStatus.Pending) && booking.deposit.amount > 0) {
            Dates.instant(booking.freeCancellationUntil)?.let { MutedText(freeCancellationText(it, booking.timeZone)) }
        }
        StatusLabel(bookingStatusText(booking.status), tone = bookingStatusTone(booking.status))
    }
}

fun bookingStatusTone(status: BookingStatus): Color = when (status) {
    BookingStatus.Confirmed, BookingStatus.Completed -> Color.statusSuccess
    BookingStatus.Pending -> Color.statusWarning
    else -> Color.statusError
}

fun bookingStatusText(status: BookingStatus): String = when (status) {
    BookingStatus.Pending -> AppText.walletStatusPending
    BookingStatus.Confirmed -> AppText.walletStatusConfirmed
    BookingStatus.Cancelled -> AppText.walletStatusCancelled
    BookingStatus.Expired -> AppText.walletStatusExpired
    BookingStatus.Completed -> AppText.walletStatusCompleted
    is BookingStatus.Unknown -> status.raw
}

// Until when cancelling refunds the deposit; once that time has passed, that the booking starts too soon for it.
fun freeCancellationText(until: Instant, timeZone: String, now: Instant = Instant.now()): String =
    if (until.isAfter(now)) AppText.bookingFreeCancellation(Dates.moment(until, timeZone)) else AppText.bookingNoFreeCancellation

// A promotion: its packs of sessions at a discount, each length with the pack's price and the price of as many single sessions.
@Composable
fun PromotionCard(promotion: Promotion) {
    ShopCard {
        Picture(promotion.image, 140.dp)
        Heading(promotion.title, step = ThemeTypeStepName.label)
        MutedText(listOf(AppText.homePackOf(promotion.packSize.toString()), AppText.homePercentOff(promotion.discountPercent.toString())).joinToString(", "),
            colour = Color.actionPrimary)
        if (promotion.conditions.isNotEmpty()) MutedText(promotion.conditions)
        for (item in promotion.items) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                BodyText(item.name)
                for (option in item.options) MutedText(AppText.homePackPrice(option.label, option.pack.text, option.single.text))
            }
        }
    }
}
