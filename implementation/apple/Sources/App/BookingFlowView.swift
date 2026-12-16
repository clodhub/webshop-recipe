import SwiftUI

extension BookingCalendarStyle {
    // booking-calendar's views in the shop's look.
    static var shop: BookingCalendarStyle {
        BookingCalendarStyle(text: ShopTheme.Colour.text, muted: ShopTheme.Colour.muted, accent: ShopTheme.Colour.accent, onAccent: ShopTheme.Colour.onAccent,
                             border: ShopTheme.Colour.border, surface: ShopTheme.Colour.surface, booked: ShopTheme.Colour.raised, corner: ShopTheme.Radius.md)
    }
}

extension BookingCalendarLabels {
    static var shop: BookingCalendarLabels {
        BookingCalendarLabels(bookable: AppText.bookingDayBookable, closed: AppText.bookingDayClosed, byAppointment: AppText.bookingDayByAppointment,
                              tooSoon: AppText.bookingDayTooSoon, tooShort: AppText.bookingDayTooShort, booked: AppText.bookingDayBooked,
                              previousMonth: AppText.bookingPreviousMonth, nextMonth: AppText.bookingNextMonth)
    }
}

// The booking, step by step, in a sheet over the item: day, time, details, summary and payment, then the confirmation.
struct BookingFlowView: View {
    @Bindable var model: BookingModel
    let wallet: WalletModel
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var addingToCalendar = false

    var body: some View {
        NavigationStack {
            Column {
                VStack(alignment: .leading, spacing: 4) {
                    Text(AppText.bookingTitle(service: model.item.title)).heading(ShopTheme.Scale.h2)
                    Text(model.option.label).mutedText()
                    if model.step != .done {
                        Text(AppText.bookingStep(number: String(model.stepNumber), count: "5")).mutedText().accessibilityIdentifier("booking-step")
                    }
                }
                step
                if let failure = model.failure { Notice(text: failure) }
                if let notice = model.notice { Notice(text: notice, tone: ShopTheme.Colour.info) }
                if model.busy { ProgressView().tint(ShopTheme.Colour.accent).frame(maxWidth: .infinity) }
            }
            .shopScreen()
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(model.step == .done ? AppText.commonDone : AppText.commonClose) { dismiss() }
                        .accessibilityIdentifier("booking-close")
                }
            }
        }
        .tint(ShopTheme.Colour.accent)
        .task {
            model.openPage = { openURL($0) }
            await model.start()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await model.checkPayment() } }
        }
        #if canImport(EventKitUI)
        .sheet(isPresented: $addingToCalendar) {
            if let entry = model.calendarEntry {
                CalendarEntrySheet(entry: entry) { _ in addingToCalendar = false }.ignoresSafeArea()
            }
        }
        #endif
    }

    @ViewBuilder private var step: some View {
        switch model.step {
        case .day: dayStep
        case .time: timeStep
        case .details: detailsStep
        case .summary: summaryStep
        case .verify: VerificationView(model: model.verification) { await model.verified() }
        case .paying: PaymentWait(check: { await model.checkPayment(asked: true) }, again: model.openPaymentPageAgain)
        case .done: doneStep
        }
    }

    private var dayStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(AppText.bookingDay).heading()
            BookingMonthView(grid: monthGrid(month: model.month, firstWeekday: Dates.firstWeekday), locale: Texts.locale, statuses: model.statuses,
                             selected: model.date, months: model.months, style: .shop, labels: .shop,
                             onSelect: { day in Task { await model.choose(day: day) } },
                             onMonth: { month in Task { await model.show(month: month) } })
                .disabled(model.busy)
        }
    }

    private var timeStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            back(to: .day)
            Text(AppText.bookingTime).heading()
            if let date = model.date {
                Text(AppText.bookingTimes(date: Dates.day(date))).mutedText()
                if model.slots.isEmpty {
                    Text(AppText.bookingNoTimes).bodyText(ShopTheme.Colour.muted)
                } else {
                    // booking-calendar shows each time as it is given, so it is given as the device shows times; the chosen one
                    // goes back to the shop's HH:MM.
                    let shown = Dictionary(model.slots.map { (Dates.time($0.time), $0.time) }) { first, _ in first }
                    BookingTimesView(times: model.slots.map { Dates.time($0.time) }, selected: model.time.map { Dates.time($0) },
                                     label: AppText.bookingTimes(date: Dates.day(date)), columns: sizeClass == .regular ? 6 : 3, style: .shop,
                                     onSelect: { model.choose(time: shown[$0] ?? $0) })
                }
            }
        }
    }

    private var detailsStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            back(to: .time)
            Text(AppText.bookingDetails).heading()
            if let date = model.date, let time = model.time {
                Text(AppText.commonDateAtTime(date: Dates.day(date), time: Dates.time(time))).bodyText(ShopTheme.Colour.textSoft)
            }
            ShopField(label: AppText.bookingName, text: $model.name, kind: .name, identifier: "booking-name")
            ShopField(label: AppText.bookingPhone, text: $model.phone, kind: .phone, identifier: "booking-phone")
            ShopField(label: AppText.bookingEmail, text: $model.email, kind: .email, identifier: "booking-email")
            ShopField(label: AppText.bookingMessage, text: $model.message, identifier: "booking-message")
            if model.shop.features.memberPricing {
                ShopField(label: AppText.bookingMemberCode, text: $model.memberCode, identifier: "booking-member-code")
            }
            if model.shop.features.giftCards {
                ShopField(label: AppText.bookingGiftCardCode, text: $model.giftCardCode, identifier: "booking-gift-card-code")
            }
            Button(AppText.commonContinue) { Task { await model.review() } }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(model.busy)
                .accessibilityIdentifier("booking-continue")
        }
    }

    @ViewBuilder private var summaryStep: some View {
        if let quote = model.quote, let date = model.date, let time = model.time {
            VStack(alignment: .leading, spacing: 12) {
                back(to: .details)
                Text(AppText.bookingSummary).heading()
                Card {
                    Text(AppText.commonDateAtTime(date: Dates.day(date), time: Dates.time(time))).bodyText()
                    ForEach(quote.lines, id: \.itemSlug) { line in
                        AmountRow(label: "\(line.itemName), \(AppText.commonMinutes(count: String(line.minutes)))", amount: line.price.text)
                    }
                    if quote.member.status == .applied {
                        AmountRow(label: AppText.bookingMemberSaving, amount: quote.member.saving.text)
                    }
                    if quote.giftCard.status == .applied {
                        AmountRow(label: AppText.bookingGiftCard, amount: quote.giftCard.value.text)
                    }
                    Divider().overlay(ShopTheme.Colour.border)
                    AmountRow(label: AppText.bookingTotal, amount: quote.total.text, strong: true)
                    AmountRow(label: AppText.bookingDeposit, amount: quote.deposit.text)
                    AmountRow(label: AppText.bookingBalance, amount: quote.balance.text)
                    if quote.deposit.amount > 0, let until = Dates.instant(quote.freeCancellationUntil) {
                        Text(freeCancellationText(until: until, timeZone: model.shop.timeZone)).mutedText()
                            .accessibilityIdentifier("booking-free-cancellation")
                    }
                }
                if model.nothingToPay {
                    Button(AppText.bookingBook) { Task { await model.book() } }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(model.busy)
                        .accessibilityIdentifier("booking-confirm")
                } else {
                    Button(AppText.bookingPay(amount: quote.deposit.text)) { Task { await model.book() } }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(model.busy)
                        .accessibilityIdentifier("booking-pay")
                    Text(AppText.paymentInBrowser).mutedText()
                }
            }
        }
    }

    @ViewBuilder private var doneStep: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label(AppText.bookingDoneTitle, systemImage: "checkmark.circle.fill")
                .font(.shop(ShopTheme.Scale.h2))
                .foregroundStyle(ShopTheme.Colour.success)
                .accessibilityIdentifier("booking-done")
            if let booking = model.booking {
                Text(AppText.bookingDoneText(services: booking.services.map(\.itemName).joined(separator: ", "), date: Dates.day(booking.date), time: Dates.time(booking.time)))
                    .bodyText()
                BookingCard(booking: booking)
            }
            #if canImport(EventKitUI)
            if model.calendarEntry != nil {
                Button { addingToCalendar = true } label: { Label(AppText.bookingAddToCalendar, systemImage: "calendar.badge.plus") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("booking-add-to-calendar")
            }
            #endif
            switch model.reminders {
            case .offered?:
                Button { Task { await model.askForReminders() } } label: { Label(AppText.bookingRemindMe, systemImage: "bell") }
                    .buttonStyle(SecondaryButtonStyle())
                    .accessibilityIdentifier("booking-remind-me")
            case .on?:
                Text(AppText.bookingRemindersOn).mutedText().accessibilityIdentifier("booking-reminders")
            case .off?:
                Text(AppText.bookingRemindersOff).mutedText().accessibilityIdentifier("booking-reminders")
            case nil:
                EmptyView()
            }
            Button(AppText.commonDone) { dismiss() }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("booking-finish")
        }
    }

    private func back(to step: BookingModel.Step) -> some View {
        Button {
            model.failure = nil
            model.step = step
        } label: {
            Label(AppText.commonBack, systemImage: "chevron.left").font(.shop(ShopTheme.Scale.bodySmall))
        }
        .foregroundStyle(ShopTheme.Colour.accent)
        .accessibilityIdentifier("booking-back")
    }
}

// Waiting while the customer pays in the browser; coming back to the app checks again by itself.
struct PaymentWait: View {
    let check: () async -> Void
    let again: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(AppText.paymentWaitingTitle).heading()
            Text(AppText.paymentWaitingText).bodyText(ShopTheme.Colour.textSoft)
            Button(AppText.paymentCheck) { Task { await check() } }
                .buttonStyle(PrimaryButtonStyle())
                .accessibilityIdentifier("payment-check")
            Button(AppText.paymentOpenAgain, action: again)
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("payment-open-again")
        }
    }
}
