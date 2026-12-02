import XCTest
@testable import Shop

// Staff mode over the API's fixtures: the sign-in with its kept token and device mark, the desk's gift cards and member
// codes, and the owner's opening hours.
@MainActor
final class StaffModelTests: ShopTestCase {
    private var vault: StaffVault!
    // The desk and the hours hold their staff model weakly, as the app's model holds it: the test holds it here.
    private var signedInStaff: StaffModel?
    private let token = "1795600000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1"
    private let adminToken = "1795600000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2"
    private let mark = "DDDDDDDDDDDDDDDDDDDDD1.MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM1"

    override func setUp() async throws {
        try await super.setUp()
        vault = .memory()
    }

    private func staffModel(at time: Date? = nil) -> StaffModel {
        StaffModel(client: client, vault: vault, now: { [now] in time ?? now })
    }

    private func signedIn(as session: FixtureTransport.Answer? = nil) async throws -> StaffModel {
        let staff = staffModel()
        if let session { transport.queue(session) } else { try transport.queue("staff-access/staff-session-create.staff") }
        staff.pin = "246813"
        await staff.signIn()
        XCTAssertTrue(staff.signedIn)
        signedInStaff = staff
        return staff
    }

    private func kept(_ name: String) -> String? {
        vault.read(name).map { String(decoding: $0, as: UTF8.self) }
    }

    func testSigningInKeepsTheSessionAndSigningOutKeepsTheDeviceMark() async throws {
        let staff = staffModel()
        XCTAssertFalse(staff.signedIn)
        try transport.queue("staff-access/staff-session-create.staff")
        staff.pin = "246813"
        await staff.signIn()
        XCTAssertTrue(staff.signedIn)
        XCTAssertFalse(staff.isAdmin)
        XCTAssertEqual(staff.token, token)
        XCTAssertEqual(staff.pin, "", "the PIN is not kept")
        let sent = transport.body(of: 0)
        XCTAssertEqual(sent["role"] as? String, "staff")
        XCTAssertEqual(sent["pin"] as? String, "246813")
        XCTAssertEqual(sent["language"] as? String, "en")
        XCTAssertNil(sent["device"], "a first sign-in has no mark")
        XCTAssertEqual(transport.requests[0].httpShouldHandleCookies, false, "the shop's cookies are not kept")
        XCTAssertEqual(staffModel().token, token, "the session is kept on the device until it ends")
        XCTAssertEqual(kept(StaffVault.mark(.staff)), mark)

        staff.signOut()
        XCTAssertFalse(staff.signedIn)
        XCTAssertNil(vault.read(StaffVault.session))
        XCTAssertEqual(kept(StaffVault.mark(.staff)), mark, "signing out keeps the device mark")

        try transport.queue("staff-access/staff-session-create.staff")
        staff.pin = "246813"
        await staff.signIn()
        XCTAssertEqual(transport.body(of: 1)["device"] as? String, mark, "the next sign-in sends the mark")
        XCTAssertNil(vault.read(StaffVault.mark(.admin)), "a mark is the role's")
    }

    func testAWrongPinShowsTheShopsRefusal() async throws {
        let staff = staffModel()
        try transport.queue("staff-access/staff-session-create.invalid-pin")
        staff.pin = "975310"
        await staff.signIn()
        XCTAssertFalse(staff.signedIn)
        XCTAssertEqual(staff.failure, "That PIN is not right.")
        XCTAssertNil(staff.waitUntil)
        XCTAssertNil(vault.read(StaffVault.session))
        staff.pin = "246813"
        XCTAssertTrue(staff.canSignIn)
    }

    func testTooManyWrongPinsHoldTheSignInForTheShopsWait() async throws {
        let staff = staffModel()
        vault.write(StaffVault.mark(.staff), Data(mark.utf8))
        var refusal = try FixtureTransport.answer("staff-access/staff-session-create.too-many-attempts")
        refusal.headers = ["Retry-After": "900"]
        transport.queue(refusal)
        staff.pin = "246813"
        await staff.signIn()
        XCTAssertEqual(transport.body(of: 0)["device"] as? String, mark, "the device's mark goes with the sign-in")
        XCTAssertEqual(staff.failure, "Too many wrong PINs from here. Please try again in 15 min.")
        XCTAssertEqual(staff.waitUntil, now.addingTimeInterval(900))
        staff.pin = "246813"
        XCTAssertFalse(staff.canSignIn, "nothing is sent before the wait is over")
        await staff.signIn()
        XCTAssertEqual(transport.requests.count, 1)
    }

    func testAnEndedSessionIsForgotten() throws {
        vault.write(StaffVault.session, try FixtureTransport.answer("staff-access/staff-session-create.staff").body)
        XCTAssertTrue(staffModel().signedIn)
        let later = staffModel(at: now.addingTimeInterval(8 * 86_400))
        XCTAssertFalse(later.signedIn)
        XCTAssertNil(vault.read(StaffVault.session), "an ended session is no longer kept")
    }

    func testTheDeskLooksUpAnAmountCardAndTakesATypedAmountInCents() async throws {
        let desk = try await signedIn().desk
        try transport.queue("gift-cards/staff-gift-card-get.desk")
        desk.code = " TEST-CODE-ABAB "
        await desk.lookUp()
        let lookup = transport.requests[1]
        XCTAssertEqual(lookup.url?.path, "/api/v1/staff/gift-cards/TEST-CODE-ABAB")
        XCTAssertEqual(lookup.url?.query, "language=en")
        XCTAssertEqual(lookup.value(forHTTPHeaderField: "Authorization"), "Bearer \(token)")
        XCTAssertEqual(desk.card?.kind, .amount)
        XCTAssertEqual(desk.card?.balance?.text, "€50")
        XCTAssertEqual(desk.card?.expiresAt, "2027-11-26T10:00:00.000Z")

        desk.amount = "10"
        XCTAssertEqual(desk.typedAmount, 1000)
        try transport.queue("gift-cards/staff-gift-card-redeem.part")
        await desk.takeAmount()
        let used = transport.body(of: 2)
        XCTAssertEqual(used["amount"] as? Int, 1000, "typed money goes as minor units")
        XCTAssertEqual(used["language"] as? String, "en")
        XCTAssertEqual(desk.outcome, "Taken: €10. Left on the card: €40.")
        XCTAssertEqual(desk.card?.balance?.text, "€40")
        XCTAssertEqual(desk.card?.status, .issued)
        XCTAssertEqual(desk.amount, "")

        desk.amount = "50"
        try transport.queue("gift-cards/staff-gift-card-redeem.insufficient-balance")
        await desk.takeAmount()
        XCTAssertEqual(desk.failure, "The card does not have that much left.")
        XCTAssertEqual(desk.card?.balance?.text, "€40")
    }

    func testAUseWithoutAnAmountTakesWhatIsLeft() async throws {
        let desk = try await signedIn().desk
        try transport.queue("gift-cards/staff-gift-card-get.desk", "gift-cards/staff-gift-card-redeem.used-up")
        desk.code = "TEST-CODE-ABAB"
        await desk.lookUp()
        await desk.useSession()
        XCTAssertNil(transport.body(of: 2)["amount"])
        XCTAssertEqual(desk.outcome, "Taken: €40. Left on the card: €0. The card is now used up.")
        XCTAssertEqual(desk.card?.status, .redeemed)
        XCTAssertEqual(desk.card?.sessionsLeft, 0)
    }

    func testAPacksSessionIsUsedAndTheSessionsLeftChange() async throws {
        let desk = try await signedIn().desk
        let path = "/staff/gift-cards/TEST-CODE-PACK"
        transport.queue(try FixtureTransport.answer("gift-cards/staff-gift-card-get.desk", path: path, changing: [
            "code": "TEST-CODE-PACK", "kind": "item", "pack": true, "balance": NSNull(), "sessionsTotal": 5, "sessionsLeft": 5,
            "item": ["itemSlug": "example-service-1", "name": "Example service 1", "minutes": 60],
        ]))
        transport.queue(try FixtureTransport.answer("gift-cards/staff-gift-card-redeem.used-up", path: "\(path)/redemptions", changing: [
            "code": "TEST-CODE-PACK", "sessionsUsed": 1, "sessionsTotal": 5, "sessionsLeft": 4, "fullyRedeemed": false, "taken": NSNull(), "balance": NSNull(),
        ]))
        desk.code = "TEST-CODE-PACK"
        await desk.lookUp()
        XCTAssertNil(desk.typedAmount, "a pack keeps sessions, not an amount")
        await desk.useSession()
        XCTAssertEqual(desk.outcome, "Session used. Sessions left: 4 of 5.")
        XCTAssertEqual(desk.card?.sessionsLeft, 4)
        XCTAssertEqual(desk.card?.status, .issued)
    }

    func testTheDeskLooksUpAMember() async throws {
        let desk = try await signedIn().desk
        desk.lookup = .member
        try transport.queue("member-pricing/staff-member-get.desk")
        desk.code = "TEST-CODE-ADAB"
        await desk.lookUp()
        XCTAssertEqual(transport.requests[1].url?.path, "/api/v1/staff/members/TEST-CODE-ADAB")
        XCTAssertEqual(transport.requests[1].value(forHTTPHeaderField: "Authorization"), "Bearer \(token)")
        let member = try XCTUnwrap(desk.member)
        XCTAssertEqual(member.name, "Robin Example")
        XCTAssertEqual(member.status, .active)
        XCTAssertEqual(member.plan.title, "Friends")
        XCTAssertEqual(AppText.staffDiscountAll(percent: String(member.plan.discountPercent)), "20% off every service")
        XCTAssertNil(desk.card)
    }

    func testASessionTheShopEndedSignsOutAndKeepsTheMark() async throws {
        let staff = try await signedIn()
        try transport.queue("gift-cards/staff-gift-card-get.desk", "gift-cards/staff-gift-card-redeem.unauthorized")
        staff.desk.code = "TEST-CODE-ABAB"
        await staff.desk.lookUp()
        await staff.desk.useSession()
        XCTAssertFalse(staff.signedIn)
        XCTAssertEqual(staff.failure, "Please sign in again.")
        XCTAssertNil(staff.desk.card, "the desk is cleared")
        XCTAssertNil(vault.read(StaffVault.session))
        XCTAssertEqual(kept(StaffVault.mark(.staff)), mark)
    }

    func testTheAdminPutsOtherHoursInForce() async throws {
        let staff = try await signedIn(as: FixtureTransport.answer("staff-access/staff-session-create.staff", changing: ["role": "admin", "token": adminToken]))
        XCTAssertTrue(staff.isAdmin)
        var reloads = 0
        staff.hours.reload = { reloads += 1 }
        let quiet = try XCTUnwrap(shop.openingHours.schedules.first { $0.id == "quiet" })
        try transport.queue("opening-hours/schedule-set.switched")
        await staff.hours.choose(quiet)
        let put = transport.requests[1]
        XCTAssertEqual(put.httpMethod, "PUT")
        XCTAssertEqual(put.url?.path, "/api/v1/staff/schedule")
        XCTAssertEqual(put.value(forHTTPHeaderField: "Authorization"), "Bearer \(adminToken)")
        XCTAssertEqual(transport.body(of: 1)["schedule"] as? String, "quiet")
        XCTAssertNil(staff.hours.failure)
        XCTAssertEqual(staff.hours.switched, "Now in force: Quiet season.")
        XCTAssertEqual(reloads, 1, "the shop is read again, so every screen shows the hours in force")
    }

    func testStaffMayNotChooseTheHours() async throws {
        let staff = try await signedIn()
        let regular = try XCTUnwrap(shop.openingHours.schedules.first { $0.id == "regular" })
        try transport.queue("opening-hours/schedule-set.forbidden")
        await staff.hours.choose(regular)
        XCTAssertEqual(staff.hours.failure, "Only the owner can do this.")
        XCTAssertNil(staff.hours.switched)
        XCTAssertTrue(staff.signedIn, "a refusal other than an ended session keeps the session")
    }

    func testTypedMoneyFollowsTheCurrencysDecimals() {
        let point = TypedMoney.separator
        XCTAssertEqual(TypedMoney.fractionDigits("EUR"), 2)
        XCTAssertEqual(TypedMoney.fractionDigits("JPY"), 0)
        XCTAssertEqual(TypedMoney.fractionDigits("KWD"), 3)
        XCTAssertEqual(TypedMoney.minorUnits("10", currency: "EUR"), 1000)
        XCTAssertEqual(TypedMoney.minorUnits("10,5", currency: "EUR"), 1050)
        XCTAssertEqual(TypedMoney.minorUnits("10.05", currency: "EUR"), 1005)
        XCTAssertEqual(TypedMoney.minorUnits(",50", currency: "EUR"), 50)
        XCTAssertNil(TypedMoney.minorUnits("10.555", currency: "EUR"), "more decimals than the euro has")
        XCTAssertNil(TypedMoney.minorUnits("1.000,50", currency: "EUR"))
        XCTAssertNil(TypedMoney.minorUnits("0", currency: "EUR"))
        XCTAssertNil(TypedMoney.minorUnits("", currency: "EUR"))
        XCTAssertEqual(TypedMoney.minorUnits("1500", currency: "JPY"), 1500)
        XCTAssertNil(TypedMoney.minorUnits("15.5", currency: "JPY"))
        XCTAssertEqual(TypedMoney.minorUnits("1.250", currency: "KWD"), 1250)
        XCTAssertEqual(TypedMoney.filtered("12a,345", currency: "EUR"), "12\(point)34")
        XCTAssertEqual(TypedMoney.filtered("1500.5", currency: "JPY"), "1500")
        XCTAssertEqual(TypedMoney.placeholder("EUR"), "0\(point)00")
    }

    func testTimesFollowTheDevicesClock() throws {
        let plain = { (text: String) in text.replacingOccurrences(of: "\u{202F}", with: " ").replacingOccurrences(of: "\u{00A0}", with: " ") }
        XCTAssertEqual(Dates.time("12:20", hour24: true), "12:20")
        XCTAssertEqual(Dates.time("09:05", hour24: true), "09:05")
        XCTAssertEqual(plain(Dates.time("12:20", hour24: false)), "12:20 PM")
        XCTAssertEqual(plain(Dates.time("09:05", hour24: false)), "9:05 AM")
        let until = try XCTUnwrap(Dates.instant("2026-11-26T11:20:00.000Z"))
        XCTAssertTrue(plain(Dates.moment(until, timeZone: "Europe/Madrid", hour24: false)).hasSuffix("12:20 PM"))
        XCTAssertTrue(Dates.moment(until, timeZone: "Europe/Madrid", hour24: true).hasSuffix("12:20"))
        Texts.language = "es"
        XCTAssertEqual(Dates.time("15:30", hour24: true), "15:30")
    }

    func testAFreeCancellationTimeThatHasPassedIsNotShown() throws {
        let until = try XCTUnwrap(Dates.instant("2026-11-26T08:00:00.000Z"))
        XCTAssertEqual(freeCancellationText(until: until, timeZone: "Europe/Madrid", now: now), "This booking starts too soon for a free cancellation.")
        XCTAssertTrue(freeCancellationText(until: until, timeZone: "Europe/Madrid", now: until.addingTimeInterval(-60)).hasPrefix("Free cancellation until "))
    }

    func testBookingStatesAreLabelsWithACapitalInEveryLanguage() {
        for language in ["en", "es", "fr", "de"] {
            Texts.language = language
            for status in [ReservationsHTTP.BookingStatus.pending, .confirmed, .cancelled, .expired, .completed] {
                let text = bookingStatusText(status)
                XCTAssertEqual(String(text.prefix(1)), text.prefix(1).uppercased(), "\(language): \(text)")
            }
        }
        Texts.language = "es"
        XCTAssertEqual(bookingStatusText(.confirmed), "Confirmada")
        Texts.language = "de"
        XCTAssertEqual(bookingStatusText(.pending), "Wartet auf Zahlung")
    }
}
