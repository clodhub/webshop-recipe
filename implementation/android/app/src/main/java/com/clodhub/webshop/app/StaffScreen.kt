package com.clodhub.webshop.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.clodhub.theme.ThemeTokens
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.webshop.api.giftcards.GiftCardKind
import com.clodhub.webshop.api.giftcards.GiftCardState
import com.clodhub.webshop.api.giftcards.IssuedBy
import com.clodhub.webshop.api.giftcards.StaffGiftCard
import com.clodhub.webshop.api.memberpricing.MemberPrice
import com.clodhub.webshop.api.memberpricing.MemberPriceDiscount
import com.clodhub.webshop.api.memberpricing.MemberPriceFixed
import com.clodhub.webshop.api.memberpricing.StaffMember
import com.clodhub.webshop.api.shop.Shop
import com.clodhub.webshop.api.staffaccess.StaffRole
import kotlinx.coroutines.launch

// Staff mode, over the tabs from The shop: the PIN sign-in, then the desk for gift cards and member codes and, for the owner,
// the opening hours in force.
@Composable
fun StaffScreen(staff: StaffModel, shop: Shop, close: () -> Unit) {
    BackHandler(onBack = close)
    val signedIn = staff.signedIn
    Screen(if (signedIn) AppText.staffDesk else AppText.staffEntry, onBack = close, actions = {
        if (signedIn) BarAction(AppText.staffSignOut, "staff-sign-out") { staff.signOut() }
    }) {
        if (signedIn) StaffDeskView(staff, shop) else StaffSignInView(staff)
    }
}

@Composable
private fun StaffSignInView(staff: StaffModel) {
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val signIn = {
        focus.clearFocus()
        scope.launch { staff.signIn() }
        Unit
    }
    staff.waitUntil?.let { until -> LaunchedEffect(until) { staff.waitOut() } }
    Heading(AppText.staffEntry, step = ThemeTypeStepName.heading)
    BodyText(AppText.staffSignInText, colour = Color.textSecondary)
    Choice(AppText.staffRole, listOf(Triple(StaffRole.Staff, AppText.staffRoleStaff, "staff-role-staff"), Triple(StaffRole.Admin, AppText.staffRoleAdmin, "staff-role-admin")),
        staff.role) { staff.role = it }
    ShopField(AppText.staffPin, staff.pin, { staff.pin = it }, "staff-pin", FieldKind.SECRET, onSubmit = signIn)
    PrimaryButton(AppText.staffSignIn, Modifier.testTag("staff-sign-in"), enabled = staff.canSignIn, onClick = signIn)
    staff.failure?.let { Notice(it) }
    staff.waitUntil?.let { MutedText(AppText.staffTryAgainAt(Dates.clock(it)), Modifier.testTag("staff-wait")) }
    if (staff.busy) Busy()
}

@Composable
private fun StaffDeskView(staff: StaffModel, shop: Shop) {
    val desk = staff.desk
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val lookUp = {
        focus.clearFocus()
        scope.launch { desk.lookUp() }
        Unit
    }
    staff.session?.let { session ->
        Dates.instant(session.expiresAt)?.let { ends ->
            val until = Dates.moment(ends, shop.timeZone)
            MutedText(if (session.role == StaffRole.Admin) AppText.staffSignedInAdmin(until) else AppText.staffSignedInStaff(until))
        }
    }
    ShopCard {
        Choice(AppText.staffLookUp, listOf(Triple(DeskModel.Lookup.GIFT_CARD, AppText.staffGiftCard, "desk-lookup-gift-card"),
            Triple(DeskModel.Lookup.MEMBER, AppText.staffMember, "desk-lookup-member")), desk.lookup, desk::choose)
        DeskCodeField(if (desk.lookup == DeskModel.Lookup.GIFT_CARD) AppText.staffCardCode else AppText.staffMemberCode, desk.code, { desk.code = it }, lookUp) {
            // The code scanner (a later slice) puts its button here: what it reads goes into desk.code and is looked up as a typed
            // code is.
        }
        PrimaryButton(AppText.staffLookUp, Modifier.testTag("desk-look-up"), enabled = desk.canLookUp, onClick = lookUp)
    }
    desk.failure?.let { Notice(it) }
    desk.outcome?.let { Notice(it, Color.statusSuccess) }
    if (desk.busy) Busy()
    desk.card?.let { DeskCardView(it, desk, shop.timeZone) }
    desk.member?.let { DeskMemberView(it, shop.timeZone) }
    if (staff.isAdmin) HoursSection(staff.hours, shop)
}

// One of a few options side by side: each option's value, its label and its test tag.
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> Choice(label: String, options: List<Triple<T, String, String>>, selected: T, onSelect: (T) -> Unit) {
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().semantics { contentDescription = label }) {
        options.forEachIndexed { index, (value, text, tag) ->
            SegmentedButton(
                selected = value == selected, onClick = { onSelect(value) }, shape = SegmentedButtonDefaults.itemShape(index, options.size), modifier = Modifier.testTag(tag),
                colors = SegmentedButtonDefaults.colors(activeContainerColor = Color.surfaceRaised, activeContentColor = Color.actionPrimary, activeBorderColor = Color.actionPrimary,
                    inactiveContainerColor = Color.surfaceDefault, inactiveContentColor = Color.textSecondary, inactiveBorderColor = Color.borderDefault),
            ) { Text(text, style = ThemeTypeStepName.bodySmall.style()) }
        }
    }
}

// The desk's code field, typed for now. Beside it, accessory holds what else fills it in.
@Composable
private fun DeskCodeField(label: String, value: String, onValueChange: (String) -> Unit, onSubmit: () -> Unit, accessory: @Composable RowScope.() -> Unit) {
    Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        ShopField(label, value, onValueChange, "desk-code", FieldKind.REFERENCE, Modifier.weight(1f), onSubmit)
        accessory()
    }
}

// A card as the desk sees it, and what can be done with it there: a session of a service card or pack, or a typed amount from
// an amount card.
@Composable
private fun DeskCardView(card: StaffGiftCard, desk: DeskModel, timeZone: String) {
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    ShopCard {
        Heading(kind(card), step = ThemeTypeStepName.label)
        CodeText(card.code)
        GiftCardStatusLabel(card.status)
        AmountRow(AppText.staffValue, card.value.text)
        val balance = card.balance
        if (balance != null) {
            AmountRow(AppText.staffBalance, balance.text, modifier = Modifier.testTag("desk-balance"))
        } else {
            BodyText(AppText.walletSessions(card.sessionsLeft.toString(), card.sessionsTotal.toString()), Modifier.testTag("desk-sessions"))
        }
        Dates.instant(card.expiresAt)?.let { MutedText(AppText.walletValidUntil(Dates.moment(it, timeZone, time = false))) }
        if (card.recipientName.isNotEmpty()) MutedText(AppText.staffRecipient(card.recipientName))
        if (card.senderName.isNotEmpty()) MutedText(AppText.staffSender(card.senderName))
        Dates.instant(card.issuedAt)?.let {
            val day = Dates.moment(it, timeZone, time = false)
            MutedText(if (card.issuedBy == IssuedBy.Admin) AppText.staffGiven(day) else AppText.staffBought(day))
        }
        Dates.instant(card.redeemedAt)?.let { MutedText(AppText.staffUsedUpOn(Dates.moment(it, timeZone, time = false))) }
    }
    if (card.status == GiftCardState.Issued) {
        val balance = card.balance
        if (balance != null) {
            MoneyField(AppText.staffAmountToTake, desk.amount, { desk.amount = it }, balance.currency, "desk-amount")
            PrimaryButton(AppText.staffTakeAmount, Modifier.testTag("desk-take-amount"), enabled = !desk.busy && desk.typedAmount != null) {
                focus.clearFocus()
                scope.launch { desk.takeAmount() }
            }
        } else if (card.sessionsLeft > 0) {
            PrimaryButton(AppText.staffUseSession, Modifier.testTag("desk-use-session"), enabled = !desk.busy) { scope.launch { desk.useSession() } }
        }
    }
}

private fun kind(card: StaffGiftCard): String {
    val service = card.item?.let { item -> item.minutes?.let { "${item.name}, ${AppText.commonMinutes(it.toString())}" } ?: item.name } ?: ""
    return when {
        card.pack -> AppText.staffKindPack(card.sessionsTotal.toString(), service)
        card.kind == GiftCardKind.Amount -> AppText.staffKindAmount
        else -> AppText.staffKindItem(service)
    }
}

// An amount typed in a currency, with the currency's sign before it; the field keeps only what TypedMoney takes.
@Composable
private fun MoneyField(label: String, value: String, onValueChange: (String) -> Unit, currency: String, tag: String) {
    OutlinedTextField(
        value = value, onValueChange = { onValueChange(TypedMoney.filtered(it, currency)) }, modifier = Modifier.fillMaxWidth().testTag(tag),
        label = { Text(label) }, prefix = { Text(TypedMoney.symbol(currency)) }, placeholder = { Text(TypedMoney.placeholder(currency)) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = if (TypedMoney.fractionDigits(currency) > 0) KeyboardType.Decimal else KeyboardType.Number, imeAction = ImeAction.Done),
        textStyle = ThemeTypeStepName.body.style(), shape = RoundedCornerShape(ThemeTokens.current.radius.control.dp), colors = fieldColours(),
    )
}

// A member as the desk sees it: who, the code's state, the plan's prices and until when, read as one.
@Composable
private fun DeskMemberView(member: StaffMember, timeZone: String) {
    ShopCard(Modifier.semantics(mergeDescendants = true) {}.testTag("desk-member")) {
        Heading(member.name, step = ThemeTypeStepName.label)
        CodeText(member.code)
        MemberStatusLabel(member.status)
        member.plan.title?.let { BodyText(AppText.walletMemberPlan(it)) }
        val covered = member.plan.categories + member.plan.items
        if (member.plan.discountPercent > 0 && (member.plan.allItems || covered.isNotEmpty())) {
            val percent = member.plan.discountPercent.toString()
            BodyText(if (member.plan.allItems) AppText.staffDiscountAll(percent) else AppText.staffDiscountSome(percent, covered.joinToString(", ")))
        }
        for (price in member.plan.prices) {
            when (price) {
                is MemberPriceFixed -> AmountRow("${price.name}, ${AppText.commonMinutes(price.minutes.toString())}", price.price.text)
                is MemberPriceDiscount -> AmountRow(price.name, AppText.homePercentOff(price.discountPercent.toString()))
                is MemberPrice.Unknown -> {}
            }
        }
        Dates.instant(member.expiresAt)?.let { MutedText(AppText.walletValidUntil(Dates.moment(it, timeZone, time = false))) }
        MutedText(member.email)
    }
}

// For the owner: the shop's sets of opening hours, the one in force marked, another put in force once confirmed.
@Composable
private fun HoursSection(hours: HoursModel, shop: Shop) {
    val scope = rememberCoroutineScope()
    ShopCard {
        Heading(AppText.staffHours, step = ThemeTypeStepName.label)
        MutedText(AppText.staffHoursText)
        for (option in shop.openingHours.schedules) {
            Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                BodyText(option.name ?: option.id, Modifier.weight(1f))
                Spacer(Modifier.width(8.dp))
                if (option.id == shop.openingHours.schedule) {
                    StatusLabel(AppText.staffInForce, Modifier.testTag("hours-in-force-${option.id}"), tone = Color.statusSuccess)
                } else {
                    TextButton(onClick = { hours.asking = option }, enabled = !hours.busy, modifier = Modifier.testTag("hours-use-${option.id}")) {
                        Text(AppText.staffUseHours, style = ThemeTypeStepName.bodySmall.style())
                    }
                }
            }
        }
        HorizontalDivider(color = Color.borderDefault)
        OpeningHoursList(shop.openingHours.days)
    }
    hours.switched?.let { Notice(it, Color.statusSuccess) }
    hours.failure?.let { Notice(it) }
    if (hours.busy) Busy()
    hours.asking?.let { option ->
        AlertDialog(
            onDismissRequest = { hours.asking = null },
            title = { Text(AppText.staffSwitchQuestion(option.name ?: option.id)) },
            text = { Text(AppText.staffSwitchText) },
            confirmButton = {
                TextButton(onClick = {
                    hours.asking = null
                    scope.launch { hours.choose(option) }
                }, modifier = Modifier.testTag("hours-switch")) { Text(AppText.staffSwitch, color = Color.actionPrimary) }
            },
            dismissButton = {
                TextButton(onClick = { hours.asking = null }, modifier = Modifier.testTag("hours-keep")) { Text(AppText.staffKeepHours, color = Color.actionPrimary) }
            },
            containerColor = Color.surfaceDefault, titleContentColor = Color.textSecondary, textContentColor = Color.textPrimary,
        )
    }
}
