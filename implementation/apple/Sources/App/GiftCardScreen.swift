import SwiftUI

// Buying a gift card, paid as a booking's deposit is: in the payment sheet, or on the provider's page in the browser.
struct GiftCardScreen: View {
    let shop: ShopHTTP.Shop
    let client: ShopClient
    let wallet: WalletModel
    @State private var model: GiftCardModel
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase

    init(shop: ShopHTTP.Shop, client: ShopClient, wallet: WalletModel) {
        self.shop = shop
        self.client = client
        self.wallet = wallet
        _model = State(initialValue: GiftCardModel(shop: shop, client: client, wallet: wallet))
    }

    var body: some View {
        Column {
            switch model.step {
            case .choose: choose
            case .people: people
            case .verify: VerificationView(model: model.verification) { await model.verified() }
            case .paying: PaymentWait(paying: model.paying, amount: model.choice?.price ?? "", sheetPaid: model.sheetPaid, confirming: model.confirming,
                                      check: { await model.checkPayment(asked: true) }, pay: { await model.pay() })
            case .done: done
            }
            if let failure = model.failure { Notice(text: failure) }
            if let notice = model.notice { Notice(text: notice, tone: ShopTheme.Colour.info) }
            if model.busy { ProgressView().tint(ShopTheme.Colour.accent).frame(maxWidth: .infinity) }
        }
        .shopScreen()
        .navigationTitle(AppText.tabsGiftCards)
        .navigationBarTitleDisplayMode(.inline)
        .task {
            model.openPage = { openURL($0) }
            if model.options == nil { await model.load() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await model.checkPayment() } }
        }
    }

    @ViewBuilder private var choose: some View {
        if let options = model.options {
            Text(AppText.giftsIntro(days: String(options.validityDays))).bodyText(ShopTheme.Colour.textSoft)
            if !options.amounts.isEmpty {
                Text(AppText.giftsAmount).heading()
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 96), spacing: 8)], spacing: 8) {
                    ForEach(options.amounts, id: \.amount) { amount in
                        Button(amount.text) { model.choose(.amount(amount)) }
                            .buttonStyle(SecondaryButtonStyle())
                            .accessibilityIdentifier("gift-amount-\(amount.amount)")
                    }
                }
            }
            if !options.items.isEmpty {
                Text(AppText.giftsService).heading()
                ForEach(options.items, id: \.itemSlug) { item in
                    Card {
                        Text(item.title).heading(ShopTheme.Scale.h4)
                        Text(item.category).mutedText()
                        ForEach(item.options, id: \.label) { option in
                            Button { model.choose(.item(itemSlug: item.itemSlug, title: item.title, option: option)) } label: {
                                AmountRow(label: option.label, amount: option.price.text)
                            }
                            .buttonStyle(.plain)
                            .padding(.vertical, 4)
                            .accessibilityIdentifier("gift-item-\(item.itemSlug)-\(option.minutes ?? 0)")
                        }
                    }
                }
            }
        } else if model.failure == nil {
            LoadingView()
        } else {
            Button(AppText.commonRetry) { Task { await model.load() } }.buttonStyle(SecondaryButtonStyle())
        }
    }

    @ViewBuilder private var people: some View {
        if let choice = model.choice {
            Button {
                model.failure = nil
                model.step = .choose
            } label: {
                Label(AppText.commonBack, systemImage: "chevron.left").font(.shop(ShopTheme.Scale.bodySmall))
            }
            .foregroundStyle(ShopTheme.Colour.accent)
            Card {
                switch choice {
                case .amount(let money): Text(money.text).heading(ShopTheme.Scale.h2)
                case .item(_, let title, let option): AmountRow(label: "\(title), \(option.label)", amount: option.price.text, strong: true)
                }
            }
            Text(AppText.giftsFrom).heading()
            ShopField(label: AppText.giftsYourName, text: $model.buyerName, kind: .name, identifier: "gift-buyer-name")
            ShopField(label: AppText.giftsYourEmail, text: $model.buyerEmail, kind: .email, identifier: "gift-buyer-email")
            Text(AppText.giftsFor).heading()
            ShopField(label: AppText.giftsTheirName, text: $model.recipientName, kind: .name, identifier: "gift-recipient-name")
            ShopField(label: AppText.giftsTheirEmail, text: $model.recipientEmail, kind: .email, identifier: "gift-recipient-email")
            ShopField(label: AppText.giftsMessage, text: $model.message, identifier: "gift-message")
            Button(AppText.giftsBuy(amount: choice.price)) { Task { await model.next() } }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(model.busy)
                .accessibilityIdentifier("gift-buy")
            OtherWaysToPay(inSheet: shop.paysInSheet, busy: model.busy, identifier: "gift-other-ways") { await model.next(way: .page) }
        }
    }

    @ViewBuilder private var done: some View {
        Label(AppText.giftsDoneTitle, systemImage: "gift.fill").font(.shop(ShopTheme.Scale.h2)).foregroundStyle(ShopTheme.Colour.success)
            .accessibilityIdentifier("gift-done")
        Text(AppText.giftsDoneText(email: model.recipientEmail)).bodyText()
        ForEach(model.cards, id: \.code) { GiftCardView(card: $0, timeZone: shop.timeZone) }
        Button(AppText.commonDone) {
            let next = GiftCardModel(shop: shop, client: client, wallet: wallet)
            next.openPage = model.openPage
            next.options = model.options
            model = next
        }
        .buttonStyle(PrimaryButtonStyle())
    }
}
