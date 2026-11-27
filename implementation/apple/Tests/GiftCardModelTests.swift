import XCTest
@testable import Shop

@MainActor
final class GiftCardModelTests: ShopTestCase {
    func testAGiftCardIsPaidOnThePaymentPageAndLandsInTheWallet() async throws {
        var opened: [URL] = []
        let model = GiftCardModel(shop: shop, client: client, wallet: wallet)
        model.openPage = { opened.append($0) }
        model.verification.now = { [now] in now }
        try transport.queue("gift-cards/gift-card-options.en")
        await model.load()
        let fifty = try XCTUnwrap(model.options?.amounts.first)
        XCTAssertEqual(fifty.text, "€50")
        model.choose(.amount(fifty))
        XCTAssertEqual(model.step, .people)
        XCTAssertEqual(model.choice?.price, "€50")

        await model.next()
        XCTAssertEqual(model.failure, AppText.commonFillIn)
        model.buyerName = "Alex Buyer"
        model.buyerEmail = "BUYER@EXAMPLE.COM"
        model.recipientName = "Jo Recipient"
        model.recipientEmail = "recipient@example.com"
        model.message = "Enjoy"
        await model.next()
        XCTAssertEqual(model.step, .verify, "the buyer's address is confirmed before the purchase")

        try transport.queue("email-verification/verification-send.sent", "email-verification/verification-confirm.confirmed",
                            "gift-cards/gift-card-purchase.amount", "gift-cards/gift-card-purchase-get.pending")
        await model.verification.send()
        model.verification.code = "K7QM4X"
        let confirmed = await model.verification.confirm()
        XCTAssertTrue(confirmed)
        await model.verified()
        XCTAssertNil(model.failure)
        XCTAssertEqual(model.step, .paying)
        XCTAssertEqual(opened.map(\.absoluteString), ["https://www.example.com/simulated-checkout?id=cs_sim_000000000000000000000001"])
        let sent = transport.body(of: 3)
        XCTAssertEqual((sent["gift"] as? [String: Any])?["kind"] as? String, "amount")
        XCTAssertEqual((sent["gift"] as? [String: Any])?["amount"] as? Int, 5000)
        XCTAssertEqual(sent["payment"] as? String, "checkout")
        XCTAssertEqual((sent["buyer"] as? [String: Any])?["email"] as? String, "buyer@example.com")
        XCTAssertEqual(sent["verificationToken"] as? String, "YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV1")
        XCTAssertEqual(wallet.purchases.first?.purchase.status, .pending)

        try transport.queue("gift-cards/gift-card-purchase-get.paid")
        await model.checkPayment()
        XCTAssertEqual(model.step, .done)
        XCTAssertEqual(model.cards.map(\.code), ["TEST-CODE-ABAB"])
        XCTAssertEqual(wallet.cards.first?.card.balance?.text, "€50")
        XCTAssertEqual(transport.pending, 0)
    }

    func testAServiceCanBeGiven() async throws {
        let model = GiftCardModel(shop: shop, client: client, wallet: wallet)
        try transport.queue("gift-cards/gift-card-options.en")
        await model.load()
        let item = try XCTUnwrap(model.options?.items.first)
        let option = try XCTUnwrap(item.options.first)
        model.choose(.item(itemSlug: item.itemSlug, title: item.title, option: option))
        XCTAssertEqual(model.choice?.price, option.price.text)
        guard case .item(let choice)? = model.choice?.gift else { return XCTFail("a service gift") }
        XCTAssertEqual(choice.itemSlug, item.itemSlug)
        XCTAssertEqual(choice.minutes, option.minutes)
    }
}
