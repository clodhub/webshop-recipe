import Foundation
import Observation

// Buying a gift card: an amount the shop suggests or a service, then the buyer and the recipient, the buyer's email address
// confirmed, then the payment with a card in the payment sheet, or on the provider's page in the browser for other ways to pay.
// The paid cards go into the wallet.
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
    @ObservationIgnored private let sheet: SheetPaying
    @ObservationIgnored var openPage: (URL) -> Void = { _ in }
    // The wait between two readings of the purchase while the shop confirms a payment.
    @ObservationIgnored var pause: (Duration) async -> Void = { try? await Task.sleep(for: $0) }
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
    var way: PaymentWay = .sheet
    var paying: Paying?
    // The sheet took the payment; the shop issues the cards once the payment's event reaches it.
    var sheetPaid = false
    var confirming = false
    var cards: [GiftCardsHTTP.GiftCard] = []
    var busy = false
    var failure: String?
    var notice: String?

    init(shop: ShopHTTP.Shop, client: ShopClient, wallet: WalletModel, sheet: SheetPaying? = nil) {
        self.shop = shop
        self.client = client
        self.wallet = wallet
        self.sheet = sheet ?? PaymentSheets.presenter(for: shop)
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

    // The buyer's address must be confirmed before the purchase, which is then paid as the customer chose.
    func next(way: PaymentWay? = nil) async {
        self.way = way ?? (shop.paysInSheet ? .sheet : .page)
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
        let inSheet = way == .sheet && shop.paysInSheet
        do {
            let request = GiftCardsHTTP.PurchaseRequest(
                language: client.language, gift: choice.gift,
                buyer: GiftCardsHTTP.Person(name: trimmed(buyerName), email: trimmed(buyerEmail)),
                recipient: GiftCardsHTTP.Person(name: trimmed(recipientName), email: trimmed(recipientEmail)),
                message: trimmed(message).isEmpty ? nil : trimmed(message), payment: inSheet ? .sheet : .checkout,
                sheetApiVersion: inSheet ? PaymentSheets.apiVersion : nil, verificationToken: verification.token)
            let created = try await client.send(GiftCardsHTTP.Operation.giftCardPurchase, body: request, as: GiftCardsHTTP.PurchaseCreated.self).value
            purchase = created.purchase
            failure = nil
            await read()
            let payment: Paying? = switch created.payment {
            case .checkout(let checkout): URL(string: checkout.url).map(Paying.page)
            case .sheet(let payment): shop.payment.publishableKey.map { key in
                .sheet(.stripe(publishableKey: key, clientSecret: payment.clientSecret, customer: payment.customer, ephemeralKey: payment.ephemeralKey,
                               payerName: trimmed(buyerName), payerEmail: trimmed(buyerEmail)))
            }
            case .simulated(let simulated) where inSheet: .sheet(.simulated(amount: choice.price, settle: { [client] in await client.payPaymentSimulated(simulated.id) }))
            case .simulated(let simulated): shop.simulatedPaymentPage(id: simulated.id).map(Paying.page)
            case .unknown: nil
            }
            guard let payment else {
                failure = AppText.commonFailed
                return
            }
            paying = payment
            step = .paying
            await pay()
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

    // Shows the sheet or opens the payment page: first, and again after the customer closed it unpaid. The purchase keeps its
    // payment until the time to pay ends.
    func pay() async {
        failure = nil
        notice = nil
        switch paying {
        case .page(let page)?:
            openPage(page)
        case .sheet(let request)?:
            switch await sheet.present(request) {
            case .completed:
                sheetPaid = true
                await confirm()
            case .cancelled:
                break
            case .failed(let reason):
                failure = reason ?? AppText.commonFailed
            }
        case nil:
            break
        }
    }

    // Reads the purchase until the shop has issued its cards, for a while; then "I have paid" reads it again.
    private func confirm() async {
        confirming = true
        defer { confirming = false }
        for attempt in 1...BookingModel.confirmationReads {
            guard let fetched = await read() else { return }
            switch fetched.status {
            case .paid:
                cards = fetched.cards
                step = .done
                return
            case .expired:
                failure = AppText.paymentExpired
                return
            default:
                if attempt < BookingModel.confirmationReads { await pause(.seconds(1)) }
            }
        }
        notice = AppText.paymentNotYet
    }

    // Back from the browser, or "I have paid": once the purchase is paid its cards are in the wallet.
    func checkPayment(asked: Bool = false) async {
        guard step == .paying, !confirming else { return }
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
