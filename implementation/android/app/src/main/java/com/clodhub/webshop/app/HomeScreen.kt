package com.clodhub.webshop.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.clodhub.webshop.api.promotions.Promotion
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.PlaceShop
import com.clodhub.webshop.api.shop.Shop

// The shop's welcome, the customer's next booking from the wallet, and the promotions on now.
@Composable
fun HomeScreen(model: AppModel, shop: Shop, wallet: WalletModel) {
    Screen(shop.name) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Heading(AppText.homeWelcome(shop.name), step = ShopTheme.Scale.h1)
            BodyText(shop.tagline, colour = ShopTheme.Colour.textSoft)
        }
        if (model.offline) Notice(AppText.commonOffline, ShopTheme.Colour.warning)
        Heading(AppText.homeNextBooking)
        val next = wallet.nextBooking
        if (next != null) {
            BookingCard(next.booking, Modifier.testTag("home-next-booking")) { model.tab = AppTab.WALLET }
        } else {
            ShopCard { BodyText(AppText.homeNoBooking, colour = ShopTheme.Colour.muted) }
        }
        if (shop.features.booking) PrimaryButton(AppText.homeBook, Modifier.testTag("home-book")) { model.tab = AppTab.SERVICES }
        if (model.promotions.isNotEmpty()) {
            Heading(AppText.homePromotions)
            for (promotion in model.promotions) PromotionCard(promotion)
        }
    }
}

// A booking as the shop last answered for it: its services, day and time, place and state, read as one.
@Composable
fun BookingCard(booking: Booking, modifier: Modifier = Modifier, onClick: (() -> Unit)? = null) {
    ShopCard(modifier.semantics(mergeDescendants = true) {}, onClick) {
        Heading(booking.services.joinToString(", ") { it.itemName }, step = ShopTheme.Scale.h4)
        BodyText(AppText.commonDateAtTime(Dates.day(booking.date), booking.time))
        (booking.place as? PlaceShop)?.let { place ->
            val where = listOf(place.name, place.address).filter { it.isNotEmpty() }.joinToString(", ")
            if (where.isNotEmpty()) MutedText(where)
        }
        MutedText(bookingStatusText(booking.status), colour = statusColour(booking.status))
    }
}

private fun statusColour(status: BookingStatus): Color = when (status) {
    BookingStatus.Confirmed, BookingStatus.Completed -> ShopTheme.Colour.success
    BookingStatus.Pending -> ShopTheme.Colour.warning
    else -> ShopTheme.Colour.error
}

fun bookingStatusText(status: BookingStatus): String = when (status) {
    BookingStatus.Pending -> AppText.walletStatusPending
    BookingStatus.Confirmed -> AppText.walletStatusConfirmed
    BookingStatus.Cancelled -> AppText.walletStatusCancelled
    BookingStatus.Expired -> AppText.walletStatusExpired
    BookingStatus.Completed -> AppText.walletStatusCompleted
    is BookingStatus.Unknown -> status.raw
}

// A promotion: its packs of sessions at a discount, each length with the pack's price and the price of as many single sessions.
@Composable
fun PromotionCard(promotion: Promotion) {
    ShopCard {
        Picture(promotion.image, 140.dp)
        Heading(promotion.title, step = ShopTheme.Scale.h4)
        MutedText(listOf(AppText.homePackOf(promotion.packSize.toString()), AppText.homePercentOff(promotion.discountPercent.toString())).joinToString(", "),
            colour = ShopTheme.Colour.accent)
        if (promotion.conditions.isNotEmpty()) MutedText(promotion.conditions)
        for (item in promotion.items) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                BodyText(item.name)
                for (option in item.options) MutedText(AppText.homePackPrice(option.label, option.pack.text, option.single.text))
            }
        }
    }
}
