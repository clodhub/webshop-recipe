package com.clodhub.webshop.app

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.webshop.api.giftcards.GiftCard
import com.clodhub.webshop.api.shop.Shop
import kotlinx.coroutines.launch

// Buying a gift card, paid as a booking's deposit is: with a card in the payment sheet, or on the payment page.
@Composable
fun GiftCardTab(model: AppModel, shop: Shop) {
    val gift = model.giftCards ?: return
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val sheet = rememberSheetPresenter { outcome -> scope.launch { gift.sheetFinished(outcome) } }
    LaunchedEffect(gift, sheet) {
        gift.openPage = { if (!openPaymentPage(context, it)) gift.failure = AppText.commonFailed }
        gift.presentSheet = sheet::present
        if (gift.options == null) gift.load()
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { gift.checkPayment() } }
    Screen(AppText.tabsGiftCards) {
        when (gift.step) {
            GiftCardModel.Step.CHOOSE -> Choose(gift)
            GiftCardModel.Step.PEOPLE -> People(gift)
            GiftCardModel.Step.VERIFY -> VerificationView(gift.verification) { gift.verified() }
            GiftCardModel.Step.PAYING -> PaymentWait(gift.paying, gift.confirming, quote = gift.choice?.price ?: "", check = { scope.launch { gift.checkPayment(asked = true) } },
                again = gift::pay)
            GiftCardModel.Step.DONE -> {
                Row(Modifier.testTag("gift-done").semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
                    Icon(painterResource(R.drawable.ic_tab_gifts), contentDescription = null, tint = Color.statusSuccess, modifier = Modifier.size(28.dp))
                    Spacer(Modifier.width(8.dp))
                    Heading(AppText.giftsDoneTitle, step = ThemeTypeStepName.heading, colour = Color.statusSuccess)
                }
                BodyText(AppText.giftsDoneText(gift.recipientEmail))
                for (card in gift.cards) GiftCardView(card, shop.timeZone)
                PrimaryButton(AppText.commonDone, Modifier.testTag("gift-again")) { model.giftCardsAgain() }
            }
        }
        gift.failure?.let { Notice(it) }
        gift.notice?.let { Notice(it, Color.statusInfo) }
        if (gift.busy) Busy()
    }
    val simulated = gift.paying as? Paying.Simulated
    if (gift.simulatedOpen && simulated != null) {
        SimulatedSheet(simulated.amount, pay = gift::settleSimulated, onOutcome = { scope.launch { gift.sheetFinished(it) } })
    }
}

@Composable
private fun Choose(gift: GiftCardModel) {
    val scope = rememberCoroutineScope()
    val options = gift.options
    if (options == null) {
        if (gift.failure == null) LoadingView() else SecondaryButton(AppText.commonRetry, Modifier.testTag("retry")) { scope.launch { gift.load() } }
        return
    }
    BodyText(AppText.giftsIntro(options.validityDays.toString()), colour = Color.textSecondary)
    if (options.amounts.isNotEmpty()) {
        Heading(AppText.giftsAmount)
        val columns = if (LocalConfiguration.current.screenWidthDp >= 600) 6 else 3
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (row in options.amounts.chunked(columns)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (amount in row) {
                        SecondaryButton(amount.text, Modifier.weight(1f).testTag("gift-amount-${amount.amount}")) { gift.choose(GiftCardModel.Choice.Amount(amount)) }
                    }
                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
    if (options.items.isNotEmpty()) {
        Heading(AppText.giftsService)
        for (item in options.items) {
            ShopCard {
                Heading(item.title, step = ThemeTypeStepName.label)
                MutedText(item.category)
                for (option in item.options) {
                    Row(Modifier.clickable(role = Role.Button) { gift.choose(GiftCardModel.Choice.Item(item.itemSlug, item.title, option)) }.padding(vertical = 4.dp)
                        .testTag("gift-item-${item.itemSlug}-${option.minutes ?: 0}")) {
                        AmountRow(option.label, option.price.text)
                    }
                }
            }
        }
    }
}

@Composable
private fun People(gift: GiftCardModel) {
    val scope = rememberCoroutineScope()
    val choice = gift.choice ?: return
    TextButton(onClick = {
        gift.failure = null
        gift.step = GiftCardModel.Step.CHOOSE
    }, modifier = Modifier.testTag("gift-back")) {
        Icon(painterResource(R.drawable.ic_back), contentDescription = null, tint = Color.actionPrimary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(4.dp))
        Text(AppText.commonBack, color = Color.actionPrimary, style = ThemeTypeStepName.bodySmall.style())
    }
    ShopCard {
        when (choice) {
            is GiftCardModel.Choice.Amount -> Heading(choice.money.text, step = ThemeTypeStepName.heading)
            is GiftCardModel.Choice.Item -> AmountRow("${choice.title}, ${choice.option.label}", choice.option.price.text, strong = true)
        }
    }
    Heading(AppText.giftsFrom)
    ShopField(AppText.giftsYourName, gift.buyerName, { gift.buyerName = it }, "gift-buyer-name", FieldKind.NAME)
    ShopField(AppText.giftsYourEmail, gift.buyerEmail, { gift.buyerEmail = it }, "gift-buyer-email", FieldKind.EMAIL)
    Heading(AppText.giftsFor)
    ShopField(AppText.giftsTheirName, gift.recipientName, { gift.recipientName = it }, "gift-recipient-name", FieldKind.NAME)
    ShopField(AppText.giftsTheirEmail, gift.recipientEmail, { gift.recipientEmail = it }, "gift-recipient-email", FieldKind.EMAIL)
    ShopField(AppText.giftsMessage, gift.message, { gift.message = it }, "gift-message")
    PrimaryButton(AppText.giftsBuy(choice.price), Modifier.testTag("gift-buy"), enabled = !gift.busy) { scope.launch { gift.next() } }
    if (gift.sheetOffered) {
        SecondaryButton(AppText.paymentOtherWays, Modifier.testTag("gift-other-ways"), enabled = !gift.busy) { scope.launch { gift.next(PayWay.PAGE) } }
    }
    MutedText(AppText.paymentInBrowser)
}

// A card as its holder sees it: what it is for, its code (read out character by character), its balance or sessions, its
// state and its end, read as one.
@Composable
fun GiftCardView(card: GiftCard, timeZone: String, modifier: Modifier = Modifier) {
    ShopCard(modifier.semantics(mergeDescendants = true) {}) {
        Heading(card.item?.name ?: card.value.text, step = ThemeTypeStepName.label)
        CodeText(card.code)
        val balance = card.balance
        BodyText(if (balance != null) AppText.walletBalance(balance.text) else AppText.walletSessions(card.sessionsLeft.toString(), card.sessionsTotal.toString()))
        GiftCardStatusLabel(card.status)
        Dates.instant(card.expiresAt)?.let { MutedText(AppText.walletValidUntil(Dates.moment(it, timeZone, time = false))) }
    }
}
