import XCTest

// Staff mode against a running shop, with its PINs (STAFF_PIN and ADMIN_PIN, given as TEST_RUNNER_STAFF_PIN and
// TEST_RUNNER_ADMIN_PIN). At the desk: a session of a pack and part of an amount card, both bought in the test, and a member.
// The owner switches the opening hours and back. A wrong PIN is refused, and too many hold the device back for the shop's wait.
// Each test starts on a device that never signed staff in (-resetStaff YES).
final class StaffUITests: ShopUITestCase {
    private var staffPin: String { environment["STAFF_PIN"] ?? "" }
    private var adminPin: String { environment["ADMIN_PIN"] ?? "" }

    override func setUp() {
        super.setUp()
        app.launchArguments += ["-resetStaff", "YES"]
    }

    func testAWrongPinIsRefusedAndTooManyHoldTheDeviceBack() throws {
        try needPins()
        app.launch()
        openStaffMode()
        // Signed in once, the device has its mark, so the shop counts its wrong PINs on their own.
        signIn(pin: staffPin)
        XCTAssertTrue(app.textFields["desk-code"].waitForExistence(timeout: 30), "the desk opened")
        app.buttons["staff-sign-out"].tap()

        signIn(pin: "not-the-pin-1")
        let refusal = app.staticTexts["notice"]
        XCTAssertTrue(refusal.waitForExistence(timeout: 30))
        XCTAssertEqual(refusal.label, "That PIN is not right.")
        shot("staff-13-wrong-pin")
        for attempt in 2...5 {
            signIn(pin: "not-the-pin-\(attempt)")
            XCTAssertTrue(refusal.waitForExistence(timeout: 30))
            XCTAssertEqual(refusal.label, "That PIN is not right.")
        }
        // The sixth try, even with the right PIN, waits as long as the shop says.
        signIn(pin: staffPin)
        let wait = app.staticTexts["staff-wait"]
        XCTAssertTrue(wait.waitForExistence(timeout: 30))
        XCTAssertTrue(refusal.label.hasPrefix("Too many wrong PINs"), refusal.label)
        XCTAssertTrue(wait.label.hasPrefix("You can try again at "), wait.label)
        let field = app.secureTextFields["staff-pin"]
        field.tap()
        field.typeText(staffPin)
        XCTAssertFalse(((field.value as? String) ?? "").isEmpty)
        XCTAssertFalse(app.buttons["staff-sign-in"].isEnabled, "the sign-in waits")
        shot("staff-14-too-many")
    }

    func testTheDeskUsesAPackSessionAndPartOfAnAmountCardAndFindsAMember() throws {
        try needPins()
        guard try payment().mode == "simulated" else { throw XCTSkip("the cards are bought with the simulated payments of a shop that is not live") }
        let cards = try buyCards()
        let member = try makeMember()
        app.launch()
        openStaffMode()
        shot("staff-02-sign-in")
        signIn(pin: staffPin)
        XCTAssertTrue(app.textFields["desk-code"].waitForExistence(timeout: 30), "the desk opened")
        shot("staff-03-desk")

        lookUp(cards.pack)
        let sessions = app.staticTexts["desk-sessions"]
        XCTAssertTrue(sessions.waitForExistence(timeout: 30))
        XCTAssertEqual(sessions.label, "Sessions left: 5 of 5")
        reveal(app.buttons["desk-use-session"])
        shot("staff-04-pack")
        app.buttons["desk-use-session"].tap()
        XCTAssertTrue(labelled("Session used. Sessions left: 4 of 5.").waitForExistence(timeout: 30))
        XCTAssertEqual(sessions.label, "Sessions left: 4 of 5")
        shot("staff-05-session-used")
        // The shop's own count, read again.
        lookUp(cards.pack)
        XCTAssertTrue(labelled("Sessions left: 4 of 5").waitForExistence(timeout: 30))

        lookUp(cards.amount)
        let balance = app.descendants(matching: .any)["desk-balance"]
        XCTAssertTrue(balance.waitForExistence(timeout: 30))
        XCTAssertTrue(balance.label.contains("€50"), balance.label)
        let amount = app.textFields["desk-amount"]
        reveal(amount)
        amount.tap()
        amount.typeText("12.50")
        reveal(app.buttons["desk-take-amount"])
        shot("staff-06-amount-card")
        app.buttons["desk-take-amount"].tap()
        let taken = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Taken: ")).firstMatch
        XCTAssertTrue(taken.waitForExistence(timeout: 30))
        XCTAssertEqual(taken.label, "Taken: €12.50. Left on the card: €37.50.")
        shot("staff-07-amount-taken")

        app.segmentedControls["desk-lookup"].buttons["Member"].tap()
        lookUp(member)
        let found = app.descendants(matching: .any)["desk-member"]
        XCTAssertTrue(found.waitForExistence(timeout: 30))
        XCTAssertTrue(found.label.contains("Robin Example"), found.label)
        XCTAssertTrue(found.label.contains("20% off every service"), found.label)
        shot("staff-08-member")
        lookUp("NO-SUCH-CODE")
        let refusal = app.staticTexts["notice"]
        XCTAssertTrue(refusal.waitForExistence(timeout: 30))
        XCTAssertEqual(refusal.label, "No member has that code.")
        shot("staff-09-member-not-found")

        app.buttons["staff-sign-out"].tap()
        XCTAssertTrue(app.secureTextFields["staff-pin"].waitForExistence(timeout: 10), "signed out")
    }

    func testTheOwnerSwitchesTheOpeningHoursAndBack() throws {
        try needPins()
        // Whatever happens here, the shop's regular hours come back.
        addTeardownBlock { [self] in
            let session = try call("POST", "/api/v1/staff/sessions", ["role": "admin", "pin": adminPin])
            try call("PUT", "/api/v1/staff/schedule", ["schedule": "regular"], bearer: session["token"] as? String)
        }
        app.launch()
        openStaffMode()
        app.segmentedControls["staff-role"].buttons["Admin"].tap()
        signIn(pin: adminPin)
        let quiet = app.buttons["hours-use-quiet"]
        XCTAssertTrue(quiet.waitForExistence(timeout: 30), "the owner chooses the hours")
        XCTAssertTrue(app.descendants(matching: .any)["hours-in-force-regular"].exists)
        reveal(quiet)
        shot("staff-10-hours")
        quiet.tap()
        let confirm = labelled("Switch", .button)
        XCTAssertTrue(confirm.waitForExistence(timeout: 10))
        shot("staff-11-hours-question")
        confirm.tap()
        XCTAssertTrue(labelled("Now in force: Quiet season.").waitForExistence(timeout: 30))
        let regular = app.buttons["hours-use-regular"]
        XCTAssertTrue(regular.waitForExistence(timeout: 30), "the shop now has the quiet season's hours in force")
        XCTAssertTrue(app.descendants(matching: .any)["hours-in-force-quiet"].exists)
        shot("staff-12-hours-switched")

        reveal(regular)
        regular.tap()
        XCTAssertTrue(labelled("Switch", .button).waitForExistence(timeout: 10))
        labelled("Switch", .button).tap()
        XCTAssertTrue(app.buttons["hours-use-quiet"].waitForExistence(timeout: 30), "the regular hours are in force again")
    }

    private func needPins() throws {
        guard environment["STAFF_PIN"] != nil, environment["ADMIN_PIN"] != nil else {
            throw XCTSkip("STAFF_PIN and ADMIN_PIN sign in, and ADMIN_PIN reads the emailed code")
        }
    }

    // The shop tab and its way into staff mode.
    private func openStaffMode() {
        let shop = tab("The shop")
        XCTAssertTrue(shop.waitForExistence(timeout: 60), "the shop answered")
        shop.tap()
        let entry = app.buttons["shop-staff"]
        XCTAssertTrue(entry.waitForExistence(timeout: 10))
        reveal(entry)
        shot("staff-01-shop")
        entry.tap()
    }

    private func signIn(pin: String) {
        let field = app.secureTextFields["staff-pin"]
        XCTAssertTrue(field.waitForExistence(timeout: 30))
        field.tap()
        field.typeText(pin)
        let button = app.buttons["staff-sign-in"]
        button.tap()
        // The answer has come once the PIN field is empty again.
        _ = XCTWaiter.wait(for: [expectation(for: NSPredicate(format: "exists == false OR value == nil OR value == ''"), evaluatedWith: field)], timeout: 30)
    }

    // The desk's code field emptied and the code typed in, then looked up.
    private func lookUp(_ code: String) {
        let field = app.textFields["desk-code"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        // In view first, then the cursor at the end of what is typed.
        field.tap()
        field.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        let typed = (field.value as? String) ?? ""
        if !typed.isEmpty { field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: typed.count)) }
        field.typeText(code)
        app.buttons["desk-look-up"].tap()
    }

    // A pack of the promotion on now and a card for 50 euros, bought as the website buys them: the buyer's address confirmed
    // with the emailed code, then each paid on the shop's simulated payment page.
    private func buyCards() throws -> (pack: String, amount: String) {
        let buyer = "staff.desk.\(Int(Date().timeIntervalSince1970))@example.com"
        try call("POST", "/api/v1/email-verifications", ["email": buyer, "language": "en"])
        let code = try emailedCode(to: buyer)
        let confirmed = try call("POST", "/api/v1/email-verifications/confirm", ["email": buyer, "code": code])
        let token = try XCTUnwrap(confirmed["verificationToken"] as? String)
        let promotion = try XCTUnwrap((try call("GET", "/api/v1/promotions?language=en")["promotions"] as? [[String: Any]])?.first, "a promotion is on")
        let item = try XCTUnwrap((promotion["items"] as? [[String: Any]])?.first)
        let option = try XCTUnwrap((item["options"] as? [[String: Any]])?.first)
        let pack = try buy(["kind": "pack", "promotionId": promotion["id"] ?? "", "itemSlug": item["itemSlug"] ?? "", "minutes": option["minutes"] ?? 0],
                           buyer: buyer, token: token)
        let amount = try buy(["kind": "amount", "amount": 5000], buyer: buyer, token: token)
        return (pack, amount)
    }

    private func buy(_ gift: [String: Any], buyer: String, token: String) throws -> String {
        let made = try call("POST", "/api/v1/gift-cards/purchases", [
            "language": "en", "gift": gift, "buyer": ["name": "Alex Buyer", "email": buyer], "recipient": ["name": "Jo Recipient", "email": "jo.recipient@example.com"],
            "verificationToken": token, "payment": "checkout",
        ])
        let purchase = try XCTUnwrap(made["purchase"] as? [String: Any])
        let payment = try XCTUnwrap((made["payment"] as? [String: Any])?["id"] as? String)
        try call("POST", "/api/v1/payments/\(payment)/simulate", ["action": "pay"])
        for _ in 0..<10 {
            let paid = try call("GET", "/api/v1/gift-cards/purchases/\(purchase["id"] ?? "")?token=\(purchase["token"] ?? "")&language=en")
            if let code = (paid["cards"] as? [[String: Any]])?.first?["code"] as? String { return code }
            sleep(1)
        }
        throw NSError(domain: "StaffUITests", code: 1, userInfo: [NSLocalizedDescriptionKey: "the purchase of \(gift) brought no card"])
    }

    // A member of a new plan, signed up and approved through the owner's routes on the website.
    private func makeMember() throws -> String {
        try signInAsOwner()
        let plan = try call("POST", "/api/member-pricing/plans", [
            "title": ["en": "Friends", "es": "Amigos", "fr": "Amis", "de": "Freunde"], "conditions": ["en": "For friends of the shop."],
            "validity": ["amount": 1, "unit": "year"], "mode": "discount", "discountPercent": 20, "allItems": true,
        ])
        let id = try XCTUnwrap(plan["id"] as? String)
        try call("PATCH", "/api/member-pricing/plans/\(id)", ["active": true])
        let session = try XCTUnwrap(try call("POST", "/api/member-pricing/sessions", ["planId": id, "language": "en"])["sessionId"] as? String)
        try call("POST", "/api/member-pricing/sessions/\(session)", ["name": "Robin Example", "email": "robin.example@example.com", "language": "en"])
        return try XCTUnwrap(try call("POST", "/api/member-pricing/sessions/\(session)/approve")["code"] as? String)
    }
}
