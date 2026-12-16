package com.clodhub.webshop.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.clodhub.devicecalendar.DeviceCalendar
import com.clodhub.webshop.api.giftcards.GiftCardState
import com.clodhub.webshop.api.giftcards.PurchaseStatus
import com.clodhub.webshop.api.memberpricing.MemberStatus
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.shop.Shop
import java.time.Instant
import kotlinx.coroutines.launch

// What the customer keeps on this device: bookings with their cancel action, gift cards with their balance, purchases waiting
// for payment and member codes. Refreshed from the shop; imported for an address confirmed by email.
@Composable
fun WalletScreen(model: AppModel, shop: Shop, wallet: WalletModel) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var cancelling by remember { mutableStateOf<WalletBooking?>(null) }
    var refund by remember { mutableStateOf<String?>(null) }
    var noCalendar by remember { mutableStateOf(false) }
    Screen(AppText.tabsWallet, actions = {
        BarAction(AppText.walletUpdate, "wallet-update", enabled = !wallet.refreshing) { scope.launch { wallet.refresh() } }
    }) {
        if (wallet.offline) Notice(AppText.commonOffline, ShopTheme.Colour.warning)
        wallet.failure?.let { Notice(it) }
        refund?.let { Notice(it, ShopTheme.Colour.info) }
        if (noCalendar) Notice(AppText.bookingNoCalendar, ShopTheme.Colour.info)
        if (wallet.isEmpty) ShopCard { BodyText(AppText.walletEmpty, colour = ShopTheme.Colour.muted) }
        if (wallet.bookings.isNotEmpty()) {
            Heading(AppText.walletBookings)
            for (entry in wallet.bookings) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BookingCard(entry.booking, Modifier.testTag("wallet-booking-${entry.id}"))
                    if (entry.booking.status == BookingStatus.Confirmed) {
                        bookingCalendarEntry(entry.booking, shop)?.let { calendar ->
                            SecondaryButton(AppText.bookingAddToCalendar, icon = R.drawable.ic_calendar) { noCalendar = !DeviceCalendar.add(context, calendar) }
                        }
                        SecondaryButton(AppText.walletCancel, Modifier.testTag("wallet-cancel-${entry.id}")) { cancelling = entry }
                    }
                }
            }
        }
        if (wallet.cards.isNotEmpty()) {
            Heading(AppText.walletGiftCards)
            for (entry in wallet.cards) GiftCardView(entry.card, shop.timeZone, Modifier.testTag("wallet-card-${entry.id}"))
        }
        val waiting = wallet.purchases.filter { it.purchase.status == PurchaseStatus.Pending }
        if (waiting.isNotEmpty()) {
            Heading(AppText.walletPurchases)
            for (entry in waiting) {
                ShopCard(Modifier.semantics(mergeDescendants = true) {}) {
                    StatusLabel(AppText.walletStatusPending, tone = ShopTheme.Colour.warning)
                    Dates.instant(entry.purchase.expiresAt)?.let { MutedText(AppText.walletValidUntil(Dates.moment(it, shop.timeZone))) }
                }
            }
        }
        if (wallet.members.isNotEmpty()) {
            Heading(AppText.walletMembers)
            for (entry in wallet.members) {
                ShopCard(Modifier.semantics(mergeDescendants = true) {}) {
                    CodeText(entry.member.code)
                    entry.member.plan.title?.let { BodyText(AppText.walletMemberPlan(it)) }
                    MemberStatusLabel(entry.member.status)
                    Dates.instant(entry.member.expiresAt)?.let { MutedText(AppText.walletValidUntil(Dates.moment(it, shop.timeZone, time = false))) }
                }
            }
        }
        SecondaryButton(AppText.walletImport, Modifier.testTag("wallet-import")) { model.client?.let { model.importing = EmailVerificationModel(it) } }
    }
    cancelling?.let { entry ->
        AlertDialog(
            onDismissRequest = { cancelling = null },
            title = { Text(AppText.walletCancelQuestion) },
            // The kept answer said whether cancelling refunds; once its free cancellation time has passed, it no longer does.
            text = {
                val refunds = entry.booking.refundOnCancel && (Dates.instant(entry.booking.freeCancellationUntil)?.isAfter(Instant.now()) == true)
                Text(if (refunds) AppText.walletCancelRefund else AppText.walletCancelNoRefund)
            },
            confirmButton = {
                TextButton(onClick = {
                    cancelling = null
                    scope.launch { wallet.cancel(entry)?.let { refund = AppText.walletRefund(it.refund.amount.text) } }
                }, modifier = Modifier.testTag("wallet-cancel-confirm")) { Text(AppText.walletCancel, color = ShopTheme.Colour.error) }
            },
            dismissButton = { TextButton(onClick = { cancelling = null }) { Text(AppText.walletKeep, color = ShopTheme.Colour.accent) } },
            containerColor = ShopTheme.Colour.surface, titleContentColor = ShopTheme.Colour.textSoft, textContentColor = ShopTheme.Colour.text,
        )
    }
}

@Composable
fun MemberStatusLabel(status: MemberStatus) {
    val tone = when (status) {
        MemberStatus.Active -> ShopTheme.Colour.success
        is MemberStatus.Unknown -> ShopTheme.Colour.muted
        else -> ShopTheme.Colour.error
    }
    StatusLabel(memberStatusText(status), tone = tone)
}

fun memberStatusText(status: MemberStatus): String = when (status) {
    MemberStatus.Active -> AppText.walletStatusActive
    MemberStatus.Expired -> AppText.walletStatusMemberExpired
    MemberStatus.Revoked -> AppText.walletStatusRevoked
    is MemberStatus.Unknown -> status.raw
}

@Composable
fun GiftCardStatusLabel(status: GiftCardState) {
    val tone = when (status) {
        GiftCardState.Issued -> ShopTheme.Colour.success
        GiftCardState.Redeemed -> ShopTheme.Colour.warning
        GiftCardState.Expired -> ShopTheme.Colour.error
        is GiftCardState.Unknown -> ShopTheme.Colour.muted
    }
    StatusLabel(giftCardStatusText(status), tone = tone)
}

fun giftCardStatusText(status: GiftCardState): String = when (status) {
    GiftCardState.Issued -> AppText.walletStatusIssued
    GiftCardState.Redeemed -> AppText.walletStatusRedeemed
    GiftCardState.Expired -> AppText.walletStatusCardExpired
    is GiftCardState.Unknown -> status.raw
}

// A card's or member's code, read out or typed at the desk: monospaced, and read to TalkBack character by character.
@Composable
fun CodeText(code: String) {
    Text(code, Modifier.clearAndSetSemantics { text = AnnotatedString(code.toList().joinToString(" ")) }, color = ShopTheme.Colour.accent,
        style = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold, fontSize = 20.sp))
}

// Brings back what an address has at the shop, once the customer confirms the address with the emailed code.
@Composable
fun ImportScreen(wallet: WalletModel, verification: EmailVerificationModel, close: () -> Unit) {
    var found by remember { mutableStateOf<Int?>(null) }
    BackHandler(onBack = close)
    Screen("", actions = { BarAction(AppText.commonClose, "import-close", onClick = close) }) {
        Heading(AppText.walletImport, step = ShopTheme.Scale.h2)
        BodyText(AppText.walletImportText, colour = ShopTheme.Colour.textSoft)
        val count = found
        if (count != null) {
            Notice(AppText.walletImported(count.toString()), ShopTheme.Colour.success)
            PrimaryButton(AppText.commonDone, Modifier.testTag("import-done"), onClick = close)
        } else {
            VerificationView(verification) { verification.token?.let { found = wallet.importItems(it) } }
            wallet.failure?.let { Notice(it) }
        }
    }
}
