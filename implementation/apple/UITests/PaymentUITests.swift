import XCTest

// Stripe's payment sheet against a live-mode test shop, which runs with Stripe's test keys while `stripe listen` forwards the
// payments' events to its webhook; against any other shop every test is skipped. Cards: one that pays, one that asks for
// 3-D Secure, one that is declined; a sheet closed unpaid; a gift card; and other ways to pay on Stripe Checkout in Safari,
// coming back to the app.
final class PaymentUITests: ShopUITestCase {
    override func setUpWithError() throws {
        try super.setUpWithError()
        let setup = try payment()
        guard setup.mode == "live", setup.sheet else { throw XCTSkip("a live-mode shop with Stripe's test keys") }
    }

    // 4242 4242 4242 4242 pays; the booking is confirmed once the payment's event has reached the shop's webhook.
    func testACardPaysTheDepositAndTheWebhookConfirmsTheBooking() throws {
        app.launchArguments += ["-resetWallet", "YES"]
        app.launch()
        bookUntilSummary(name: "Sam Card", email: "card.paid@example.com")
        shot("pay-01-summary")
        app.buttons["booking-pay"].tap()
        card("4242424242424242")
        shot("pay-02-sheet")
        payInTheSheet()
        XCTAssertTrue(confirmed("booking-done"), "the webhook confirmed the booking")
        shot("pay-03-confirmed")
        app.buttons["booking-finish"].tap()
        tab("Wallet").tap()
        let booked = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "wallet-booking-")).firstMatch
        XCTAssertTrue(booked.waitForExistence(timeout: 30))
        XCTAssertTrue(booked.label.contains("Confirmed"), booked.label)
        shot("pay-04-wallet")
    }

    // 4000 0025 0000 3155 asks the bank: its test check lets the payment through.
    func testACardThatAsksForThreeDSecurePaysOnceTheBankAgrees() throws {
        app.launch()
        bookUntilSummary(name: "Sam Secure", email: "card.3ds@example.com")
        app.buttons["booking-pay"].tap()
        card("4000002500003155")
        payInTheSheet()
        passThreeDSecure("pay-05-3ds")
        XCTAssertTrue(confirmed("booking-done"), "the booking is confirmed")
        shot("pay-06-3ds-confirmed")
    }

    // 4000 0000 0000 9995 is declined: the sheet says so and stays open; closed, the booking waits for its payment.
    func testADeclinedCardIsRefusedInTheSheetAndTheBookingWaits() throws {
        app.launch()
        bookUntilSummary(name: "Sam Declined", email: "card.declined@example.com")
        app.buttons["booking-pay"].tap()
        card("4000000000009995")
        payInTheSheet()
        let refusal = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@ OR label CONTAINS[c] %@", "insufficient funds", "declined")).firstMatch
        XCTAssertTrue(refusal.waitForExistence(timeout: 60), "the sheet shows the bank's refusal")
        shot("pay-07-declined")
        closeTheSheet()
        XCTAssertTrue(app.buttons["payment-pay-again"].waitForExistence(timeout: 30), "the booking waits for its payment")
        shot("pay-08-waiting")
    }

    // A gift card for 50 euros: the buyer's address confirmed with the emailed code (the test shop keeps its email in its
    // outbox), then 4242 in the sheet; the card is issued once the payment's event reaches the shop.
    func testAGiftCardPaidInTheSheetIsIssuedToTheWallet() throws {
        guard environment["ADMIN_PIN"] != nil else { throw XCTSkip("ADMIN_PIN reads the emailed code from the shop's outbox") }
        let buyer = "app.card.\(Int(Date().timeIntervalSince1970))@example.com"
        app.launch()
        let gifts = tab("Gift cards")
        XCTAssertTrue(gifts.waitForExistence(timeout: 60))
        gifts.tap()
        let fifty = app.buttons["gift-amount-5000"]
        XCTAssertTrue(fifty.waitForExistence(timeout: 30))
        fifty.tap()
        type("gift-buyer-name", "Alex Buyer")
        type("gift-buyer-email", "\(buyer)\n")
        type("gift-recipient-name", "Jo Recipient")
        type("gift-recipient-email", "jo.recipient@example.com\n")
        let buy = app.buttons["gift-buy"]
        reveal(buy)
        buy.tap()
        let send = app.buttons["verification-send"]
        XCTAssertTrue(send.waitForExistence(timeout: 30), "the buyer's address is confirmed first")
        send.tap()
        let code = app.textFields["verification-code"]
        XCTAssertTrue(code.waitForExistence(timeout: 30))
        code.tap()
        code.typeText(try emailedCode(to: buyer))
        app.buttons["verification-confirm"].tap()
        card("4242424242424242")
        shot("pay-09-gift-sheet")
        payInTheSheet()
        XCTAssertTrue(confirmed("gift-done"), "the card is issued")
        shot("pay-10-gift-bought")
        tab("Wallet").tap()
        let issued = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "wallet-card-")).firstMatch
        XCTAssertTrue(issued.waitForExistence(timeout: 30), "the card is in the wallet")
        XCTAssertTrue(issued.label.contains("€50"), issued.label)
    }

    // Closed before paying, the sheet opens again with the same payment.
    func testASheetClosedUnpaidOpensAgain() throws {
        app.launch()
        bookUntilSummary(name: "Sam Later", email: "card.later@example.com")
        app.buttons["booking-pay"].tap()
        XCTAssertTrue(cardNumber.waitForExistence(timeout: 60), "Stripe's sheet")
        closeTheSheet()
        let again = app.buttons["payment-pay-again"]
        XCTAssertTrue(again.waitForExistence(timeout: 30))
        shot("pay-11-closed")
        again.tap()
        XCTAssertTrue(cardNumber.waitForExistence(timeout: 60), "the same payment's sheet")
        shot("pay-12-sheet-again")
        closeTheSheet()
        XCTAssertTrue(again.waitForExistence(timeout: 30))
    }

    // Other ways to pay: Stripe Checkout in Safari, paid there with 4242; back in the app, the booking is confirmed.
    func testOtherWaysToPayOpenStripeCheckoutAndComeBack() throws {
        app.launch()
        bookUntilSummary(name: "Sam Other", email: "card.other@example.com")
        let otherWays = app.buttons["booking-other-ways"]
        reveal(otherWays)
        otherWays.tap()

        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 30), "Stripe Checkout opened in the browser")
        let number = webField(safari, ["card number", "1234 1234 1234 1234"])
        XCTAssertTrue(number.waitForExistence(timeout: 60), "Stripe Checkout's card form")
        sleep(2)
        shot("pay-13-checkout")
        number.tap()
        number.typeText("4242424242424242")
        for (names, text) in [(["expiration", "MM / YY"], "1234"), (["security code", "CVC"], "123"),
                              (["name on card", "cardholder name", "first and last name", "full name on card"], "Sam Other"), (["ZIP", "postal code"], "12345")] {
            let field = webField(safari, names)
            guard field.exists else { continue }
            field.tap()
            field.typeText(text)
        }
        // The keyboard goes away (Done on an iPhone, Hide keyboard on an iPad), so that it no longer covers Pay.
        for name in ["Done", "Hide keyboard"] where safari.buttons[name].exists {
            safari.buttons[name].tap()
            break
        }
        let pay = safari.buttons.matching(NSPredicate(format: "label == %@", "Pay")).firstMatch
        XCTAssertTrue(pay.waitForExistence(timeout: 10))
        for _ in 0..<3 where !pay.isHittable { safari.swipeUp() }
        shot("pay-14-checkout-filled")
        pay.tap()
        XCTAssertTrue(pay.waitForNonExistence(timeout: 60), "Checkout took the payment and went on to the shop's page")
        shot("pay-15-checkout-paid")

        // Back in the app, which reads the booking.
        app.activate()
        XCTAssertTrue(confirmed("booking-done"), "back in the app, the booking is confirmed")
        shot("pay-16-checkout-confirmed")
    }

    private var cardNumber: XCUIElement { app.textFields["Card number"] }

    // Stripe's card form in its sheet, which runs in the app: the card, a date to come, any CVC and, when the country asks for
    // one, a postal code.
    private func card(_ number: String) {
        XCTAssertTrue(cardNumber.waitForExistence(timeout: 60), "Stripe's sheet")
        enter(number, into: cardNumber)
        enter("1234", into: app.textFields["expiration date"])
        enter("123", into: app.textFields["CVC"])
        let postal = app.textFields.matching(NSPredicate(format: "label IN %@", ["ZIP", "Postal code"])).firstMatch
        if postal.waitForExistence(timeout: 3) { enter("12345", into: postal) }
    }

    // Types once the field has the keyboard: a tap while the sheet still moves may miss, and the system's first keyboard tip
    // may take the keyboard until it is answered.
    private func enter(_ text: String, into field: XCUIElement) {
        XCTAssertTrue(field.waitForExistence(timeout: 10), field.description)
        for _ in 0..<4 {
            field.tap()
            if (field.value(forKey: "hasKeyboardFocus") as? Bool) == true { break }
            let tip = app.buttons["Continue"]
            if tip.exists, tip.isHittable { tip.tap() }
            sleep(1)
        }
        field.typeText(text)
    }

    // The sheet's own Pay button, once the card is complete; the app's Pay buttons stay under the sheet.
    private func payInTheSheet() {
        let pay = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT (identifier IN %@)", "Pay ", ["booking-pay", "payment-pay-again"])).firstMatch
        XCTAssertTrue(pay.waitForExistence(timeout: 10))
        _ = XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "enabled == true"), evaluatedWith: pay)], timeout: 10)
        pay.tap()
    }

    // The sheet's own close button, of the two it keeps the one shown; the booking's Close is under the sheet.
    private func closeTheSheet() {
        let closes = app.buttons.matching(identifier: "UIButton.Close")
        XCTAssertTrue(closes.firstMatch.waitForExistence(timeout: 10))
        let shown = closes.allElementsBoundByIndex.first { $0.isHittable } ?? closes.firstMatch
        shown.tap()
    }

    // Waits for the screen that says the shop has the payment, which comes with the payment's event. When the event takes
    // longer than the app waits by itself, the app says the payment has not arrived yet, and "I have paid" reads again, as a
    // customer would.
    private func confirmed(_ done: String) -> Bool {
        let screen = app.descendants(matching: .any)[done]
        let check = app.buttons["payment-check"]
        for _ in 0..<24 {
            if screen.waitForExistence(timeout: 5) { return true }
            if check.exists, check.isHittable { check.tap() }
        }
        return false
    }

    // The bank's check for 3-D Secure as Stripe's SDK shows it in test mode: its own challenge screen asking for a code, or the
    // bank's test page in a browser inside the app, with a button that completes it. The app gives the sheet no address to
    // come back to, so that page stays open once the check is done: the customer closes it, and the sheet reads the payment.
    // Each screen is saved.
    private func passThreeDSecure(_ name: String) {
        let code = app.textFields["STDSTextField"]
        let complete = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES[c] %@", "complete( authentication)?")).firstMatch
        for _ in 0..<90 {
            if code.exists {
                shot(name)
                code.tap()
                code.typeText("424242")
                app.buttons["Submit"].tap()
                return
            }
            if complete.exists {
                sleep(1)
                shot(name)
                complete.tap()
                _ = complete.waitForNonExistence(timeout: 15)
                let close = app.otherElements["TopBrowserBar"].buttons.matching(NSPredicate(format: "label IN %@", ["Close", "Done"])).firstMatch
                if close.waitForExistence(timeout: 5) {
                    sleep(2)
                    shot("\(name)-done")
                    close.tap()
                }
                return
            }
            sleep(1)
        }
        shot("\(name)-not-found")
        XCTFail("no 3-D Secure check appeared")
    }

    // A field of a web page whose label or placeholder holds one of the names.
    private func webField(_ browser: XCUIApplication, _ names: [String]) -> XCUIElement {
        let each = names.map { NSPredicate(format: "label CONTAINS[c] %@ OR placeholderValue CONTAINS[c] %@", $0, $0) }
        return browser.textFields.matching(NSCompoundPredicate(orPredicateWithSubpredicates: each)).firstMatch
    }
}
