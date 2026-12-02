import Observation
import SwiftUI

// The simulated sheet's texts, in the app's language.
public struct SimulatedSheetTexts: Sendable {
    public var title: String
    public var text: String
    public var pay: String
    public var close: String

    public init(title: String, text: String, pay: String, close: String) {
        self.title = title
        self.text = text
        self.pay = pay
        self.close = close
    }
}

// What the simulated sheet does: one payment at a time, and its outcome reported once. A refusal stays on the sheet, as
// Stripe's sheet keeps a declined card's message.
@MainActor @Observable
public final class SimulatedSheetState {
    @ObservationIgnored private let settle: @MainActor () async -> String?
    @ObservationIgnored var finished: (SheetOutcome) -> Void = { _ in }
    public private(set) var paying = false
    public private(set) var refusal: String?
    public private(set) var outcome: SheetOutcome?

    public init(settle: @escaping @MainActor () async -> String?) {
        self.settle = settle
    }

    public func pay() async {
        guard !paying, outcome == nil else { return }
        paying = true
        refusal = await settle()
        paying = false
        if refusal == nil { finish(.completed) }
    }

    // Closed without paying, as the customer closes Stripe's sheet: the payment stays open to be paid later.
    public func close() {
        guard !paying else { return }
        finish(.cancelled)
    }

    private func finish(_ outcome: SheetOutcome) {
        guard self.outcome == nil else { return }
        self.outcome = outcome
        finished(outcome)
    }
}

// The payment sheet of a shop that is not live yet: the shop's name, the amount, a note that no money moves, and Pay or
// Close.
public struct SimulatedPaymentSheet: View {
    let merchantName: String
    let amount: String
    let texts: SimulatedSheetTexts
    let look: SheetLook?
    public let state: SimulatedSheetState

    public init(merchantName: String, amount: String, texts: SimulatedSheetTexts, look: SheetLook?, state: SimulatedSheetState) {
        self.merchantName = merchantName
        self.amount = amount
        self.texts = texts
        self.look = look
        self.state = state
    }

    public var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(texts.title).font(font(.headline)).foregroundStyle(look?.mutedText ?? .secondary)
                    .accessibilityAddTraits(.isHeader)
                Text(merchantName).font(font(.title3)).foregroundStyle(look?.text ?? .primary)
                Text(amount).font(font(.largeTitle).weight(.semibold)).foregroundStyle(look?.text ?? .primary)
                    .accessibilityIdentifier("simulated-sheet-amount")
                Text(texts.text).font(font(.subheadline)).foregroundStyle(look?.mutedText ?? .secondary)
                if let refusal = state.refusal {
                    Text(refusal).font(font(.subheadline)).foregroundStyle(look?.danger ?? .red).accessibilityIdentifier("simulated-sheet-refusal")
                }
                Button { Task { await state.pay() } } label: {
                    Text(texts.pay).font(font(.headline)).frame(maxWidth: .infinity, minHeight: 44)
                }
                .buttonStyle(.borderedProminent)
                .tint(look?.accent ?? .accentColor)
                .foregroundStyle(look?.onAccent ?? .white)
                .disabled(state.paying)
                .accessibilityIdentifier("simulated-sheet-pay")
                Button { state.close() } label: {
                    Text(texts.close).font(font(.body)).frame(maxWidth: .infinity, minHeight: 44)
                }
                .foregroundStyle(look?.accent ?? .accentColor)
                .disabled(state.paying)
                .accessibilityIdentifier("simulated-sheet-close")
                if state.paying { ProgressView().frame(maxWidth: .infinity) }
            }
            .padding(24)
            .frame(maxWidth: 560)
            .frame(maxWidth: .infinity)
        }
        .background((look?.background ?? Color(uiColor: .systemBackground)).ignoresSafeArea())
    }

    // The app's font at the text style's size, which Dynamic Type scales; the system font without one.
    private func font(_ style: Font.TextStyle) -> Font {
        guard let name = look?.fontName else { return .system(style) }
        return .custom(name, size: style.baseSize, relativeTo: style)
    }
}

private extension Font.TextStyle {
    // The style's size at the default text size.
    var baseSize: CGFloat {
        switch self {
        case .largeTitle: 34
        case .title: 28
        case .title2: 22
        case .title3: 20
        case .callout: 16
        case .subheadline: 15
        case .footnote: 13
        case .caption: 12
        case .caption2: 11
        default: 17
        }
    }
}
