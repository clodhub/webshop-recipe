import Foundation
import Observation

// Booking one length of one service: a day, a time, the customer's details, the quote, the payment, then the confirmation.
// The shop decides every price, free time and rule; the model only carries the customer's choices and the shop's answers.
@MainActor @Observable
final class BookingModel {
    enum Step: Int, CaseIterable {
        case day, time, details, summary, verify, paying, done
    }

    let item: ShopCatalogueHTTP.CatalogueItem
    let option: ShopCatalogueHTTP.PriceOption
    @ObservationIgnored let shop: ShopHTTP.Shop
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored private let wallet: WalletModel
    // Opens an address in the system browser (the app's openURL).
    @ObservationIgnored var openPage: (URL) -> Void = { _ in }
    let verification: EmailVerificationModel

    var step: Step = .day
    var busy = false
    var failure: String?
    var notice: String?

    var month: String
    var months: [String] = []
    var statuses: [String: BookingDayStatus] = [:]
    var date: String?
    var slots: [ReservationsHTTP.Slot] = []
    var time: String?

    var name = ""
    var phone = ""
    var email = ""
    var message = ""
    var memberCode = ""
    var giftCardCode = ""

    var quote: ReservationsHTTP.Quote?
    var created: ReservationsHTTP.BookingCreated?
    var paymentPage: URL?
    var booking: ReservationsHTTP.Booking?

    enum Reminders {
        case offered, on, off
    }

    // The confirmation's reminders: offered the first time, then on or off as the customer chose; nil until known.
    var reminders: Reminders?

    init(item: ShopCatalogueHTTP.CatalogueItem, option: ShopCatalogueHTTP.PriceOption, shop: ShopHTTP.Shop, client: ShopClient, wallet: WalletModel) {
        self.item = item
        self.option = option
        self.shop = shop
        self.client = client
        self.wallet = wallet
        verification = EmailVerificationModel(client: client)
        month = String(Dates.today(in: shop.timeZone).prefix(7))
    }

    var minutes: Int { option.minutes ?? 0 }
    var lines: [ReservationsHTTP.BookingLine] { [ReservationsHTTP.BookingLine(itemSlug: item.slug, minutes: minutes, categorySlug: item.categorySlug)] }
    var nothingToPay: Bool { quote?.deposit.amount == 0 }
    var detailsComplete: Bool { [name, phone, email].allSatisfy { !$0.trimmingCharacters(in: .whitespaces).isEmpty } }

    // The step's number among the five the customer goes through, for "Step 2 of 5".
    var stepNumber: Int { min(step.rawValue, Step.paying.rawValue - 1) + 1 }

    func start() async {
        await show(month: month)
    }

    // A month's bookable days. The first answer names the earliest bookable date, which fixes the months shown.
    func show(month: String) async {
        busy = true
        defer { busy = false }
        do {
            var days = try await bookableDays(month)
            if months.isEmpty {
                months = bookingMonths(earliestDate: days.earliestDate, count: 6)
                if let first = months.first, first > days.month { days = try await bookableDays(first) }
            }
            self.month = days.month
            statuses = Dictionary(days.days.compactMap { day in BookingDayStatus(rawValue: day.status.rawValue).map { (day.date, $0) } },
                                  uniquingKeysWith: { first, _ in first })
            failure = nil
        } catch {
            failure = ShopError.from(error).message
        }
    }

    private func bookableDays(_ month: String) async throws -> OpeningHoursHTTP.BookableDays {
        try await client.get(OpeningHoursHTTP.Operation.availabilityDays, query: ["month": month, "minutes": String(minutes)],
                             as: OpeningHoursHTTP.BookableDays.self).value
    }

    func choose(day: String) async {
        date = day
        time = nil
        busy = true
        defer { busy = false }
        do {
            slots = try await client.get(ReservationsHTTP.Operation.availabilityGet, query: ["date": day, "minutes": String(minutes)],
                                         as: ReservationsHTTP.Availability.self).value.slots
            failure = nil
            step = .time
        } catch {
            failure = ShopError.from(error).message
        }
    }

    func choose(time: String) {
        self.time = time
        failure = nil
        step = .details
    }

    // The details are complete: the shop prices the booking.
    func review() async {
        guard detailsComplete else {
            failure = AppText.commonFillIn
            return
        }
        busy = true
        defer { busy = false }
        do {
            quote = try await client.send(ReservationsHTTP.Operation.bookingQuote,
                                          body: ReservationsHTTP.QuoteRequest(language: client.language, lines: lines, date: date, time: time,
                                                                              memberCode: optional(memberCode), giftCardCode: optional(giftCardCode)),
                                          as: ReservationsHTTP.Quote.self).value
            failure = nil
            step = .summary
        } catch {
            failure = ShopError.from(error).message
        }
    }

    // Books, paying the deposit on the payment provider's page in the browser; a booking with nothing to pay first confirms
    // the customer's email address.
    func book() async {
        guard let date, let time else { return }
        if nothingToPay, !verification.confirmed(email) {
            askForCode()
            return
        }
        busy = true
        defer { busy = false }
        do {
            let request = ReservationsHTTP.BookingRequest(
                language: client.language, lines: lines, date: date, time: time, name: trimmed(name), phone: trimmed(phone), email: trimmed(email),
                message: optional(message), memberCode: optional(memberCode), giftCardCode: optional(giftCardCode),
                verificationToken: verification.confirmed(email) ? verification.token : nil, payment: .checkout)
            let created = try await client.send(ReservationsHTTP.Operation.bookingCreate, body: request, as: ReservationsHTTP.BookingCreated.self).value
            self.created = created
            failure = nil
            await read(created)
            switch created.payment {
            case nil:
                await finish()
            case .checkout(let checkout)?:
                pay(at: URL(string: checkout.url))
            case .simulated(let simulated)?:
                pay(at: shop.simulatedPaymentPage(id: simulated.id))
            case .sheet?, .unknown?:
                failure = AppText.commonFailed
            }
        } catch {
            let refusal = ShopError.from(error)
            switch refusal.code {
            case ReservationsHTTP.ErrorCode.emailNotVerified.rawValue:
                askForCode()
            case ReservationsHTTP.ErrorCode.slotTaken.rawValue:
                await choose(day: date)
                failure = refusal.message
            default:
                failure = refusal.message
            }
        }
    }

    // The address is confirmed: the booking goes ahead.
    func verified() async {
        email = verification.sentTo ?? email
        step = .summary
        await book()
    }

    private func askForCode() {
        if verification.sentTo != email.trimmingCharacters(in: .whitespaces).lowercased() { verification.email = email }
        step = .verify
    }

    private func pay(at page: URL?) {
        guard let page else {
            failure = AppText.commonFailed
            return
        }
        paymentPage = page
        step = .paying
        openPage(page)
    }

    func openPaymentPageAgain() {
        if let paymentPage { openPage(paymentPage) }
    }

    // Back from the browser, or "I have paid": the booking's state says whether the payment arrived.
    func checkPayment(asked: Bool = false) async {
        guard step == .paying, let created else { return }
        busy = true
        defer { busy = false }
        await read(created)
        switch booking?.status {
        case .confirmed?, .completed?:
            notice = nil
            await finish()
        case .pending?:
            notice = asked ? AppText.paymentNotYet : nil
        case .cancelled?, .expired?:
            failure = AppText.paymentExpired
        default:
            break
        }
    }

    // The booking as the shop has it now, into the wallet with its token.
    private func read(_ created: ReservationsHTTP.BookingCreated) async {
        do {
            let fetched = try await client.get(ReservationsHTTP.Operation.bookingGet, path: ["id": created.id], query: ["token": created.token],
                                               as: ReservationsHTTP.Booking.self)
            booking = fetched.value
            wallet.keep(booking: fetched, token: created.token)
        } catch {
            failure = ShopError.from(error).message
        }
    }

    // Booked. A customer asked about reminders before gets them as they chose; the first time, the confirmation offers them
    // (askForReminders), so the question comes with its reason. The system's answer may take a while: the screen does not wait.
    private func finish() async {
        client.clearBookingRequest()
        step = .done
        guard wallet.reminders.asked else {
            reminders = .offered
            return
        }
        Task { await settle(await wallet.reminders.allowed()) }
    }

    func askForReminders() async {
        reminders = nil
        await settle(await wallet.reminders.askOnce())
    }

    private func settle(_ allowed: Bool) async {
        reminders = allowed ? .on : .off
        if allowed { await wallet.remind() }
    }

    var calendarEntry: CalendarEntry? {
        booking.flatMap { bookingCalendarEntry($0, shop: shop) }
    }

    private func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    private func optional(_ text: String) -> String? { trimmed(text).isEmpty ? nil : trimmed(text) }
}
