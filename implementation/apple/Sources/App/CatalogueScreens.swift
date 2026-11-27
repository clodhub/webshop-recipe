import SwiftUI

enum CatalogueRoute: Hashable {
    case category(String)
    case item(String)
}

// The categories, then a category's items, then an item with its lengths, prices and sections.
struct CatalogueScreen: View {
    let catalogue: CatalogueModel
    let shop: ShopHTTP.Shop
    let client: ShopClient
    let wallet: WalletModel

    var body: some View {
        Column {
            if catalogue.offline { Notice(text: AppText.commonOffline, tone: ShopTheme.Colour.warning) }
            if let answer = catalogue.catalogue {
                if answer.categories.isEmpty { Text(AppText.catalogueEmpty).bodyText(ShopTheme.Colour.muted) }
                ForEach(answer.categories, id: \.slug) { category in
                    NavigationLink(value: CatalogueRoute.category(category.slug)) {
                        Card {
                            HStack(alignment: .center, spacing: 12) {
                                if category.image != nil { Picture(address: category.image, height: 64).frame(width: 64) }
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(category.name).heading(ShopTheme.Scale.h4)
                                    if let price = category.minPrice { Text(AppText.catalogueFrom(price: price.text)).mutedText() }
                                }
                                Spacer()
                                Image(systemName: "chevron.right").foregroundStyle(ShopTheme.Colour.muted).accessibilityHidden(true)
                            }
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("category-\(category.slug)")
                }
            } else if let failure = catalogue.failure {
                FailureView(message: failure) { Task { await catalogue.load() } }
            } else {
                LoadingView()
            }
        }
        .shopScreen()
        .navigationTitle(AppText.tabsServices)
        .navigationBarTitleDisplayMode(.inline)
        .navigationDestination(for: CatalogueRoute.self) { route in
            switch route {
            case .category(let slug):
                if let category = catalogue.catalogue?.categories.first(where: { $0.slug == slug }) { CategoryScreen(category: category) }
            case .item(let slug):
                if let item = catalogue.item(slug) { ItemScreen(item: item, shop: shop, client: client, wallet: wallet) }
            }
        }
        .refreshable { await catalogue.load() }
        .task { if catalogue.catalogue == nil { await catalogue.load() } }
    }
}

struct CategoryScreen: View {
    let category: ShopCatalogueHTTP.Category

    var body: some View {
        Column {
            ForEach(category.items, id: \.slug) { item in
                NavigationLink(value: CatalogueRoute.item(item.slug)) {
                    Card {
                        Picture(address: item.image, height: 140)
                        Text(item.title).heading(ShopTheme.Scale.h4)
                        Text(item.description).bodyText(ShopTheme.Colour.textSoft).lineLimit(3)
                        if let cheapest = item.options.first { Text(AppText.catalogueFrom(price: cheapest.price.text)).foregroundStyle(ShopTheme.Colour.accent).font(.shop(ShopTheme.Scale.body)) }
                    }
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("item-\(item.slug)")
            }
        }
        .shopScreen()
        .navigationTitle(category.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct ItemScreen: View {
    @Environment(AppModel.self) private var model
    let item: ShopCatalogueHTTP.CatalogueItem
    let shop: ShopHTTP.Shop
    let client: ShopClient
    let wallet: WalletModel
    @State private var booking: BookingModel?

    var body: some View {
        Column {
            Picture(address: item.image, height: 200)
            Text(item.title).heading(ShopTheme.Scale.h1)
            Text(item.description).bodyText(ShopTheme.Colour.textSoft)
            if item.atHome && shop.features.homeVisits { Label(AppText.catalogueAtHome, systemImage: "house").mutedText() }
            if item.asGift && shop.features.giftCards { Label(AppText.catalogueAsGift, systemImage: "gift").mutedText() }
            Card {
                Text(AppText.cataloguePrices).heading(ShopTheme.Scale.h4)
                ForEach(item.options, id: \.label) { option in
                    VStack(alignment: .leading, spacing: 8) {
                        AmountRow(label: option.label, amount: option.price.text)
                        if shop.features.booking, option.minutes != nil {
                            Button(AppText.catalogueBookOption(label: option.label)) {
                                booking = BookingModel(item: item, option: option, shop: shop, client: client, wallet: wallet)
                            }
                            .buttonStyle(PrimaryButtonStyle())
                            .accessibilityIdentifier("book-\(option.minutes ?? 0)")
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
            section(AppText.catalogueBenefits, item.sections.benefits)
            if let expect = item.sections.whatToExpect, !expect.isEmpty {
                Card {
                    Text(AppText.catalogueWhatToExpect).heading(ShopTheme.Scale.h4)
                    Text(expect).bodyText(ShopTheme.Colour.textSoft)
                }
            }
            section(AppText.catalogueRecommendedFor, item.sections.recommendedFor)
            section(AppText.catalogueAftercare, item.sections.aftercare)
        }
        .shopScreen()
        .navigationTitle(item.title)
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $booking) { model in
            BookingFlowView(model: model, wallet: wallet)
        }
    }

    @ViewBuilder private func section(_ title: String, _ lines: [String]) -> some View {
        if !lines.isEmpty {
            Card {
                Text(title).heading(ShopTheme.Scale.h4)
                ForEach(lines, id: \.self) { line in
                    Label { Text(line).bodyText(ShopTheme.Colour.textSoft) } icon: {
                        Image(systemName: "circle.fill").font(.system(size: 6)).foregroundStyle(ShopTheme.Colour.accent)
                    }
                }
            }
        }
    }
}

extension BookingModel: Identifiable {}

// A picture from the shop's server, or nothing when the shop has none.
struct Picture: View {
    let address: String?
    let height: CGFloat

    var body: some View {
        if let address, let url = URL(string: address) {
            AsyncImage(url: url) { picture in
                picture.resizable().scaledToFill()
            } placeholder: {
                ShopTheme.Colour.raised
            }
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .clipShape(RoundedRectangle(cornerRadius: ShopTheme.Radius.md))
            .accessibilityHidden(true)
        }
    }
}
