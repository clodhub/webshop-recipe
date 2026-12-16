import Foundation
import Observation

enum AppTab: Hashable {
    case home, services, giftCards, wallet, shop
}

// The app's state: the shop as GET /shop describes it, the catalogue, the promotions on now, the wallet and staff mode.
@MainActor @Observable
final class AppModel {
    @ObservationIgnored let client: ShopClient?
    @ObservationIgnored let walletModel: WalletModel?
    @ObservationIgnored let catalogue: CatalogueModel?
    @ObservationIgnored let staff: StaffModel?
    // A hosted unit test runs inside the app: the app then loads nothing.
    @ObservationIgnored let underTest: Bool
    var shop: ShopHTTP.Shop?
    var offline = false
    var failure: String?
    var promotions: [PromotionsHTTP.Promotion] = []
    var tab: AppTab = .home

    init(client: ShopClient?, wallet: CustomerWallet, reminders: ReminderScheduler, staffVault: StaffVault, underTest: Bool = false) {
        self.client = client
        self.underTest = underTest
        walletModel = client.map { WalletModel(wallet: wallet, client: $0, reminders: reminders) }
        catalogue = client.map { CatalogueModel(client: $0) }
        staff = client.map { StaffModel(client: $0, vault: staffVault) }
        staff?.hours.reload = { [weak self] in await self?.loadShop() }
    }

    static func live() -> AppModel {
        let underTest = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil
        Texts.language = Bundle.main.preferredLocalizations.first ?? "en"
        let address = ShellSettings.current.serverAddress.flatMap(URL.init(string:))
        let client = address.map { ShopClient(address: $0, cache: .standard(), language: Texts.language) }
        let storage: WalletStorage = underTest ? MemoryWalletStorage() : KeychainWalletStorage()
        let wallet = CustomerWallet(storage: storage)
        // For a test run that starts from an empty wallet: the launch argument -resetWallet YES.
        if UserDefaults.standard.bool(forKey: "resetWallet") { try? wallet.clear() }
        let staffVault: StaffVault = underTest ? .memory() : .keychain()
        // For a test run on a device that never signed staff in: -resetStaff YES.
        if UserDefaults.standard.bool(forKey: "resetStaff") { staffVault.forgetAll() }
        return AppModel(client: client, wallet: wallet, reminders: ReminderScheduler(), staffVault: staffVault, underTest: underTest)
    }

    func start() async {
        guard !underTest, client != nil else { return }
        await loadShop()
        guard shop != nil else { return }
        async let catalogue: Void = loadCatalogue()
        async let promotions: Void = loadPromotions()
        async let wallet: Void = refreshWallet()
        _ = await (catalogue, promotions, wallet)
    }

    func refreshWallet() async {
        await walletModel?.refresh()
    }

    // The shop answers in the language asked when it has it, else in its own default; the app's texts follow it.
    func loadShop() async {
        guard let client else { return }
        do {
            let fetched = try await client.cached(ShopHTTP.Operation.shopGet, key: "shop-\(client.language)", as: ShopHTTP.Shop.self)
            shop = fetched.value
            offline = fetched.offline
            failure = nil
            client.language = fetched.value.language
            Texts.language = fetched.value.language
            walletModel?.shopName = fetched.value.name
        } catch {
            failure = ShopError.from(error).message
        }
    }

    func loadCatalogue() async {
        await catalogue?.load()
    }

    func loadPromotions() async {
        guard let client, shop?.features.promotions == true else { return }
        promotions = (try? await client.get(PromotionsHTTP.Operation.promotionsList, as: PromotionsHTTP.Promotions.self).value.promotions) ?? promotions
    }

    // Back in front, maybe after paying in the browser: the shop and the wallet are read again.
    func becameActive() async {
        guard !underTest, shop != nil else { return }
        await loadShop()
        await refreshWallet()
    }
}

// The catalogue, kept on the device with its ETag so it can be browsed offline.
@MainActor @Observable
final class CatalogueModel {
    @ObservationIgnored private let client: ShopClient
    var catalogue: ShopCatalogueHTTP.Catalogue?
    var offline = false
    var failure: String?

    init(client: ShopClient) {
        self.client = client
    }

    func load() async {
        do {
            let fetched = try await client.cached(ShopCatalogueHTTP.Operation.catalogueGet, key: "catalogue-\(client.language)", as: ShopCatalogueHTTP.Catalogue.self)
            catalogue = fetched.value
            offline = fetched.offline
            failure = nil
        } catch {
            failure = ShopError.from(error).message
        }
    }

    func item(_ slug: String) -> ShopCatalogueHTTP.CatalogueItem? {
        catalogue?.categories.lazy.flatMap(\.items).first { $0.slug == slug }
    }
}

extension ShopHTTP.Shop {
    // The shop's simulated payment page, which stands in for the provider's page while the shop is not live.
    func simulatedPaymentPage(id: String) -> URL? {
        let root = siteAddress.hasSuffix("/") ? String(siteAddress.dropLast()) : siteAddress
        let prefix = language == defaultLanguage ? "" : "/\(language)"
        var components = URLComponents(string: "\(root)\(prefix)/simulated-checkout")
        components?.queryItems = [URLQueryItem(name: "id", value: id)]
        return components?.url
    }
}
