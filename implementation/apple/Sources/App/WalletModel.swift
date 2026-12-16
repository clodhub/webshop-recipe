import Foundation
import Observation

// The wallet's items with the shop's last answer about each, decoded.
struct WalletBooking: Identifiable {
    let item: WalletItem
    let booking: ReservationsHTTP.Booking
    var id: String { item.id }
    var token: String { item.secret }
}

struct WalletCard: Identifiable {
    let item: WalletItem
    let card: GiftCardsHTTP.GiftCard
    var id: String { item.id }
}

struct WalletPurchase: Identifiable {
    let item: WalletItem
    let purchase: GiftCardsHTTP.Purchase
    var id: String { item.id }
}

struct WalletMember: Identifiable {
    let item: WalletItem
    let member: MemberPricingHTTP.Member
    var id: String { item.id }
}

// customer-wallet's store on this device, refreshed from the shop: bookings with their tokens, gift cards, purchases and
// member codes, each with the answer of its own route. Booking reminders follow the bookings.
@MainActor @Observable
final class WalletModel {
    @ObservationIgnored let wallet: CustomerWallet
    @ObservationIgnored let reminders: ReminderScheduler
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored var now: () -> Date = Date.init
    @ObservationIgnored private var remindedFor: [String] = []
    var shopName = ""
    private(set) var bookings: [WalletBooking] = []
    private(set) var cards: [WalletCard] = []
    private(set) var purchases: [WalletPurchase] = []
    private(set) var members: [WalletMember] = []
    var failure: String?
    var offline = false
    var refreshing = false

    init(wallet: CustomerWallet, client: ShopClient, reminders: ReminderScheduler) {
        self.wallet = wallet
        self.client = client
        self.reminders = reminders
        _ = try? wallet.prune()
        sync()
    }

    var isEmpty: Bool { bookings.isEmpty && cards.isEmpty && purchases.isEmpty && members.isEmpty }

    // The soonest booking that has not ended and is confirmed or waiting for its payment.
    var nextBooking: WalletBooking? {
        bookings.filter { entry in
            [.confirmed, .pending].contains(entry.booking.status) && (Dates.instant(entry.booking.endsAt) ?? .distantPast) > now()
        }.first
    }

    func keep(booking fetched: Fetched<ReservationsHTTP.Booking>, token: String) {
        put([WalletItem(kind: .booking, id: fetched.value.id, secret: token, snapshot: fetched.text, refreshedAt: now(), expiresAt: Dates.instant(fetched.value.endsAt))])
    }

    // A purchase, and once it is paid its cards, each with the answer GET /gift-cards/{code} gives.
    func keep(purchase fetched: Fetched<GiftCardsHTTP.Purchase>, token: String) {
        let purchase = fetched.value
        let ends = purchase.cards.compactMap { Dates.instant($0.expiresAt) }.max() ?? Dates.instant(purchase.expiresAt)
        var items = [WalletItem(kind: .giftCardPurchase, id: purchase.id, secret: token, snapshot: fetched.text, refreshedAt: now(), expiresAt: ends)]
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        for card in purchase.cards {
            guard let data = try? encoder.encode(card) else { continue }
            items.append(WalletItem(kind: .giftCard, id: card.code, secret: card.code, snapshot: String(decoding: data, as: UTF8.self), refreshedAt: now(), expiresAt: Dates.instant(card.expiresAt)))
        }
        put(items)
    }

    // Reads every item again from the shop. An item the shop cannot answer for keeps its last answer.
    func refresh() async {
        refreshing = true
        defer { refreshing = false }
        offline = false
        for item in wallet.items {
            do {
                switch item.kind {
                case .booking:
                    keep(booking: try await client.get(ReservationsHTTP.Operation.bookingGet, path: ["id": item.id], query: ["token": item.secret],
                                                       as: ReservationsHTTP.Booking.self), token: item.secret)
                case .giftCard:
                    let fetched = try await client.get(GiftCardsHTTP.Operation.giftCardGet, path: ["code": item.secret], as: GiftCardsHTTP.GiftCard.self)
                    put([WalletItem(kind: .giftCard, id: item.id, secret: item.secret, snapshot: fetched.text, refreshedAt: now(), expiresAt: Dates.instant(fetched.value.expiresAt))])
                case .giftCardPurchase:
                    keep(purchase: try await client.get(GiftCardsHTTP.Operation.giftCardPurchaseGet, path: ["id": item.id], query: ["token": item.secret],
                                                        as: GiftCardsHTTP.Purchase.self), token: item.secret)
                case .member:
                    let fetched = try await client.get(MemberPricingHTTP.Operation.memberGet, path: ["code": item.secret], as: MemberPricingHTTP.Member.self)
                    put([WalletItem(kind: .member, id: item.id, secret: item.secret, snapshot: fetched.text, refreshedAt: now(), expiresAt: Dates.instant(fetched.value.expiresAt))])
                }
            } catch ShopError.offline {
                offline = true
                return
            } catch {
                continue
            }
        }
    }

    // Cancels a booking with its token; the answer says what is refunded.
    func cancel(_ entry: WalletBooking) async -> ReservationsHTTP.BookingCancelled? {
        do {
            let answer = try await client.send(ReservationsHTTP.Operation.bookingCancel, path: ["id": entry.id],
                                               body: ReservationsHTTP.CancelRequest(token: entry.token, language: client.language),
                                               as: ReservationsHTTP.BookingCancelled.self).value
            failure = nil
            await reminders.cancel(bookingId: entry.id)
            if let fetched = try? await client.get(ReservationsHTTP.Operation.bookingGet, path: ["id": entry.id], query: ["token": entry.token],
                                                   as: ReservationsHTTP.Booking.self) {
                keep(booking: fetched, token: entry.token)
            }
            return answer
        } catch {
            failure = ShopError.from(error).message
            return nil
        }
    }

    // What a confirmed address has at the shop (POST /wallet), merged in; answers how many items came.
    func importItems(verificationToken: String) async -> Int? {
        do {
            let answer = try await client.send(ShopHTTP.Operation.walletImport,
                                               body: ShopHTTP.WalletRequest(verificationToken: verificationToken, language: client.language),
                                               as: ShopHTTP.Wallet.self).value
            let at = now()
            func items(_ list: [ShopHTTP.WalletItem], _ kind: WalletItemKind) -> [WalletItem] {
                list.map { WalletItem(kind: kind, id: $0.id, secret: $0.secret, snapshot: $0.snapshot, refreshedAt: at, expiresAt: Dates.instant($0.expiresAt)) }
            }
            let found = items(answer.bookings, .booking) + items(answer.giftCards, .giftCard) + items(answer.giftCardPurchases, .giftCardPurchase)
                + items(answer.members, .member)
            failure = nil
            put(found)
            return found.count
        } catch {
            failure = ShopError.from(error).message
            return nil
        }
    }

    // Schedules the reminders of the confirmed bookings again, as when the customer has just allowed notifications.
    func remind() async {
        await reminders.update(bookings.map(\.booking), shopName: shopName)
    }

    private func put(_ items: [WalletItem]) {
        do {
            try wallet.put(items)
        } catch {
            failure = AppText.commonFailed
        }
        sync()
    }

    private func sync() {
        func decoded<Snapshot: Decodable>(_ kind: WalletItemKind, _ type: Snapshot.Type) -> [(WalletItem, Snapshot)] {
            wallet.items.filter { $0.kind == kind }.compactMap { item in
                guard let snapshot = item.snapshot, let value = try? JSONDecoder().decode(type, from: Data(snapshot.utf8)) else { return nil }
                return (item, value)
            }
        }
        bookings = decoded(.booking, ReservationsHTTP.Booking.self).map { WalletBooking(item: $0.0, booking: $0.1) }
            .sorted { $0.booking.startsAt < $1.booking.startsAt }
        cards = decoded(.giftCard, GiftCardsHTTP.GiftCard.self).map { WalletCard(item: $0.0, card: $0.1) }
        purchases = decoded(.giftCardPurchase, GiftCardsHTTP.Purchase.self).map { WalletPurchase(item: $0.0, purchase: $0.1) }
        members = decoded(.member, MemberPricingHTTP.Member.self).map { WalletMember(item: $0.0, member: $0.1) }
        let signature = bookings.map { "\($0.id) \($0.booking.status.rawValue) \($0.booking.startsAt)" }
        if signature != remindedFor {
            remindedFor = signature
            Task { await remind() }
        }
    }
}
