#if canImport(StripePaymentSheet)
import StripePaymentSheet
import SwiftUI
import UIKit
import XCTest
@testable import Shop

// The presenter without Stripe's servers: the API version the app sends, the sheet's configuration from the shop's
// payment and the app's look, the SDK's results as outcomes, and the simulated sheet presented over the front screen.
@MainActor
final class PaymentSheetPresenterTests: XCTestCase {
    private let texts = SimulatedSheetTexts(title: "Test payment", text: "This shop is not live: no money moves.", pay: "Pay €25", close: "Close")
    private let payment = SheetPayment(publishableKey: "pk_test_example", clientSecret: "pi_1_secret_2", customer: "cus_example",
                                       ephemeralKey: "ek_test_1")

    func testTheApiVersionIsOneTheShopTakes() {
        // The shop's API takes a Stripe API version as 2020-08-27 or 2026-09-30.endive.
        let version = PaymentSheetPresenter.apiVersion
        XCTAssertNotNil(version.range(of: #"^\d{4}-\d{2}-\d{2}(\.[a-z]+)?$"#, options: .regularExpression), version)
        XCTAssertEqual(version, STPAPIClient.apiVersion)
    }

    func testTheSheetTakesTheShopsPaymentThePayerAndTheAppsLook() {
        let look = SheetLook(dark: true, background: .black, surface: Color(white: 0.1), text: .white, mutedText: .gray, accent: .yellow,
                             onAccent: .black, border: .gray, danger: .red, cornerRadius: 10)
        let configuration = PaymentSheetPresenter(merchantName: "Example Shop", look: look, returnURL: "example-shop://payment")
            .configuration(for: payment, payer: SheetPayer(name: "Sam Example", email: "sam@example.com"))
        XCTAssertEqual(configuration.apiClient.publishableKey, "pk_test_example")
        XCTAssertFalse(configuration.apiClient === STPAPIClient.shared, "each sheet has its own client, with the shop's key")
        XCTAssertEqual(configuration.merchantDisplayName, "Example Shop")
        XCTAssertNil(configuration.customer, "a guest's sheet: no saved cards, no box to save one")
        XCTAssertEqual(configuration.defaultBillingDetails.name, "Sam Example")
        XCTAssertEqual(configuration.defaultBillingDetails.email, "sam@example.com")
        XCTAssertFalse(configuration.allowsDelayedPaymentMethods)
        XCTAssertEqual(configuration.link.display, .never)
        XCTAssertEqual(configuration.returnURL, "example-shop://payment")
        XCTAssertEqual(configuration.style, .alwaysDark)
        XCTAssertEqual(configuration.appearance.colors.primary, UIColor(Color.yellow))
        XCTAssertEqual(configuration.appearance.primaryButton.backgroundColor, UIColor(Color.yellow))
        XCTAssertEqual(configuration.appearance.primaryButton.textColor, UIColor(Color.black))
        XCTAssertEqual(configuration.appearance.colors.background, UIColor(Color.black))
        XCTAssertEqual(configuration.appearance.cornerRadius, 10)

        let plain = PaymentSheetPresenter(merchantName: "Example Shop").configuration(for: payment)
        XCTAssertEqual(plain.style, .automatic)
        XCTAssertNil(plain.returnURL)
        XCTAssertNil(plain.defaultBillingDetails.email)
        XCTAssertEqual(plain.appearance, PaymentSheet.Appearance.default)
    }

    func testTheSheetsResultsAreOutcomes() {
        XCTAssertEqual(PaymentSheetPresenter.outcome(.completed), .completed)
        XCTAssertEqual(PaymentSheetPresenter.outcome(.canceled), .cancelled)
        let declined = NSError(domain: "example", code: 1, userInfo: [NSLocalizedDescriptionKey: "Your card was declined."])
        XCTAssertEqual(PaymentSheetPresenter.outcome(.failed(error: declined)), .failed("Your card was declined."))
    }

    func testTheSimulatedSheetPaysOnceAndKeepsARefusal() async {
        var answers: [String?] = ["The time to pay has passed.", nil]
        var settled = 0
        var ended: [SheetOutcome] = []
        let state = SimulatedSheetState {
            settled += 1
            return answers.removeFirst()
        }
        state.finished = { ended.append($0) }
        await state.pay()
        XCTAssertEqual(state.refusal, "The time to pay has passed.")
        XCTAssertNil(state.outcome, "a refusal keeps the sheet open")
        await state.pay()
        XCTAssertNil(state.refusal)
        XCTAssertEqual(state.outcome, .completed)
        await state.pay()
        state.close()
        XCTAssertEqual(settled, 2)
        XCTAssertEqual(ended, [.completed])
    }

    func testClosingTheSimulatedSheetPaysNothing() {
        var settled = 0
        var ended: [SheetOutcome] = []
        let state = SimulatedSheetState {
            settled += 1
            return nil
        }
        state.finished = { ended.append($0) }
        state.close()
        state.close()
        XCTAssertEqual(settled, 0)
        XCTAssertEqual(ended, [.cancelled])
    }

    func testTheSimulatedSheetIsPresentedOverTheFrontScreen() async throws {
        let presenter = PaymentSheetPresenter(merchantName: "Example Shop")
        let front = try XCTUnwrap(PaymentSheetPresenter.frontController())
        var settled = 0
        let paid = Task { await presenter.present(.simulated(SimulatedSheetPayment(amount: "€25", texts: texts) {
            settled += 1
            return nil
        })) }
        let sheet = try await presentedSheet(over: front)
        XCTAssertEqual(sheet.rootView.amount, "€25")
        XCTAssertEqual(sheet.rootView.merchantName, "Example Shop")
        XCTAssertEqual(sheet.rootView.texts.pay, "Pay €25")
        await sheet.rootView.state.pay()
        let outcome = await paid.value
        XCTAssertEqual(outcome, .completed)
        XCTAssertEqual(settled, 1)
        XCTAssertNil(front.presentedViewController, "the sheet is gone once it answers")

        let closed = Task { await presenter.present(.simulated(SimulatedSheetPayment(amount: "€25", texts: texts) {
            settled += 1
            return nil
        })) }
        try await presentedSheet(over: front).rootView.state.close()
        let second = await closed.value
        XCTAssertEqual(second, .cancelled)
        XCTAssertEqual(settled, 1)
    }

    private struct NotPresented: Error {}

    private func presentedSheet(over front: UIViewController) async throws -> UIHostingController<SimulatedPaymentSheet> {
        for _ in 0..<200 {
            if let sheet = front.presentedViewController as? UIHostingController<SimulatedPaymentSheet>, !sheet.isBeingPresented { return sheet }
            try await Task.sleep(for: .milliseconds(50))
        }
        throw NotPresented()
    }
}
#endif
