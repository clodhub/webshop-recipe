import XCTest
@testable import Shop

@MainActor
final class BookingModelTests: ShopTestCase {
    private var opened: [URL] = []

    private var pauses = 0

    // Example service 1, 60 minutes, as the catalogue has it, at the example shop or another.
    private func model(at shop: ShopHTTP.Shop? = nil) throws -> BookingModel {
        let catalogue = try FixtureTransport.value("shop-catalogue/catalogue-get.es", as: ShopCatalogueHTTP.Catalogue.self)
        let item = try XCTUnwrap(catalogue.categories.flatMap(\.items).first { $0.slug == "example-service-1" })
        let option = try XCTUnwrap(item.options.first { $0.minutes == 60 })
        let booking = BookingModel(item: item, option: option, shop: shop ?? self.shop, client: client, wallet: wallet, sheet: sheet)
        booking.openPage = { [unowned self] in opened.append($0) }
        booking.pause = { [unowned self] _ in pauses += 1 }
        booking.verification.now = { [now] in now }
        return booking
    }

    // The deposit's booking, answered with the payment given.
    private func created(paying payment: [String: Any]) throws -> FixtureTransport.Answer {
        try FixtureTransport.answer("reservations/booking-create.deposit", changing: ["payment": payment])
    }

    // Day, time and details as booking-create.deposit's request has them.
    private func chosen(_ booking: BookingModel) async throws {
        try transport.queue("opening-hours/availability-days.month", "reservations/availability-get.day")
        await booking.start()
        XCTAssertEqual(booking.statuses["2027-03-01"], .bookable)
        XCTAssertEqual(booking.statuses["2027-03-07"], .closed)
        XCTAssertEqual(booking.months.first, "2026-11", "the months start at the earliest bookable date")
        await booking.choose(day: "2027-03-01")
        XCTAssertEqual(booking.step, .time)
        XCTAssertEqual(booking.slots.first?.time, "09:00")
        booking.choose(time: "09:00")
        XCTAssertEqual(booking.step, .details)
        await booking.review()
        XCTAssertEqual(booking.failure, AppText.commonFillIn, "name, phone and email are needed")
        booking.name = "Sam Example"
        booking.phone = "+34 600 000 001"
        booking.email = "deposit@example.com"
    }

    func testADepositIsPaidOnThePaymentPageAndTheReturnConfirmsTheBooking() async throws {
        let booking = try model()
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.deposit", "reservations/booking-get.pending")
        await booking.review()
        XCTAssertEqual(booking.step, .summary)
        XCTAssertFalse(booking.nothingToPay)
        XCTAssertEqual(booking.quote?.deposit.text, "€25")

        // Other ways to pay: the provider's page in the browser, here the simulated shop's own.
        await booking.book(way: .page)
        XCTAssertNil(booking.failure)
        XCTAssertTrue(sheet.requests.isEmpty)
        XCTAssertEqual(booking.step, .paying)
        XCTAssertEqual(opened.map(\.absoluteString), ["https://www.example.com/simulated-checkout?id=cs_sim_000000000000000000000004"])
        let sent = transport.body(of: transport.requests.count - 2)
        XCTAssertEqual(sent["payment"] as? String, "checkout")
        XCTAssertEqual(sent["date"] as? String, "2027-03-01")
        XCTAssertEqual(sent["time"] as? String, "09:00")
        XCTAssertEqual(sent["email"] as? String, "deposit@example.com")
        XCTAssertEqual((sent["lines"] as? [[String: Any]])?.first?["itemSlug"] as? String, "example-service-1")
        XCTAssertNil(sent["verificationToken"])
        XCTAssertEqual(wallet.bookings.first?.booking.status, .pending)
        XCTAssertEqual(wallet.bookings.first?.token, "00000000-0000-4000-8000-000000000004")

        // Back in front before paying: still waiting.
        try transport.queue("reservations/booking-get.pending")
        await booking.checkPayment(asked: true)
        XCTAssertEqual(booking.step, .paying)
        XCTAssertEqual(booking.notice, AppText.paymentNotYet)

        try transport.queue("reservations/booking-get.confirmed")
        await booking.checkPayment()
        XCTAssertEqual(booking.step, .done)
        XCTAssertEqual(wallet.bookings.first?.booking.status, .confirmed)
        XCTAssertEqual(wallet.nextBooking?.id, "6a1f00000000000000000006")
        XCTAssertEqual(center.asked, 0, "the first time, the customer asks for reminders on the confirmation")
        XCTAssertEqual(booking.reminders, .offered)
        await booking.askForReminders()
        XCTAssertEqual(center.asked, 1)
        XCTAssertEqual(booking.reminders, .on)
        XCTAssertEqual(center.scheduled.map(\.identifier).sorted(), ["booking-6a1f00000000000000000006-120", "booking-6a1f00000000000000000006-1440"])
        XCTAssertTrue(center.scheduled.first?.content.title.contains("Example Shop") == true)
        XCTAssertEqual(transport.pending, 0)
    }

    func testABookingWithNothingToPayConfirmsTheEmailAddressFirst() async throws {
        let booking = try model()
        try await chosen(booking)
        var free = try FixtureTransport.answer("reservations/booking-quote.deposit")
        var quote = try JSONDecoder().decode(ReservationsHTTP.Quote.self, from: free.body)
        quote.deposit = ReservationsHTTP.Money(amount: 0, currency: "EUR", text: "€0")
        free = FixtureTransport.Answer(method: free.method, path: free.path, status: free.status, body: try JSONEncoder().encode(quote))
        transport.queue(free)
        await booking.review()
        XCTAssertTrue(booking.nothingToPay)

        let before = transport.requests.count
        await booking.book()
        XCTAssertEqual(booking.step, .verify, "no booking is sent before the address is confirmed")
        XCTAssertEqual(transport.requests.count, before)
        XCTAssertEqual(booking.verification.email, "deposit@example.com")

        try transport.queue("email-verification/verification-send.sent", "email-verification/verification-confirm.confirmed", "reservations/booking-create.gift-card")
        transport.queue(try FixtureTransport.answer("reservations/booking-get.confirmed", path: "/bookings/6a1f00000000000000000007"))
        booking.verification.email = "BUYER@EXAMPLE.COM"
        await booking.verification.send()
        XCTAssertEqual(booking.verification.sentTo, "buyer@example.com")
        booking.verification.code = "K7QM4X"
        let confirmed = await booking.verification.confirm()
        XCTAssertTrue(confirmed)
        await booking.verified()
        XCTAssertEqual(booking.step, .done)
        let sent = transport.body(of: transport.requests.count - 2)
        XCTAssertEqual(sent["verificationToken"] as? String, "YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV1")
        XCTAssertEqual(sent["email"] as? String, "buyer@example.com")
        XCTAssertTrue(opened.isEmpty, "nothing to pay opens no payment page")
        XCTAssertEqual(transport.pending, 0)
    }

    func testTheShopAskingForAConfirmedAddressLeadsToTheCode() async throws {
        let booking = try model()
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.email-not-verified")
        await booking.review()
        await booking.book()
        XCTAssertEqual(booking.step, .verify)
        XCTAssertNil(booking.failure)
    }

    func testATakenTimeGoesBackToTheDaysFreeTimes() async throws {
        let booking = try model()
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit", "reservations/booking-create.slot-taken", "reservations/availability-get.day")
        await booking.review()
        await booking.book()
        XCTAssertEqual(booking.step, .time)
        XCTAssertEqual(booking.failure, "Someone else has just taken that time. Please choose another one.")
        XCTAssertNil(booking.time)
    }

    func testASimulatedShopsDepositIsPaidInTheSimulatedSheet() async throws {
        try XCTSkipUnless(PaymentSheets.available, "the app without the payments slot has no sheet")
        let booking = try model()
        try await chosen(booking)
        XCTAssertTrue(shop.paysInSheet, "a simulated shop offers its simulated sheet")
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "simulated", "id": "pi_sim_000000000000000000000003"]))
        try transport.queue("reservations/booking-get.pending", "payments/payment-simulate.sheet-paid", "reservations/booking-get.confirmed")
        await booking.review()
        await booking.book()
        XCTAssertNil(booking.failure)
        XCTAssertEqual(booking.step, .done)
        let sent = transport.body(of: transport.requests.count - 4)
        XCTAssertEqual(sent["payment"] as? String, "sheet")
        XCTAssertEqual(sent["sheetApiVersion"] as? String, PaymentSheets.apiVersion)
        XCTAssertNotNil(PaymentSheets.apiVersion)
        guard case .simulated(let amount, _)? = sheet.requests.first else { return XCTFail("the simulated sheet was shown") }
        XCTAssertEqual(amount, "€25")
        XCTAssertEqual(transport.requests[transport.requests.count - 2].url?.path, "/api/v1/payments/pi_sim_000000000000000000000003/simulate")
        XCTAssertEqual(transport.body(of: transport.requests.count - 2)["action"] as? String, "pay")
        XCTAssertTrue(opened.isEmpty)
        XCTAssertEqual(wallet.bookings.first?.booking.status, .confirmed)
        XCTAssertEqual(transport.pending, 0)
    }

    func testALiveShopsDepositIsPaidInStripesSheetAndTheWebhookConfirmsIt() async throws {
        try XCTSkipUnless(PaymentSheets.available, "the app without the payments slot has no sheet")
        let booking = try model(at: liveShop())
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "sheet", "clientSecret": "pi_1_secret_2", "customer": "cus_1", "ephemeralKey": "ek_test_1"]))
        // Read once on creation, then until the payment's event has confirmed the booking.
        try transport.queue("reservations/booking-get.pending", "reservations/booking-get.pending", "reservations/booking-get.pending",
                            "reservations/booking-get.confirmed")
        await booking.review()
        await booking.book()
        XCTAssertNil(booking.failure)
        XCTAssertEqual(booking.step, .done)
        XCTAssertTrue(booking.sheetPaid)
        XCTAssertEqual(pauses, 2, "a second between readings")
        guard case let .stripe(key, secret, customer, ephemeralKey, payerName, payerEmail)? = sheet.requests.first else {
            return XCTFail("Stripe's sheet was shown")
        }
        XCTAssertEqual([key, secret, customer, ephemeralKey], ["pk_test_example", "pi_1_secret_2", "cus_1", "ek_test_1"])
        XCTAssertEqual(payerName, "Sam Example")
        XCTAssertEqual(payerEmail, "deposit@example.com")
        XCTAssertEqual(transport.body(of: 3)["payment"] as? String, "sheet")
        XCTAssertEqual(transport.pending, 0)
    }

    func testAClosedOrDeclinedSheetKeepsTheBookingToPayAgain() async throws {
        try XCTSkipUnless(PaymentSheets.available, "the app without the payments slot has no sheet")
        let booking = try model(at: liveShop())
        try await chosen(booking)
        sheet.outcomes = [.cancelled, .failed("Your card has insufficient funds."), .completed]
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "sheet", "clientSecret": "pi_1_secret_2", "customer": "cus_1", "ephemeralKey": "ek_test_1"]))
        try transport.queue("reservations/booking-get.pending")
        await booking.review()
        await booking.book()
        XCTAssertEqual(booking.step, .paying)
        XCTAssertFalse(booking.sheetPaid)
        XCTAssertNil(booking.failure, "closing the sheet is no failure")
        await booking.pay()
        XCTAssertEqual(booking.failure, "Your card has insufficient funds.")
        XCTAssertEqual(booking.step, .paying)
        try transport.queue("reservations/booking-get.confirmed")
        await booking.pay()
        XCTAssertNil(booking.failure)
        XCTAssertEqual(booking.step, .done)
        XCTAssertEqual(sheet.requests.count, 3, "the same payment, presented again")
        XCTAssertEqual(transport.requests.filter { $0.httpMethod == "POST" && $0.url?.path == "/api/v1/bookings" }.count, 1)
        XCTAssertEqual(transport.pending, 0)
    }

    func testAPaymentTheShopHasNotConfirmedYetWaitsForIHavePaid() async throws {
        try XCTSkipUnless(PaymentSheets.available, "the app without the payments slot has no sheet")
        let booking = try model(at: liveShop())
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "sheet", "clientSecret": "pi_1_secret_2", "customer": "cus_1", "ephemeralKey": "ek_test_1"]))
        for _ in 0...BookingModel.confirmationReads { try transport.queue("reservations/booking-get.pending") }
        await booking.review()
        await booking.book()
        XCTAssertEqual(booking.step, .paying)
        XCTAssertTrue(booking.sheetPaid)
        XCTAssertFalse(booking.confirming)
        XCTAssertEqual(booking.notice, AppText.paymentNotYet)
        XCTAssertEqual(pauses, BookingModel.confirmationReads - 1)
        try transport.queue("reservations/booking-get.confirmed")
        await booking.checkPayment(asked: true)
        XCTAssertEqual(booking.step, .done)
        XCTAssertEqual(transport.pending, 0)
    }

    func testOtherWaysToPayOpenTheProvidersPageForALiveShop() async throws {
        let booking = try model(at: liveShop())
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "checkout", "url": "https://checkout.stripe.com/c/pay/cs_test_1"]))
        try transport.queue("reservations/booking-get.pending")
        await booking.review()
        await booking.book(way: .page)
        XCTAssertEqual(booking.step, .paying)
        XCTAssertEqual(opened.map(\.absoluteString), ["https://checkout.stripe.com/c/pay/cs_test_1"])
        let sent = transport.body(of: 3)
        XCTAssertEqual(sent["payment"] as? String, "checkout")
        XCTAssertNil(sent["sheetApiVersion"])
        XCTAssertTrue(sheet.requests.isEmpty)
        await booking.pay()
        XCTAssertEqual(opened.count, 2, "the page opens again")
    }

    func testAShopWithoutTheSheetPaysOnItsPage() async throws {
        var plain = liveShop()
        plain.payment.publishableKey = nil
        plain.payment.sheet = false
        XCTAssertFalse(plain.paysInSheet)
        let booking = try model(at: plain)
        try await chosen(booking)
        try transport.queue("reservations/booking-quote.deposit")
        transport.queue(try created(paying: ["kind": "checkout", "url": "https://checkout.stripe.com/c/pay/cs_test_2"]))
        try transport.queue("reservations/booking-get.pending")
        await booking.review()
        await booking.book()
        XCTAssertEqual(transport.body(of: 3)["payment"] as? String, "checkout")
        XCTAssertEqual(opened.map(\.absoluteString), ["https://checkout.stripe.com/c/pay/cs_test_2"])
        XCTAssertTrue(sheet.requests.isEmpty)
    }

    func testTheCalendarEntryIsTheShopsOwnCalendarFile() throws {
        var booking = try FixtureTransport.value("reservations/booking-get.pending", as: ReservationsHTTP.Booking.self)
        booking.status = .confirmed
        let entry = try XCTUnwrap(bookingCalendarEntry(booking, shop: shop))
        let mine = icsText(entry, stamp: Date(), productId: "-//clodhub//webshop//EN").components(separatedBy: "\r\n").filter { !$0.hasPrefix("DTSTAMP") }
        let file = try XCTUnwrap(String(data: FixtureTransport.answer("reservations/booking-calendar.confirmed").body, encoding: .utf8))
        let shops = (try JSONSerialization.jsonObject(with: Data(file.utf8), options: [.fragmentsAllowed]) as! String)
            .components(separatedBy: "\r\n").filter { !$0.hasPrefix("DTSTAMP") }
        XCTAssertEqual(mine, shops)
    }
}
