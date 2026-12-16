import Foundation
import Observation

// Buying a gift card: an amount the shop suggests or a service, then the buyer and the recipient, the buyer's email address
// confirmed, then the payment on the provider's page in the browser. The paid cards go into the wallet.
@MainActor @Observable
final class GiftCardModel {
    enum Step {
        case choose, people, verify, paying, done
    }

    enum Choice: Equatable {
        case amount(GiftCardsHTTP.Money)
        case item(itemSlug: String, title: String, option: GiftCardsHTTP.PriceOption)

        var price: String {
            switch self {
            case .amount(let money): money.text
            case .item(_, _, let option): option.price.text
            }
        }

        var gift: GiftCardsHTTP.GiftChoice {
            switch self {
            case .amount(let money): .amount(GiftCardsHTTP.GiftAmount(amount: money.amount))
            case .item(let slug, _, let option): .item(GiftCardsHTTP.GiftItemChoice(itemSlug: slug, minutes: option.minutes))
            }
        }
    }

    @ObservationIgnored let shop: ShopHTTP.Shop
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored private let wallet: WalletModel
    @ObservationIgnored var openPage: (URL) -> Void = { _ in }
    let verification: EmailVerificationModel

    var step: Step = .choose
    var options: GiftCardsHTTP.GiftCardOptions?
    var choice: Choice?
    var buyerName = ""
    var buyerEmail = ""
    var recipientName = ""
    var recipientEmail = ""
    var message = ""
    var purchase: GiftCardsHTTP.PurchaseReference?
    var paymentPage: URL?
    var cards: [GiftCardsHTTP.GiftCard] = []
    var busy = false
    var failure: String?
    var notice: String?

    init(shop: ShopHTTP.Shop, client: ShopClient, wallet: WalletModel) {
        self.shop = shop
        self.client = client
        self.wallet = wallet
        verification = EmailVerificationModel(client: client)
    }

    var peopleComplete: Bool {
        [buyerName, buyerEmail, recipientName, recipientEmail].allSatisfy { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    func load() async {
        busy = true
        defer { busy = false }
        do {
            options = try await client.get(GiftCardsHTTP.Operation.giftCardOptions, as: GiftCardsHTTP.GiftCardOptions.self).value
            failure = nil
        } catch {
            failure = ShopError.from(error).message
        }
    }

    func choose(_ choice: Choice) {
        self.choice = choice
        failure = nil
        step = .people
    }

    // The buyer's address must be confirmed before the purchase.
    func next() async {
        guard peopleComplete else {
            failure = AppText.commonFillIn
            return
        }
        if verification.confirmed(buyerEmail) {
            await buy()
        } else {
            verification.email = buyerEmail
            failure = nil
            step = .verify
        }
    }

    func verified() async {
        buyerEmail = verification.sentTo ?? buyerEmail
        await buy()
    }

    func buy() async {
        guard let choice else { return }
        busy = true
        defer { busy = false }
        do {
            let request = GiftCardsHTTP.PurchaseRequest(
                language: client.language, gift: choice.gift,
                buyer: GiftCardsHTTP.Person(name: trimmed(buyerName), email: trimmed(buyerEmail)),
                recipient: GiftCardsHTTP.Person(name: trimmed(recipientName), email: trimmed(recipientEmail)),
                message: trimmed(message).isEmpty ? nil : trimmed(message), payment: .checkout, verificationToken: verification.token)
            let created = try await client.send(GiftCardsHTTP.Operation.giftCardPurchase, body: request, as: GiftCardsHTTP.PurchaseCreated.self).value
            purchase = created.purchase
            failure = nil
            await read()
            let page: URL? = switch created.payment {
            case .checkout(let checkout): URL(string: checkout.url)
            case .simulated(let simulated): shop.simulatedPaymentPage(id: simulated.id)
            case .sheet, .unknown: nil
            }
            guard let page else {
                failure = AppText.commonFailed
                return
            }
            paymentPage = page
            step = .paying
            openPage(page)
        } catch {
            let refusal = ShopError.from(error)
            if refusal.code == GiftCardsHTTP.ErrorCode.emailNotVerified.rawValue {
                verification.email = buyerEmail
                step = .verify
            } else {
                step = .people
            }
            failure = refusal.message
        }
    }

    func openPaymentPageAgain() {
        if let paymentPage { openPage(paymentPage) }
    }

    // Back from the browser, or "I have paid": once the purchase is paid its cards are in the wallet.
    func checkPayment(asked: Bool = false) async {
        guard step == .paying else { return }
        busy = true
        defer { busy = false }
        guard let fetched = await read() else { return }
        switch fetched.status {
        case .paid:
            cards = fetched.cards
            notice = nil
            step = .done
        case .expired:
            failure = AppText.paymentExpired
        default:
            notice = asked ? AppText.paymentNotYet : nil
        }
    }

    @discardableResult
    private func read() async -> GiftCardsHTTP.Purchase? {
        guard let purchase else { return nil }
        do {
            let fetched = try await client.get(GiftCardsHTTP.Operation.giftCardPurchaseGet, path: ["id": purchase.id], query: ["token": purchase.token],
                                               as: GiftCardsHTTP.Purchase.self)
            wallet.keep(purchase: fetched, token: purchase.token)
            return fetched.value
        } catch {
            failure = ShopError.from(error).message
            return nil
        }
    }

    private func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
}
