import XCTest
@testable import Shop

@MainActor
final class WalletModelTests: ShopTestCase {
    func testAnAddressConfirmedByEmailBringsBackEverythingItHas() async throws {
        try transport.queue("shop/wallet-import.items")
        let found = await wallet.importItems(verificationToken: "YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV3")
        XCTAssertEqual(found, 4)
        XCTAssertEqual(transport.body(of: 0)["verificationToken"] as? String, "YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV3")
        XCTAssertEqual(wallet.bookings.map(\.id), ["6a1f00000000000000000010"])
        XCTAssertEqual(wallet.bookings.first?.token, "00000000-0000-4000-8000-000000000008")
        XCTAssertEqual(wallet.cards.first?.card.balance?.text, "€50")
        XCTAssertEqual(wallet.purchases.first?.purchase.status, .paid)
        XCTAssertEqual(wallet.members.first?.member.plan.title, "Neighbours")
        XCTAssertEqual(wallet.nextBooking?.id, "6a1f00000000000000000010", "a booking waiting for its payment is still the next one")
        XCTAssertEqual(wallet.wallet.items.first { $0.kind == .booking }?.expiresAt, Dates.instant("2027-03-06T10:00:00.000Z"))
    }

    func testAnUnconfirmedAddressIsRefusedWithTheShopsMessage() async throws {
        try transport.queue("shop/wallet-import.not-verified")
        let found = await wallet.importItems(verificationToken: "expired")
        XCTAssertNil(found)
        XCTAssertNotNil(wallet.failure)
        XCTAssertTrue(wallet.isEmpty)
    }

    func testCancellingUsesTheTokenAndKeepsTheShopsNewAnswer() async throws {
        try transport.queue("reservations/booking-get.pending")
        let fetched = try await client.get(ReservationsHTTP.Operation.bookingGet, path: ["id": "6a1f00000000000000000006"],
                                           query: ["token": "00000000-0000-4000-8000-000000000004"], as: ReservationsHTTP.Booking.self)
        wallet.keep(booking: fetched, token: "00000000-0000-4000-8000-000000000004")
        let entry = try XCTUnwrap(wallet.bookings.first)

        try transport.queue("reservations/booking-cancel.refunded", "reservations/booking-get.cancelled")
        let answer = await wallet.cancel(entry)
        XCTAssertEqual(answer?.refund.amount.text, "€25")
        XCTAssertEqual(transport.body(of: 1)["token"] as? String, "00000000-0000-4000-8000-000000000004")
        XCTAssertEqual(wallet.bookings.first?.booking.status, .cancelled)
        XCTAssertTrue(center.removed.contains("booking-6a1f00000000000000000006-1440"))
        XCTAssertNil(wallet.nextBooking)
    }

    func testARefreshReadsEachItemAndAPaidPurchaseBringsItsCards() async throws {
        try transport.queue("gift-cards/gift-card-purchase-get.pending")
        let pending = try await client.get(GiftCardsHTTP.Operation.giftCardPurchaseGet, path: ["id": "6a1f00000000000000000001"],
                                           query: ["token": "00000000-0000-4000-8000-000000000001"], as: GiftCardsHTTP.Purchase.self)
        wallet.keep(purchase: pending, token: "00000000-0000-4000-8000-000000000001")
        XCTAssertTrue(wallet.cards.isEmpty)
        XCTAssertEqual(wallet.purchases.first?.purchase.status, .pending)

        try transport.queue("gift-cards/gift-card-purchase-get.paid")
        await wallet.refresh()
        XCTAssertEqual(wallet.purchases.first?.purchase.status, .paid)
        XCTAssertEqual(wallet.cards.map(\.id), ["TEST-CODE-ABAB"])
        XCTAssertEqual(wallet.cards.first?.item.secret, "TEST-CODE-ABAB")
        XCTAssertFalse(wallet.offline)
    }

    func testWithNoConnectionTheWalletKeepsItsItems() async throws {
        try transport.queue("shop/wallet-import.items")
        _ = await wallet.importItems(verificationToken: "token")
        let offline = FixtureTransport()
        let away = WalletModel(wallet: wallet.wallet, client: ShopClient(address: client.address, transport: offline, language: "en"), reminders: wallet.reminders)
        await away.refresh()
        XCTAssertTrue(away.offline)
        XCTAssertEqual(away.bookings.count, 1)
        XCTAssertEqual(away.cards.count, 1)
    }
}
