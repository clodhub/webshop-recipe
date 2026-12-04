import XCTest

// Against a running shop that is not live: browse the catalogue, book a time, pay in the app's simulated sheet and find the
// booking confirmed in the wallet; then a gift card paid another way, on the shop's simulated payment page in Safari; the
// shop in Spanish with larger text, the other screens, and times on both clocks.
final class BookingUITests: ShopUITestCase {
    func testBookPayInTheSheetAndFindTheBookingInTheWallet() throws {
        guard try payment().mode == "simulated" else { throw XCTSkip("a shop that is not live") }
        app.launchArguments += ["-resetWallet", "YES"]
        app.launch()
        let chosen = bookUntilSummary(name: "Sam Example", email: "app.test@example.com", shots: true)

        let pay = app.buttons["booking-pay"]
        // The summary writes the time as the times grid did, and the free cancellation as a time to come or as none.
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ENDSWITH %@", " at \(chosen)")).firstMatch.exists, "the summary shows \(chosen)")
        let cancellation = app.staticTexts["booking-free-cancellation"]
        XCTAssertTrue(cancellation.exists)
        XCTAssertTrue(cancellation.label.hasPrefix("Free cancellation until ") || cancellation.label == "This booking starts too soon for a free cancellation.", cancellation.label)
        shot("08-summary")
        pay.tap()

        // A shop that is not live takes the sheet's payment in the app's simulated sheet.
        let sheetPay = app.buttons["simulated-sheet-pay"]
        XCTAssertTrue(sheetPay.waitForExistence(timeout: 30), "the simulated sheet")
        XCTAssertEqual(app.staticTexts["simulated-sheet-amount"].label, "€25")
        shot("09-simulated-sheet")
        sheetPay.tap()
        let done = app.descendants(matching: .any)["booking-done"]
        XCTAssertTrue(done.waitForExistence(timeout: 30), "the booking is confirmed")
        shot("11-confirmed")

        // The first booking offers reminders; booking-reminders asks the system once.
        let remind = app.buttons["booking-remind-me"]
        let answered = app.descendants(matching: .any)["booking-reminders"]
        for _ in 0..<2 where remind.waitForExistence(timeout: 5) {
            remind.tap()
            allowNotifications()
            if answered.waitForExistence(timeout: 5) { break }
        }
        if !answered.waitForExistence(timeout: 10) {
            // In some runs of the iOS 27.0 simulators the app's request is sent (UserNotifications logs "Requesting authorization")
            // and the system neither shows the question nor answers; the booking does not depend on it.
            let note = XCTAttachment(string: "The simulator showed no notification question and gave no answer.")
            note.lifetime = .keepAlways
            add(note)
        }

        let calendar = app.buttons["booking-add-to-calendar"]
        XCTAssertTrue(calendar.waitForExistence(timeout: 5))
        calendar.tap()
        let cancel = app.buttons["Cancel"]
        let shown = cancel.waitForExistence(timeout: 30)
        shot("12-add-to-calendar")
        if shown {
            cancel.tap()
        } else {
            // The system's event editor did not draw: the empty sheet is closed by a tap beside it.
            let note = XCTAttachment(string: "The calendar's event editor did not appear within 30 seconds.")
            note.lifetime = .keepAlways
            add(note)
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.04, dy: 0.5)).tap()
        }
        sleep(1)

        app.buttons["booking-finish"].tap()
        tab("Wallet").tap()
        let booked = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "wallet-booking-")).firstMatch
        XCTAssertTrue(booked.waitForExistence(timeout: 30))
        XCTAssertTrue(booked.label.contains("Example service 1"), booked.label)
        XCTAssertTrue(booked.label.contains("Confirmed"), booked.label)
        shot("13-wallet")
    }

    // A gift card paid another way: on the payment page, here the shop's simulated one, in Safari. The buyer's address is
    // confirmed with the emailed code, which a simulated shop keeps in its outbox: the test reads it there with the admin PIN
    // (ADMIN_PIN, given as TEST_RUNNER_ADMIN_PIN).
    func testBuyAGiftCardAndFindItInTheWallet() throws {
        guard environment["ADMIN_PIN"] != nil else { throw XCTSkip("ADMIN_PIN reads the emailed code from the shop's outbox") }
        guard try payment().mode == "simulated" else { throw XCTSkip("a shop that is not live") }
        let buyer = "app.buyer.\(Int(Date().timeIntervalSince1970))@example.com"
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
        shot("16-gift-card-details")
        let otherWays = app.buttons["gift-other-ways"]
        reveal(otherWays)
        otherWays.tap()

        let send = app.buttons["verification-send"]
        XCTAssertTrue(send.waitForExistence(timeout: 30), "the buyer's address is confirmed first")
        send.tap()
        let code = app.textFields["verification-code"]
        XCTAssertTrue(code.waitForExistence(timeout: 30))
        shot("19-gift-card-code")
        code.tap()
        let firstCode = try emailedCode(to: buyer)
        code.typeText(firstCode)
        app.buttons["verification-confirm"].tap()

        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 30), "the payment page opened in the browser")
        let paySimulated = safari.buttons["Pay (simulated)"]
        XCTAssertTrue(paySimulated.waitForExistence(timeout: 60))
        let essentialOnly = safari.buttons["Reject all"]
        if essentialOnly.waitForExistence(timeout: 5) { essentialOnly.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        _ = XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: paySimulated)], timeout: 30)
        paySimulated.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(paySimulated.waitForNonExistence(timeout: 30))

        app.activate()
        XCTAssertTrue(app.descendants(matching: .any)["gift-done"].waitForExistence(timeout: 30), "the purchase is paid")
        shot("20-gift-card-bought")
        tab("Wallet").tap()
        let card = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "wallet-card-")).firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 30), "the card is in the wallet")
        XCTAssertTrue(card.label.contains("€50"), card.label)
        shot("21-wallet-gift-card")

        // The same address brings its items back, as on a new phone (POST /wallet with the confirmed address's token).
        app.buttons["wallet-import"].tap()
        type("verification-email", "\(buyer)\n")
        app.buttons["verification-send"].tap()
        let importCode = app.textFields["verification-code"]
        XCTAssertTrue(importCode.waitForExistence(timeout: 30))
        importCode.tap()
        importCode.typeText(try emailedCode(to: buyer, after: firstCode))
        app.buttons["verification-confirm"].tap()
        let found = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Items found")).firstMatch
        XCTAssertTrue(found.waitForExistence(timeout: 30), "the address's items came back")
        shot("22-wallet-import")
    }

    // The shop's language follows the device when the shop has it, and the screens grow with the text size.
    func testSpanishWithLargerText() throws {
        app.launchArguments += ["-AppleLanguages", "(es)", "-AppleLocale", "es_ES", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityM"]
        app.launch()
        let services = tab("Servicios")
        XCTAssertTrue(services.waitForExistence(timeout: 60), "the app speaks the shop's Spanish")
        shot("23-es-larger-text-home")
        services.tap()
        let category = app.buttons["category-example-category-1"]
        XCTAssertTrue(category.waitForExistence(timeout: 30))
        category.tap()
        let item = app.buttons["item-example-service-1"]
        XCTAssertTrue(item.waitForExistence(timeout: 10))
        item.tap()
        let book = app.buttons["book-60"]
        XCTAssertTrue(book.waitForExistence(timeout: 10))
        book.tap()
        let day = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", ", disponible")).firstMatch
        XCTAssertTrue(day.waitForExistence(timeout: 30), "each day reads as its full date in Spanish")
        shot("24-es-larger-text-day")
    }

    // Times follow the device's clock, whatever the region: the shop's hours on a 12-hour clock, then on a 24-hour one.
    func testTimesFollowTheDevicesClock() throws {
        let hours = app.descendants(matching: .any)["shop-hours"]
        for clock in ["12", "24"] {
            app.terminate()
            // The device's own setting, as Settings keeps it.
            app.launchArguments = (environment["SHOP_URL"].map { ["-serverURL", $0] } ?? []) + ["-AppleLocale", "en_US", "-AppleICUForce24HourTime", clock == "24" ? "<true/>" : "<false/>"]
            app.launch()
            let shop = tab("The shop")
            XCTAssertTrue(shop.waitForExistence(timeout: 60))
            shop.tap()
            XCTAssertTrue(hours.waitForExistence(timeout: 10))
            let day = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "Monday")).firstMatch
            XCTAssertTrue(day.waitForExistence(timeout: 10))
            XCTAssertEqual(day.label.contains("AM"), clock == "12", "\(clock)-hour clock: \(day.label)")
            XCTAssertEqual(day.label.contains("13:00"), clock == "24", "\(clock)-hour clock: \(day.label)")
            shot("25-shop-hours-\(clock)-hour-clock")
        }
    }

    // The other screens, after the purchases above: home with the next booking and the promotions, gift cards, the shop.
    func testTheOtherScreens() throws {
        app.launch()
        XCTAssertTrue(tab("Services").waitForExistence(timeout: 60))
        shot("14-home-next-booking")
        tab("Gift cards").tap()
        let amount = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "gift-amount-")).firstMatch
        XCTAssertTrue(amount.waitForExistence(timeout: 30))
        shot("15-gift-cards")
        amount.tap()
        XCTAssertTrue(app.buttons["gift-buy"].waitForExistence(timeout: 10))
        tab("The shop").tap()
        XCTAssertTrue(app.descendants(matching: .any)["shop-hours"].waitForExistence(timeout: 10))
        shot("17-shop")
        app.swipeUp()
        shot("18-shop-contact")
    }

    // The question booking-reminders asks after the first booking.
    private func allowNotifications() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for _ in 0..<20 {
            for alert in [springboard.alerts.firstMatch, app.alerts.firstMatch] where alert.exists {
                shot("11-reminders-question")
                let allow = alert.buttons["Allow"]
                (allow.exists ? allow : alert.buttons.element(boundBy: alert.buttons.count - 1)).tap()
                return
            }
            sleep(1)
        }
        shot("11-no-question")
        print(springboard.debugDescription)
    }
}
