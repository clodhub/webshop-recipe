import SwiftUI

// Stripe's payment sheet (PaymentSheetPresenter, beside this file), as the app uses it; Sources/NoPayments stands in for a
// shop without the payments slot.
enum PaymentSheets {
    static let available = true

    // The Stripe API version the shop makes the sheet's ephemeral key for (the shop API's sheetApiVersion).
    static var apiVersion: String? { PaymentSheetPresenter.apiVersion }

    @MainActor
    static func presenter(for shop: ShopHTTP.Shop) -> SheetPaying {
        ShopPaymentSheet(presenter: PaymentSheetPresenter(merchantName: shop.name, look: .shop))
    }
}

@MainActor
final class ShopPaymentSheet: SheetPaying {
    private let presenter: PaymentSheetPresenter

    init(presenter: PaymentSheetPresenter) {
        self.presenter = presenter
    }

    func present(_ request: SheetPaymentRequest) async -> SheetPaymentOutcome {
        let outcome: SheetOutcome
        switch request {
        case let .stripe(publishableKey, clientSecret, customer, ephemeralKey, payerName, payerEmail):
            let payment = SheetPayment(publishableKey: publishableKey, clientSecret: clientSecret, customer: customer, ephemeralKey: ephemeralKey)
            outcome = await presenter.present(.stripe(payment, payer: SheetPayer(name: payerName, email: payerEmail)))
        case let .simulated(amount, settle):
            let texts = SimulatedSheetTexts(title: AppText.paymentSimulatedTitle, text: AppText.paymentSimulatedText, pay: AppText.bookingPay(amount: amount),
                                            close: AppText.commonClose)
            outcome = await presenter.present(.simulated(SimulatedSheetPayment(amount: amount, texts: texts, settle: settle)))
        }
        switch outcome {
        case .completed: return .completed
        case .cancelled: return .cancelled
        case .failed(let reason): return .failed(reason)
        }
    }
}

extension SheetLook {
    // The sheets in the shop's look, each colour drawn on the look's base (the sheet takes no translucent colour); a field's
    // boundary in text.muted, as the shop's own.
    static var shop: SheetLook {
        let tokens = ThemeTokens.current
        let drawn = { (colour: ThemeColour) in Color(colourOver(colour, tokens.colour.surface.base)) }
        return SheetLook(dark: tokens.scheme == "dark", background: drawn(tokens.colour.surface.base), surface: drawn(tokens.colour.surface.default),
                         text: drawn(tokens.colour.text.primary), mutedText: drawn(tokens.colour.text.muted), accent: drawn(tokens.colour.action.primary),
                         onAccent: drawn(tokens.colour.action.onPrimary), border: drawn(tokens.colour.text.muted), danger: drawn(tokens.colour.status.error),
                         cornerRadius: tokens.radius.control, fontName: bodyFontName)
    }

    // The body text's font as the app registered it, or nil when the look draws its body in the system's font.
    private static var bodyFontName: String? {
        let tokens = ThemeTokens.current
        let weight = Double(tokens.type[.body].weight)
        return tokens.fonts.first { $0.family == tokens.font.body.first }?.files
            .first { $0.platforms.contains("apple") && weight >= $0.weight.min && weight <= $0.weight.max }?.postScriptName
    }
}
