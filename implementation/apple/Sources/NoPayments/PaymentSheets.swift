// Stands in for the payment sheet in a shop without the payments slot: there is no sheet, so the app pays on the provider's page.
enum PaymentSheets {
    static let available = false
    static let apiVersion: String? = nil

    @MainActor
    static func presenter(for shop: ShopHTTP.Shop) -> SheetPaying {
        NoPaymentSheet()
    }
}

@MainActor
final class NoPaymentSheet: SheetPaying {
    func present(_ request: SheetPaymentRequest) async -> SheetPaymentOutcome {
        .failed(nil)
    }
}
