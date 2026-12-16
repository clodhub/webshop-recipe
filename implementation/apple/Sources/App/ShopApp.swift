import SwiftUI

@main
struct ShopApp: App {
    @State private var model: AppModel

    init() {
        ShopFonts.register()
        _model = State(initialValue: AppModel.live())
    }

    var body: some Scene {
        let model = model
        return ApplicationShell(ShellConfiguration(displayName: ShellSettings.current.displayName, tint: ShopTheme.Colour.accent,
                                                   colourScheme: ShopTheme.scheme,
                                                   becameActive: { Task { @MainActor in await model.becameActive() } })) {
            RootView().environment(model)
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        content
            .task { await model.start() }
    }

    @ViewBuilder private var content: some View {
        @Bindable var model = model
        if model.underTest {
            Color.clear
        } else if model.client == nil {
            Column { Notice(text: AppText.commonNoAddress) }.shopScreen()
        } else if let shop = model.shop, let client = model.client, let wallet = model.walletModel, let catalogue = model.catalogue {
            TabView(selection: $model.tab) {
                NavigationStack { HomeScreen(shop: shop, wallet: wallet) }
                    .tabItem { Label(AppText.tabsHome, systemImage: "house") }
                    .tag(AppTab.home)
                NavigationStack { CatalogueScreen(catalogue: catalogue, shop: shop, client: client, wallet: wallet) }
                    .tabItem { Label(AppText.tabsServices, systemImage: "list.bullet.rectangle") }
                    .tag(AppTab.services)
                if shop.features.giftCards {
                    NavigationStack { GiftCardScreen(shop: shop, client: client, wallet: wallet) }
                        .tabItem { Label(AppText.tabsGiftCards, systemImage: "gift") }
                        .tag(AppTab.giftCards)
                }
                NavigationStack { WalletScreen(wallet: wallet, shop: shop, client: client) }
                    .tabItem { Label(AppText.tabsWallet, systemImage: "wallet.pass") }
                    .tag(AppTab.wallet)
                NavigationStack { ShopScreen(shop: shop) }
                    .tabItem { Label(AppText.tabsShop, systemImage: "storefront") }
                    .tag(AppTab.shop)
            }
            .toolbarBackground(ShopTheme.Colour.surface, for: .tabBar)
            .toolbarBackground(.visible, for: .tabBar)
        } else if let failure = model.failure {
            Column { FailureView(message: failure) { Task { await model.start() } } }.shopScreen()
        } else {
            LoadingView().frame(maxWidth: .infinity, maxHeight: .infinity).background(ShopTheme.Colour.background.ignoresSafeArea())
        }
    }
}
