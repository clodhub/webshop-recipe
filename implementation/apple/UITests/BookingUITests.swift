import XCTest

// Against a running shop, named by SHOP_URL (given to xcodebuild as TEST_RUNNER_SHOP_URL; else the app's own address):
// browse the catalogue, book a time, pay on the shop's simulated payment page in Safari, come back, and find the booking
// confirmed in the wallet. With SCREENSHOTS (TEST_RUNNER_SCREENSHOTS), a folder, each screen is saved there as well.
final class BookingUITests: XCTestCase {
    private let environment = ProcessInfo.processInfo.environment
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        if let shop = environment["SHOP_URL"] { app.launchArguments += ["-serverURL", shop] }
    }

    func testBookPayInTheBrowserAndFindTheBookingInTheWallet() throws {
        app.launchArguments += ["-resetWallet", "YES"]
        app.launch()
        let services = tab("Services")
        XCTAssertTrue(services.waitForExistence(timeout: 60), "the shop answered")
        shot("01-home")
        services.tap()

        let massage = app.buttons["category-massage"]
        XCTAssertTrue(massage.waitForExistence(timeout: 30))
        shot("02-services")
        massage.tap()
        let item = app.buttons["item-relaxing-massage"]
        XCTAssertTrue(item.waitForExistence(timeout: 10))
        shot("03-category")
        item.tap()
        let book = app.buttons["book-60"]
        XCTAssertTrue(book.waitForExistence(timeout: 10))
        shot("04-item")
        book.tap()

        // Each day reads as its full date and its state, as booking-calendar gives it to VoiceOver. A day open by its hours
        // may have no free time left; the next one is tried then.
        let days = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@ AND enabled == true", ", available"))
        XCTAssertTrue(days.firstMatch.waitForExistence(timeout: 30))
        shot("05-day")
        let time = app.buttons.matching(NSPredicate(format: "label MATCHES %@", "[0-9]{2}:[0-9]{2}")).firstMatch
        for index in 0..<min(days.count, 8) {
            days.element(boundBy: index).tap()
            if time.waitForExistence(timeout: 10) { break }
            app.buttons["booking-back"].tap()
        }
        XCTAssertTrue(time.exists, "a day with a free time")
        shot("06-time")
        time.tap()

        type("booking-name", "Sam Example")
        type("booking-phone", "600000001")
        type("booking-email", "app.test@example.com\n")
        shot("07-details")
        app.buttons["booking-continue"].tap()

        let pay = app.buttons["booking-pay"]
        XCTAssertTrue(pay.waitForExistence(timeout: 30))
        shot("08-summary")
        pay.tap()

        // The shop's simulated payment page, in Safari.
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 30), "the payment page opened in the browser")
        let paySimulated = safari.buttons["Pay (simulated)"]
        XCTAssertTrue(paySimulated.waitForExistence(timeout: 60))
        // On a first visit the site's cookie banner covers the page: the customer answers it first.
        let essentialOnly = safari.buttons["Reject all"]
        if essentialOnly.waitForExistence(timeout: 10) {
            shot("09-payment-page-cookies")
            essentialOnly.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            XCTAssertTrue(essentialOnly.waitForNonExistence(timeout: 10))
        }
        // The page's button is in Safari's tree before the page is drawn; it is tapped where it is drawn.
        _ = XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "hittable == true"), evaluatedWith: paySimulated)], timeout: 30)
        shot("09-payment-page")
        paySimulated.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(paySimulated.waitForNonExistence(timeout: 30), "the page went on to the shop's success page")
        shot("10-paid")

        // Back in the app, which reads the booking's state.
        app.activate()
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
        XCTAssertTrue(booked.label.contains("Relaxing Massage"), booked.label)
        XCTAssertTrue(booked.label.contains("confirmed"), booked.label)
        shot("13-wallet")
    }

    // A gift card through the same payment page. The buyer's address is confirmed with the emailed code, which a simulated
    // shop keeps in its outbox: the test reads it there with the admin PIN (ADMIN_PIN, given as TEST_RUNNER_ADMIN_PIN).
    func testBuyAGiftCardAndFindItInTheWallet() throws {
        guard environment["ADMIN_PIN"] != nil else { throw XCTSkip("ADMIN_PIN reads the emailed code from the shop's outbox") }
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
        let buy = app.buttons["gift-buy"]
        for _ in 0..<4 where app.tabBars.firstMatch.exists && buy.frame.maxY > app.tabBars.firstMatch.frame.minY { app.swipeUp() }
        buy.tap()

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
        let massage = app.buttons["category-massage"]
        XCTAssertTrue(massage.waitForExistence(timeout: 30))
        massage.tap()
        let item = app.buttons["item-relaxing-massage"]
        XCTAssertTrue(item.waitForExistence(timeout: 10))
        item.tap()
        let book = app.buttons["book-60"]
        XCTAssertTrue(book.waitForExistence(timeout: 10))
        book.tap()
        let day = app.buttons.matching(NSPredicate(format: "label ENDSWITH %@", ", disponible")).firstMatch
        XCTAssertTrue(day.waitForExistence(timeout: 30), "each day reads as its full date in Spanish")
        shot("24-es-larger-text-day")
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

    // The code in the newest email to the address, once it is not the one used before: the shop's outbox, read as the owner.
    private func emailedCode(to email: String, after used: String? = nil) throws -> String {
        let shop = environment["SHOP_URL"] ?? "http://localhost:3150"
        var login = URLRequest(url: URL(string: "\(shop)/api/admin/login")!)
        login.httpMethod = "POST"
        login.setValue("application/json", forHTTPHeaderField: "Content-Type")
        login.setValue(shop, forHTTPHeaderField: "Origin")
        login.httpBody = try JSONSerialization.data(withJSONObject: ["role": "admin", "pin": environment["ADMIN_PIN"] ?? ""])
        _ = try fetch(login)
        for _ in 0..<20 {
            let outbox = try JSONSerialization.jsonObject(with: fetch(URLRequest(url: URL(string: "\(shop)/api/admin/outbox")!))) as? [String: Any]
            let messages = outbox?["messages"] as? [[String: Any]] ?? []
            let subject = messages.first { ($0["to"] as? [String])?.contains(email) == true }?["subject"] as? String
            if let code = subject.map({ String($0.suffix(6)) }), code != used { return code }
            sleep(1)
        }
        throw NSError(domain: "BookingUITests", code: 1, userInfo: [NSLocalizedDescriptionKey: "no new code was emailed to \(email)"])
    }

    private func fetch(_ request: URLRequest) throws -> Data {
        let done = DispatchSemaphore(value: 0)
        var result: Result<Data, Error> = .failure(URLError(.timedOut))
        URLSession.shared.dataTask(with: request) { data, _, error in
            result = data.map { .success($0) } ?? .failure(error ?? URLError(.badServerResponse))
            done.signal()
        }.resume()
        _ = done.wait(timeout: .now() + 30)
        return try result.get()
    }

    // A tab: in the tab bar at the foot of an iPhone's screen, at the top of an iPad's.
    private func tab(_ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch
    }

    private func type(_ identifier: String, _ text: String) {
        let field = app.textFields[identifier]
        XCTAssertTrue(field.waitForExistence(timeout: 10), identifier)
        field.tap()
        field.typeText(text)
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

    private func shot(_ name: String) {
        let screenshot = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        guard let folder = environment["SCREENSHOTS"] else { return }
        let device = UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone"
        try? FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        try? screenshot.pngRepresentation.write(to: URL(fileURLWithPath: folder).appendingPathComponent("\(device)-\(name).png"))
    }
}
