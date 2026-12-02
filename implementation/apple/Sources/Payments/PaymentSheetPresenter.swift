import StripePaymentSheet
import SwiftUI
import UIKit

// What a payment sheet needs: the shop API's sheet payment (its client secret, customer and ephemeral key) with the
// publishable key GET /shop gives.
public struct SheetPayment: Equatable, Sendable {
    public var publishableKey: String
    public var clientSecret: String
    public var customer: String
    public var ephemeralKey: String

    public init(publishableKey: String, clientSecret: String, customer: String, ephemeralKey: String) {
        self.publishableKey = publishableKey
        self.clientSecret = clientSecret
        self.customer = customer
        self.ephemeralKey = ephemeralKey
    }
}

// The customer as the sheet fills them in.
public struct SheetPayer: Equatable, Sendable {
    public var name: String?
    public var email: String?

    public init(name: String? = nil, email: String? = nil) {
        self.name = name
        self.email = email
    }
}

// A payment of a shop that is not live: the amount and texts the simulated sheet shows, and the app's call that pays it (the
// shop's POST /payments/{id}/simulate), which answers nil once it is paid, else the shop's refusal.
public struct SimulatedSheetPayment {
    public var amount: String
    public var texts: SimulatedSheetTexts
    public var settle: @MainActor () async -> String?

    public init(amount: String, texts: SimulatedSheetTexts, settle: @escaping @MainActor () async -> String?) {
        self.amount = amount
        self.texts = texts
        self.settle = settle
    }
}

public enum PaymentSheetPayment {
    case stripe(SheetPayment, payer: SheetPayer = SheetPayer())
    case simulated(SimulatedSheetPayment)
}

// How a payment sheet ended. Completed means the customer paid; the shop confirms what was bought when the payment's event
// reaches its webhook. Cancelled means the customer closed the sheet, and the payment can be presented again. Failed carries
// the SDK's reason in the device's language, or nil when there was no screen to show the sheet on.
public enum SheetOutcome: Equatable, Sendable {
    case completed
    case cancelled
    case failed(String?)
}

// The sheet in the app's look: its colours, corners and font, dark or light whatever the device's mode.
public struct SheetLook {
    public var dark: Bool
    public var background: Color
    public var surface: Color
    public var text: Color
    public var mutedText: Color
    public var accent: Color
    public var onAccent: Color
    public var border: Color
    public var danger: Color
    public var cornerRadius: CGFloat
    // The PostScript name of a font the app registered, or nil for the system font.
    public var fontName: String?

    public init(dark: Bool, background: Color, surface: Color, text: Color, mutedText: Color, accent: Color, onAccent: Color, border: Color,
                danger: Color, cornerRadius: CGFloat, fontName: String? = nil) {
        self.dark = dark
        self.background = background
        self.surface = surface
        self.text = text
        self.mutedText = mutedText
        self.accent = accent
        self.onAccent = onAccent
        self.border = border
        self.danger = danger
        self.cornerRadius = cornerRadius
        self.fontName = fontName
    }

    public var appearance: PaymentSheet.Appearance {
        var appearance = PaymentSheet.Appearance()
        appearance.colors.background = UIColor(background)
        appearance.colors.componentBackground = UIColor(surface)
        appearance.colors.componentBorder = UIColor(border)
        appearance.colors.componentDivider = UIColor(border)
        appearance.colors.text = UIColor(text)
        appearance.colors.textSecondary = UIColor(mutedText)
        appearance.colors.componentText = UIColor(text)
        appearance.colors.componentPlaceholderText = UIColor(mutedText)
        appearance.colors.icon = UIColor(mutedText)
        appearance.colors.danger = UIColor(danger)
        appearance.colors.primary = UIColor(accent)
        appearance.cornerRadius = cornerRadius
        appearance.primaryButton.backgroundColor = UIColor(accent)
        appearance.primaryButton.textColor = UIColor(onAccent)
        if let fontName, let font = UIFont(name: fontName, size: UIFont.labelFontSize) { appearance.font.base = font }
        return appearance
    }
}

@MainActor
public protocol PaymentSheetPresenting: AnyObject {
    func present(_ payment: PaymentSheetPayment) async -> SheetOutcome
}

// Presents a payment over the app's front screen and answers how it ended: Stripe's payment sheet, cards only, for a live
// shop, and the simulated sheet for a shop that is not live. The app asks the shop for a sheet payment with apiVersion, so the
// shop makes the ephemeral key for this SDK.
@MainActor
public final class PaymentSheetPresenter: PaymentSheetPresenting {
    // The Stripe API version of this SDK, the shop API's sheetApiVersion.
    public nonisolated static var apiVersion: String { STPAPIClient.apiVersion }

    public let merchantName: String
    public var look: SheetLook?
    // The app's address a bank's page sends the customer back to, once the app declares a URL type for it; without one, the
    // customer closes the bank's page themselves.
    public var returnURL: String?

    public init(merchantName: String, look: SheetLook? = nil, returnURL: String? = nil) {
        self.merchantName = merchantName
        self.look = look
        self.returnURL = returnURL
    }

    // The sheet is a new customer's each time (the shop makes a Stripe customer per payment), so it offers no saved cards and no
    // box to save one: it runs as a guest's, without the customer and the ephemeral key.
    public func configuration(for payment: SheetPayment, payer: SheetPayer = SheetPayer()) -> PaymentSheet.Configuration {
        var configuration = PaymentSheet.Configuration()
        configuration.apiClient = STPAPIClient(publishableKey: payment.publishableKey)
        configuration.merchantDisplayName = merchantName
        configuration.defaultBillingDetails = PaymentSheet.BillingDetails(email: payer.email, name: payer.name)
        configuration.allowsDelayedPaymentMethods = false
        configuration.link.display = .never
        configuration.returnURL = returnURL
        if let look {
            configuration.appearance = look.appearance
            configuration.style = look.dark ? .alwaysDark : .alwaysLight
        }
        return configuration
    }

    public func present(_ payment: PaymentSheetPayment) async -> SheetOutcome {
        guard let front = Self.frontController() else { return .failed(nil) }
        switch payment {
        case .stripe(let stripe, let payer):
            let sheet = PaymentSheet(paymentIntentClientSecret: stripe.clientSecret, configuration: configuration(for: stripe, payer: payer))
            return Self.outcome(await sheet.present(from: front))
        case .simulated(let simulated):
            return await withCheckedContinuation { continuation in
                let state = SimulatedSheetState(settle: simulated.settle)
                let host = UIHostingController(rootView: SimulatedPaymentSheet(merchantName: merchantName, amount: simulated.amount,
                                                                               texts: simulated.texts, look: look, state: state))
                host.isModalInPresentation = true
                host.sheetPresentationController?.detents = [.medium(), .large()]
                if let look { host.overrideUserInterfaceStyle = look.dark ? .dark : .light }
                state.finished = { [weak host] outcome in
                    guard let host, host.presentingViewController != nil else { return continuation.resume(returning: outcome) }
                    host.dismiss(animated: true) { continuation.resume(returning: outcome) }
                }
                front.present(host, animated: true)
            }
        }
    }

    public static func outcome(_ result: PaymentSheetResult) -> SheetOutcome {
        switch result {
        case .completed: .completed
        case .canceled: .cancelled
        case .failed(let error): .failed(error.localizedDescription)
        }
    }

    // The screen in front: the key window's root controller, then whatever it presents.
    static func frontController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let windows = scenes.sorted { first, _ in first.activationState == .foregroundActive }.flatMap(\.windows)
        var front = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController
        while let next = front?.presentedViewController, !next.isBeingDismissed { front = next }
        return front
    }
}
