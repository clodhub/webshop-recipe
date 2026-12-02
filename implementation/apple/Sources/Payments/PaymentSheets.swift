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
    // The sheets in the shop's look.
    static var shop: SheetLook {
        SheetLook(dark: ShopTheme.scheme == .dark, background: ShopTheme.Colour.background, surface: ShopTheme.Colour.surface, text: ShopTheme.Colour.text,
                  mutedText: ShopTheme.Colour.muted, accent: ShopTheme.Colour.accent, onAccent: ShopTheme.Colour.onAccent, border: ShopTheme.Colour.border,
                  danger: ShopTheme.Colour.error, cornerRadius: ShopTheme.Radius.md, fontName: ShopFonts.names[.body])
    }
}
