import SwiftUI

// What the customer keeps on this device: bookings with their cancel action, gift cards with their balance, purchases
// waiting for payment and member codes. Refreshed from the shop; imported for an address confirmed by email.
struct WalletScreen: View {
    let wallet: WalletModel
    let shop: ShopHTTP.Shop
    let client: ShopClient
    @State private var cancelling: WalletBooking?
    @State private var refund: String?
    @State private var importing = false
    @State private var adding: CalendarEntry?

    var body: some View {
        Column {
            if wallet.offline { Notice(text: AppText.commonOffline, tone: ShopTheme.Colour.warning) }
            if let failure = wallet.failure { Notice(text: failure) }
            if let refund { Notice(text: refund, tone: ShopTheme.Colour.info) }
            if wallet.isEmpty {
                Card { Text(AppText.walletEmpty).bodyText(ShopTheme.Colour.muted) }
            }
            if !wallet.bookings.isEmpty {
                Text(AppText.walletBookings).heading()
                ForEach(wallet.bookings) { entry in
                    VStack(alignment: .leading, spacing: 8) {
                        BookingCard(booking: entry.booking).accessibilityIdentifier("wallet-booking-\(entry.id)")
                        if entry.booking.status == .confirmed {
                            VStack(spacing: 8) {
                                #if canImport(EventKitUI)
                                if let entry = bookingCalendarEntry(entry.booking, shop: shop) {
                                    Button { adding = entry } label: { Label(AppText.bookingAddToCalendar, systemImage: "calendar.badge.plus") }
                                        .buttonStyle(SecondaryButtonStyle())
                                }
                                #endif
                                Button(AppText.walletCancel) { cancelling = entry }
                                    .buttonStyle(SecondaryButtonStyle())
                                    .accessibilityIdentifier("wallet-cancel-\(entry.id)")
                            }
                        }
                    }
                }
            }
            if !wallet.cards.isEmpty {
                Text(AppText.walletGiftCards).heading()
                ForEach(wallet.cards) { GiftCardView(card: $0.card, timeZone: shop.timeZone).accessibilityIdentifier("wallet-card-\($0.id)") }
            }
            let waiting = wallet.purchases.filter { $0.purchase.status == .pending }
            if !waiting.isEmpty {
                Text(AppText.walletPurchases).heading()
                ForEach(waiting) { entry in
                    Card {
                        StatusLabel(text: AppText.walletStatusPending, tone: ShopTheme.Colour.warning)
                        if let ends = Dates.instant(entry.purchase.expiresAt) {
                            Text(AppText.walletValidUntil(date: Dates.moment(ends, timeZone: shop.timeZone))).mutedText()
                        }
                    }
                }
            }
            if !wallet.members.isEmpty {
                Text(AppText.walletMembers).heading()
                ForEach(wallet.members) { entry in
                    Card {
                        Text(entry.member.code).font(.codeText).foregroundStyle(ShopTheme.Colour.accent).textSelection(.enabled)
                        if let plan = entry.member.plan.title { Text(AppText.walletMemberPlan(plan: plan)).bodyText() }
                        MemberStatusLabel(status: entry.member.status)
                        if let ends = Dates.instant(entry.member.expiresAt) {
                            Text(AppText.walletValidUntil(date: Dates.moment(ends, timeZone: shop.timeZone, time: false))).mutedText()
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Button(AppText.walletImport) { importing = true }
                .buttonStyle(SecondaryButtonStyle())
                .accessibilityIdentifier("wallet-import")
        }
        .shopScreen()
        .navigationTitle(AppText.tabsWallet)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { Task { await wallet.refresh() } } label: { Label(AppText.walletUpdate, systemImage: "arrow.clockwise") }
                    .disabled(wallet.refreshing)
                    .accessibilityIdentifier("wallet-update")
            }
        }
        .refreshable { await wallet.refresh() }
        .confirmationDialog(AppText.walletCancelQuestion, isPresented: Binding(get: { cancelling != nil }, set: { if !$0 { cancelling = nil } }),
                            titleVisibility: .visible, presenting: cancelling) { entry in
            Button(AppText.walletCancel, role: .destructive) {
                Task {
                    if let answer = await wallet.cancel(entry) { refund = AppText.walletRefund(amount: answer.refund.amount.text) }
                }
            }
            Button(AppText.walletKeep, role: .cancel) {}
        } message: { entry in
            // The kept answer said whether cancelling refunds; once its free cancellation time has passed, it no longer does.
            let refunds = entry.booking.refundOnCancel && (Dates.instant(entry.booking.freeCancellationUntil) ?? .distantPast) > Date()
            Text(refunds ? AppText.walletCancelRefund : AppText.walletCancelNoRefund)
        }
        .sheet(isPresented: $importing) {
            ImportSheet(wallet: wallet, verification: EmailVerificationModel(client: client))
        }
        #if canImport(EventKitUI)
        .sheet(item: $adding) { entry in
            CalendarEntrySheet(entry: entry) { _ in adding = nil }.ignoresSafeArea()
        }
        #endif
    }

}

struct MemberStatusLabel: View {
    let status: MemberPricingHTTP.MemberStatus

    var body: some View {
        switch status {
        case .active: StatusLabel(text: AppText.walletStatusActive, tone: ShopTheme.Colour.success)
        case .expired: StatusLabel(text: AppText.walletStatusMemberExpired, tone: ShopTheme.Colour.error)
        case .revoked: StatusLabel(text: AppText.walletStatusRevoked, tone: ShopTheme.Colour.error)
        case .unknown(let value): StatusLabel(text: value)
        }
    }
}

struct GiftCardStatusLabel: View {
    let status: GiftCardsHTTP.GiftCardState

    var body: some View {
        switch status {
        case .issued: StatusLabel(text: AppText.walletStatusIssued, tone: ShopTheme.Colour.success)
        case .redeemed: StatusLabel(text: AppText.walletStatusRedeemed, tone: ShopTheme.Colour.warning)
        case .expired: StatusLabel(text: AppText.walletStatusCardExpired, tone: ShopTheme.Colour.error)
        case .unknown(let value): StatusLabel(text: value)
        }
    }
}

extension CalendarEntry: Identifiable {
    public var id: String { uid }
}

struct GiftCardView: View {
    let card: GiftCardsHTTP.GiftCard
    let timeZone: String

    var body: some View {
        Card {
            Text(card.item?.name ?? card.value.text).heading(ShopTheme.Scale.h4)
            Text(card.code).font(.codeText).foregroundStyle(ShopTheme.Colour.accent).textSelection(.enabled)
                .accessibilityLabel(card.code.map { String($0) }.joined(separator: " "))
            if let balance = card.balance {
                Text(AppText.walletBalance(amount: balance.text)).bodyText()
            } else {
                Text(AppText.walletSessions(left: String(card.sessionsLeft), total: String(card.sessionsTotal))).bodyText()
            }
            GiftCardStatusLabel(status: card.status)
            if let ends = Dates.instant(card.expiresAt) {
                Text(AppText.walletValidUntil(date: Dates.moment(ends, timeZone: timeZone, time: false))).mutedText()
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// Brings back what an address has at the shop, once the customer confirms the address with the emailed code.
struct ImportSheet: View {
    let wallet: WalletModel
    @State var verification: EmailVerificationModel
    @State private var found: Int?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Column {
                Text(AppText.walletImport).heading(ShopTheme.Scale.h2)
                Text(AppText.walletImportText).bodyText(ShopTheme.Colour.textSoft)
                if let found {
                    Notice(text: AppText.walletImported(count: String(found)), tone: ShopTheme.Colour.success)
                    Button(AppText.commonDone) { dismiss() }.buttonStyle(PrimaryButtonStyle())
                } else {
                    VerificationView(model: verification) {
                        if let token = verification.token { found = await wallet.importItems(verificationToken: token) }
                    }
                    if let failure = wallet.failure { Notice(text: failure) }
                }
            }
            .shopScreen()
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(AppText.commonClose) { dismiss() } }
            }
        }
    }
}
