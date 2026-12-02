import Foundation

// How the customer pays: in the payment sheet, or on the provider's page in the browser ("Other ways to pay").
enum PaymentWay {
    case sheet, page
}

// What the customer is paying: the provider's page, opened in the browser, or a payment in the sheet.
enum Paying {
    case page(URL)
    case sheet(SheetPaymentRequest)
}

// A payment for the app's sheet (PaymentSheets, in Sources/Payments, or its stand-in in Sources/NoPayments): Stripe's
// sheet for a live shop's sheet payment, the simulated sheet for a shop that is not live, settled through the shop.
enum SheetPaymentRequest {
    case stripe(publishableKey: String, clientSecret: String, customer: String, ephemeralKey: String, payerName: String?, payerEmail: String?)
    case simulated(amount: String, settle: @MainActor () async -> String?)
}

// How the sheet ended: paid (the shop confirms it once the payment's event reaches it), closed unpaid, or failed with the
// sheet's reason.
enum SheetPaymentOutcome: Equatable {
    case completed
    case cancelled
    case failed(String?)
}

@MainActor
protocol SheetPaying: AnyObject {
    func present(_ request: SheetPaymentRequest) async -> SheetPaymentOutcome
}

extension ShopHTTP.Shop {
    // Whether the app pays in its sheet: it has the sheet (with the payments slot), and the shop offers it, a live shop once its
    // publishable key is set (GET /shop's payment.sheet). Otherwise the payment is the provider's page.
    var paysInSheet: Bool {
        PaymentSheets.available && payment.sheet && (payment.mode != .live || payment.publishableKey != nil)
    }
}

extension ShopClient {
    // Pays a simulated payment as the provider's page would (POST /payments/{id}/simulate): nil once it is paid, else the
    // shop's refusal.
    func payPaymentSimulated(_ id: String) async -> String? {
        do {
            _ = try await send(PaymentsHTTP.Operation.paymentSimulate, path: ["id": id], body: PaymentsHTTP.SimulateRequest(action: .pay, language: language),
                               as: PaymentsHTTP.SimulateResult.self)
            return nil
        } catch {
            return ShopError.from(error).message
        }
    }
}
