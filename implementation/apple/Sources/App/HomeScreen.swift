import SwiftUI

// The shop's welcome, the customer's next booking from the wallet, and the promotions on now.
struct HomeScreen: View {
    @Environment(AppModel.self) private var model
    let shop: ShopHTTP.Shop
    let wallet: WalletModel

    var body: some View {
        Column {
            VStack(alignment: .leading, spacing: 6) {
                Text(AppText.homeWelcome(shop: shop.name)).heading(ShopTheme.Scale.h1)
                Text(shop.tagline).bodyText(ShopTheme.Colour.textSoft)
            }
            if model.offline { Notice(text: AppText.commonOffline, tone: ShopTheme.Colour.warning) }
            Text(AppText.homeNextBooking).heading()
            if let next = wallet.nextBooking {
                Button { model.tab = .wallet } label: { BookingCard(booking: next.booking) }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("home-next-booking")
            } else {
                Card { Text(AppText.homeNoBooking).bodyText(ShopTheme.Colour.muted) }
            }
            if shop.features.booking {
                Button(AppText.homeBook) { model.tab = .services }
                    .buttonStyle(PrimaryButtonStyle())
                    .accessibilityIdentifier("home-book")
            }
            if !model.promotions.isEmpty {
                Text(AppText.homePromotions).heading()
                ForEach(model.promotions, id: \.id) { PromotionCard(promotion: $0) }
            }
        }
        .shopScreen()
        .navigationTitle(shop.name)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable {
            await model.loadPromotions()
            await model.refreshWallet()
        }
    }
}

// A booking as the shop last answered for it: its services, day and time, place and state.
struct BookingCard: View {
    let booking: ReservationsHTTP.Booking

    var body: some View {
        Card {
            Text(booking.services.map(\.itemName).joined(separator: ", ")).heading(ShopTheme.Scale.h4)
            Text(AppText.commonDateAtTime(date: Dates.day(booking.date), time: booking.time)).bodyText()
            if case .shop(let place) = booking.place {
                Text([place.name, place.address].filter { !$0.isEmpty }.joined(separator: ", ")).mutedText()
            }
            Text(bookingStatusText(booking.status)).font(.shop(ShopTheme.Scale.bodySmall)).foregroundStyle(colour(booking.status))
        }
        .accessibilityElement(children: .combine)
    }

    private func colour(_ status: ReservationsHTTP.BookingStatus) -> Color {
        switch status {
        case .confirmed, .completed: ShopTheme.Colour.success
        case .pending: ShopTheme.Colour.warning
        default: ShopTheme.Colour.error
        }
    }
}

func bookingStatusText(_ status: ReservationsHTTP.BookingStatus) -> String {
    switch status {
    case .pending: AppText.walletStatusPending
    case .confirmed: AppText.walletStatusConfirmed
    case .cancelled: AppText.walletStatusCancelled
    case .expired: AppText.walletStatusExpired
    case .completed: AppText.walletStatusCompleted
    case .unknown(let value): value
    }
}

// A promotion: its packs of sessions at a discount, each length with the pack's price and the price of as many single sessions.
struct PromotionCard: View {
    let promotion: PromotionsHTTP.Promotion

    var body: some View {
        Card {
            if let image = promotion.image, let url = URL(string: image) {
                AsyncImage(url: url) { picture in
                    picture.resizable().scaledToFill()
                } placeholder: {
                    ShopTheme.Colour.raised
                }
                .frame(height: 140)
                .frame(maxWidth: .infinity)
                .clipShape(RoundedRectangle(cornerRadius: ShopTheme.Radius.md))
                .accessibilityHidden(true)
            }
            Text(promotion.title).heading(ShopTheme.Scale.h4)
            Text([AppText.homePackOf(count: String(promotion.packSize)), AppText.homePercentOff(percent: String(promotion.discountPercent))].joined(separator: ", "))
                .font(.shop(ShopTheme.Scale.bodySmall))
                .foregroundStyle(ShopTheme.Colour.accent)
            if !promotion.conditions.isEmpty { Text(promotion.conditions).mutedText() }
            ForEach(promotion.items, id: \.itemSlug) { item in
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.name).bodyText()
                    ForEach(item.options, id: \.minutes) { option in
                        Text(AppText.homePackPrice(label: option.label, pack: option.pack.text, single: option.single.text)).mutedText()
                    }
                }
            }
        }
    }
}
