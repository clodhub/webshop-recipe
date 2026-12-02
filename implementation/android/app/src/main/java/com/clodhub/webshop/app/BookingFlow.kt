package com.clodhub.webshop.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.clodhub.bookingcalendar.BookingCalendarLabels
import com.clodhub.bookingcalendar.BookingCalendarStyle
import com.clodhub.bookingcalendar.BookingMonthView
import com.clodhub.bookingcalendar.BookingTimesView
import com.clodhub.bookingcalendar.monthGrid
import com.clodhub.devicecalendar.DeviceCalendar
import com.clodhub.theme.ThemeTokens
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.webshop.api.reservations.DiscountStatus
import com.clodhub.webshop.api.reservations.GiftCardStatus
import kotlinx.coroutines.launch

// booking-calendar's views in the shop's look.
val shopCalendarStyle: BookingCalendarStyle
    get() = BookingCalendarStyle(text = Color.textPrimary, muted = Color.textMuted, accent = Color.actionPrimary, onAccent = Color.actionOnPrimary,
        border = Color.textMuted, surface = Color.surfaceDefault, booked = Color.surfaceRaised, corner = ThemeTokens.current.radius.control.dp)

val shopCalendarLabels: BookingCalendarLabels
    get() = BookingCalendarLabels(bookable = AppText.bookingDayBookable, closed = AppText.bookingDayClosed, byAppointment = AppText.bookingDayByAppointment,
        tooSoon = AppText.bookingDayTooSoon, tooShort = AppText.bookingDayTooShort, booked = AppText.bookingDayBooked,
        previousMonth = AppText.bookingPreviousMonth, nextMonth = AppText.bookingNextMonth)

// The booking, step by step, over the tabs: day, time, details, summary and payment, then the confirmation.
@Composable
fun BookingFlow(model: BookingModel, wide: Boolean, close: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val sheet = rememberSheetPresenter { outcome -> scope.launch { model.sheetFinished(outcome) } }
    LaunchedEffect(model, sheet) {
        model.openPage = { if (!openPaymentPage(context, it)) model.failure = AppText.commonFailed }
        model.presentSheet = sheet::present
        if (model.months.isEmpty()) model.start()
    }
    // Back from the browser or the sheet: the booking's state says whether the payment arrived.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { model.checkPayment() } }
    BackHandler {
        when (model.step) {
            BookingModel.Step.TIME -> model.step = BookingModel.Step.DAY
            BookingModel.Step.DETAILS -> model.step = BookingModel.Step.TIME
            BookingModel.Step.SUMMARY -> model.step = BookingModel.Step.DETAILS
            else -> close()
        }
    }
    val done = model.step == BookingModel.Step.DONE
    Screen("", actions = {
        BarAction(if (done) AppText.commonDone else AppText.commonClose, "booking-close", onClick = close)
    }) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Heading(AppText.bookingTitle(model.item.title), step = ThemeTypeStepName.heading)
            MutedText(model.option.label)
            if (!done) MutedText(AppText.bookingStep(model.stepNumber.toString(), "5"), Modifier.testTag("booking-step"))
        }
        when (model.step) {
            BookingModel.Step.DAY -> DayStep(model)
            BookingModel.Step.TIME -> TimeStep(model, wide)
            BookingModel.Step.DETAILS -> DetailsStep(model)
            BookingModel.Step.SUMMARY -> SummaryStep(model)
            BookingModel.Step.VERIFY -> VerificationView(model.verification) { model.verified() }
            BookingModel.Step.PAYING -> PaymentWait(model.paying, model.confirming, quote = model.quote?.deposit?.text ?: "", check = { scope.launch { model.checkPayment(asked = true) } },
                again = model::pay)
            BookingModel.Step.DONE -> DoneStep(model, close)
        }
        model.failure?.let { Notice(it) }
        model.notice?.let { Notice(it, Color.statusInfo) }
        if (model.busy) Busy()
    }
    val simulated = model.paying as? Paying.Simulated
    if (model.simulatedOpen && simulated != null) {
        SimulatedSheet(simulated.amount, pay = model::settleSimulated, onOutcome = { scope.launch { model.sheetFinished(it) } })
    }
}

@Composable
private fun DayStep(model: BookingModel) {
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Heading(AppText.bookingDay)
        BookingMonthView(
            grid = monthGrid(model.month, Dates.firstWeekday), locale = Texts.locale, style = shopCalendarStyle, labels = shopCalendarLabels,
            onSelect = { day -> if (!model.busy) scope.launch { model.chooseDay(day) } },
            statuses = model.statuses, selected = model.date, months = model.months,
            onMonth = { month -> if (!model.busy) scope.launch { model.show(month) } },
        )
    }
}

@Composable
private fun BackStep(model: BookingModel, to: BookingModel.Step) {
    TextButton(onClick = {
        model.failure = null
        model.step = to
    }, modifier = Modifier.testTag("booking-back")) {
        Icon(painterResource(R.drawable.ic_back), contentDescription = null, tint = Color.actionPrimary, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(4.dp))
        Text(AppText.commonBack, color = Color.actionPrimary, style = ThemeTypeStepName.bodySmall.style())
    }
}

@Composable
private fun TimeStep(model: BookingModel, wide: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        BackStep(model, BookingModel.Step.DAY)
        Heading(AppText.bookingTime)
        val date = model.date
        if (date != null) {
            MutedText(AppText.bookingTimes(Dates.day(date)))
            if (model.slots.isEmpty()) {
                BodyText(AppText.bookingNoTimes, colour = Color.textMuted)
            } else {
                // booking-calendar shows each time as it is given, so it is given as the device shows times; the chosen one goes back to
                // the shop's HH:MM.
                val shown = model.slots.associate { Dates.time(it.time) to it.time }
                BookingTimesView(times = shown.keys.toList(), label = AppText.bookingTimes(Dates.day(date)), style = shopCalendarStyle,
                    onSelect = { model.chooseTime(shown[it] ?: it) }, selected = model.time?.let { Dates.time(it) }, columns = if (wide) 6 else 3)
            }
        }
    }
}

@Composable
private fun DetailsStep(model: BookingModel) {
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        BackStep(model, BookingModel.Step.TIME)
        Heading(AppText.bookingDetails)
        val date = model.date
        val time = model.time
        if (date != null && time != null) BodyText(AppText.commonDateAtTime(Dates.day(date), Dates.time(time)), colour = Color.textSecondary)
        ShopField(AppText.bookingName, model.name, { model.name = it }, "booking-name", FieldKind.NAME)
        ShopField(AppText.bookingPhone, model.phone, { model.phone = it }, "booking-phone", FieldKind.PHONE)
        ShopField(AppText.bookingEmail, model.email, { model.email = it }, "booking-email", FieldKind.EMAIL)
        ShopField(AppText.bookingMessage, model.message, { model.message = it }, "booking-message")
        if (model.shop.features.memberPricing) ShopField(AppText.bookingMemberCode, model.memberCode, { model.memberCode = it }, "booking-member-code", FieldKind.CODE)
        if (model.shop.features.giftCards) ShopField(AppText.bookingGiftCardCode, model.giftCardCode, { model.giftCardCode = it }, "booking-gift-card-code", FieldKind.CODE)
        PrimaryButton(AppText.commonContinue, Modifier.testTag("booking-continue"), enabled = !model.busy) { scope.launch { model.review() } }
    }
}

@Composable
private fun SummaryStep(model: BookingModel) {
    val scope = rememberCoroutineScope()
    val quote = model.quote
    val date = model.date
    val time = model.time
    if (quote != null && date != null && time != null) Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        BackStep(model, BookingModel.Step.DETAILS)
        Heading(AppText.bookingSummary)
        ShopCard {
            BodyText(AppText.commonDateAtTime(Dates.day(date), Dates.time(time)))
            for (line in quote.lines) AmountRow("${line.itemName}, ${AppText.commonMinutes(line.minutes.toString())}", line.price.text)
            if (quote.member.status == DiscountStatus.Applied) AmountRow(AppText.bookingMemberSaving, quote.member.saving.text)
            if (quote.giftCard.status == GiftCardStatus.Applied) AmountRow(AppText.bookingGiftCard, quote.giftCard.value.text)
            HorizontalDivider(color = Color.borderDefault)
            AmountRow(AppText.bookingTotal, quote.total.text, strong = true)
            AmountRow(AppText.bookingDeposit, quote.deposit.text)
            AmountRow(AppText.bookingBalance, quote.balance.text)
            if (quote.deposit.amount > 0) {
                Dates.instant(quote.freeCancellationUntil)?.let { MutedText(freeCancellationText(it, model.shop.timeZone), Modifier.testTag("booking-free-cancellation")) }
            }
        }
        if (model.nothingToPay) {
            PrimaryButton(AppText.bookingBook, Modifier.testTag("booking-confirm"), enabled = !model.busy) { scope.launch { model.book() } }
        } else {
            PrimaryButton(AppText.bookingPay(quote.deposit.text), Modifier.testTag("booking-pay"), enabled = !model.busy) { scope.launch { model.book() } }
            if (model.sheetOffered) {
                SecondaryButton(AppText.paymentOtherWays, Modifier.testTag("booking-other-ways"), enabled = !model.busy) { scope.launch { model.book(PayWay.PAGE) } }
            }
            MutedText(AppText.paymentInBrowser)
        }
    }
}

@Composable
private fun DoneStep(model: BookingModel, close: () -> Unit) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var noCalendar by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.testTag("booking-done").semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(R.drawable.ic_done), contentDescription = null, tint = Color.statusSuccess, modifier = Modifier.size(28.dp))
            Spacer(Modifier.width(8.dp))
            Heading(AppText.bookingDoneTitle, step = ThemeTypeStepName.heading, colour = Color.statusSuccess)
        }
        model.booking?.let { booking ->
            BodyText(AppText.bookingDoneText(booking.services.joinToString(", ") { it.itemName }, Dates.day(booking.date), Dates.time(booking.time)))
            BookingCard(booking)
        }
        model.calendarEntry?.let { entry ->
            SecondaryButton(AppText.bookingAddToCalendar, Modifier.testTag("booking-add-to-calendar"), icon = R.drawable.ic_calendar) {
                noCalendar = !DeviceCalendar.add(context, entry)
            }
            if (noCalendar) Notice(AppText.bookingNoCalendar, Color.statusInfo)
        }
        when (model.reminders) {
            BookingModel.Reminders.OFFERED -> SecondaryButton(AppText.bookingRemindMe, Modifier.testTag("booking-remind-me"), icon = R.drawable.ic_reminder) {
                scope.launch { model.askForReminders() }
            }
            BookingModel.Reminders.ON -> MutedText(AppText.bookingRemindersOn, Modifier.testTag("booking-reminders"))
            BookingModel.Reminders.OFF -> MutedText(AppText.bookingRemindersOff, Modifier.testTag("booking-reminders"))
            null -> {}
        }
        PrimaryButton(AppText.commonDone, Modifier.testTag("booking-finish"), onClick = close)
    }
}

// Waiting for the payment. On the payment page in the browser: coming back to the app checks again by itself. In the sheet:
// the customer closed it unpaid and can pay again, or paid and the shop is confirming it.
@Composable
fun PaymentWait(paying: Paying?, confirming: Boolean, quote: String, check: () -> Unit, again: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Heading(AppText.paymentWaitingTitle)
        when {
            paying is Paying.Page || paying == null -> {
                BodyText(AppText.paymentWaitingText, colour = Color.textSecondary)
                PrimaryButton(AppText.paymentCheck, Modifier.testTag("payment-check"), onClick = check)
                SecondaryButton(AppText.paymentOpenAgain, Modifier.testTag("payment-open-again"), onClick = again)
            }
            confirming -> {
                BodyText(AppText.paymentConfirming, Modifier.testTag("payment-confirming"), colour = Color.textSecondary)
                Busy()
            }
            else -> {
                BodyText(AppText.paymentSheetWaiting, colour = Color.textSecondary)
                PrimaryButton(AppText.bookingPay(quote), Modifier.testTag("payment-pay-again"), onClick = again)
                SecondaryButton(AppText.paymentCheck, Modifier.testTag("payment-check"), onClick = check)
            }
        }
    }
}
