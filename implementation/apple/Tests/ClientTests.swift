import XCTest
@testable import Shop

@MainActor
final class ClientTests: ShopTestCase {
    func testTheShopAnswersInItsLanguageAndTheAppFollows() async throws {
        try transport.queue("shop/shop-get.en", "shop-catalogue/catalogue-get.es", "promotions/promotions-list.active")
        let model = AppModel(client: client, wallet: wallet.wallet, reminders: wallet.reminders, staffVault: .memory())
        client.language = "it"
        await model.start()
        XCTAssertEqual(model.shop?.name, "Example Shop")
        XCTAssertEqual(client.language, "en", "the shop has no Italian, so it answers in its default language")
        XCTAssertEqual(Texts.language, "en")
        XCTAssertEqual(model.catalogue?.catalogue?.categories.map(\.slug), ["example-category-1", "example-category-2", "example-category-3"])
        XCTAssertEqual(model.promotions.first?.title, "Cinco sesiones")
        XCTAssertEqual(transport.requests.first?.url?.query, "language=it")
        XCTAssertEqual(transport.pending, 0)
    }

    func testTheCatalogueKeptOnTheDeviceServesA304AndBrowsingOffline() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let cached = ShopClient(address: client.address, transport: transport, cache: ResponseCache(directory: directory), language: "es")
        var first = try FixtureTransport.answer("shop-catalogue/catalogue-get.es")
        first.headers = ["ETag": "\"v1\""]
        transport.queue(first)
        let model = CatalogueModel(client: cached)
        await model.load()
        XCTAssertEqual(model.catalogue?.categories.first?.name, "Categoría de ejemplo 1")
        XCTAssertFalse(model.offline)

        transport.queue(FixtureTransport.Answer(method: "GET", path: "/catalogue", status: 304, body: Data()))
        await model.load()
        XCTAssertEqual(transport.requests.last?.value(forHTTPHeaderField: "If-None-Match"), "\"v1\"")
        XCTAssertEqual(model.catalogue?.categories.count, 3)
        XCTAssertFalse(model.offline)

        let offline = FixtureTransport()
        let away = CatalogueModel(client: ShopClient(address: client.address, transport: offline, cache: ResponseCache(directory: directory), language: "es"))
        await away.load()
        XCTAssertTrue(away.offline, "with no connection the kept answer is shown")
        XCTAssertEqual(away.catalogue?.categories.first?.items.first?.title, model.catalogue?.categories.first?.items.first?.title)
        XCTAssertNil(away.failure)
    }

    func testARefusalShowsTheShopsOwnMessage() async throws {
        try transport.queue("reservations/availability-get.invalid-duration")
        let catalogue = try FixtureTransport.value("shop-catalogue/catalogue-get.es", as: ShopCatalogueHTTP.Catalogue.self)
        let item = catalogue.categories[2].items[0]
        let option = ShopCatalogueHTTP.PriceOption(label: "5 minutes", minutes: 5, price: item.options[0].price)
        let booking = BookingModel(item: item, option: option, shop: shop, client: client, wallet: wallet)
        await booking.choose(day: "2027-03-01")
        XCTAssertEqual(booking.failure, "This booking is too short or too long to book online. Please change the services.")
        XCTAssertEqual(booking.step, .day)
    }

    func testTextsFollowTheShopsLanguageWithTheirPlaceholdersInPlace() {
        Texts.language = "es"
        XCTAssertEqual(AppText.bookingPay(amount: "45,00 €"), "Pagar 45,00 €")
        XCTAssertEqual(AppText.homePercentOff(percent: "10"), "10 % de descuento")
        Texts.language = "de"
        XCTAssertEqual(AppText.bookingPay(amount: "45,00 €"), "45,00 € bezahlen")
        XCTAssertEqual(AppText.bookingDoneText(services: "Beispielleistung 1", date: "Montag, 1. März 2027", time: "09:00"), "Beispielleistung 1 am Montag, 1. März 2027 um 09:00.")
        Texts.language = "en"
        XCTAssertEqual(AppText.homePercentOff(percent: "10"), "10% off")
        XCTAssertEqual(AppText.walletSessions(left: "2", total: "5"), "Sessions left: 2 of 5")
    }

    func testTheSimulatedPaymentPageIsTheShopsInTheCustomersLanguage() throws {
        XCTAssertEqual(shop.simulatedPaymentPage(id: "cs_sim_1")?.absoluteString, "https://www.example.com/simulated-checkout?id=cs_sim_1")
        var spanish = shop!
        spanish.language = "es"
        XCTAssertEqual(spanish.simulatedPaymentPage(id: "cs_sim_1")?.absoluteString, "https://www.example.com/es/simulated-checkout?id=cs_sim_1")
    }
}
