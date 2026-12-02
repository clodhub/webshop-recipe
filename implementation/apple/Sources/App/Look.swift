import SwiftUI
import UIKit

// The installed look's colour roles (theme 2.0.0, ThemeTokens.current with the primary colour setting applied), by the names
// web-host gives them.
extension Color {
    static let surfaceBase = Color(ThemeTokens.current.colour.surface.base)
    static let surfaceDefault = Color(ThemeTokens.current.colour.surface.default)
    static let surfaceRaised = Color(ThemeTokens.current.colour.surface.raised)
    static let textPrimary = Color(ThemeTokens.current.colour.text.primary)
    static let textSecondary = Color(ThemeTokens.current.colour.text.secondary)
    static let textMuted = Color(ThemeTokens.current.colour.text.muted)
    static let actionPrimary = Color(ThemeTokens.current.colour.action.primary)
    static let actionOnPrimary = Color(ThemeTokens.current.colour.action.onPrimary)
    static let actionPrimaryHover = Color(ThemeTokens.current.colour.action.primaryHover)
    static let actionPrimaryPressed = Color(ThemeTokens.current.colour.action.primaryPressed)
    static let borderDefault = Color(ThemeTokens.current.colour.border.default)
    static let statusError = Color(ThemeTokens.current.colour.status.error)
    static let statusSuccess = Color(ThemeTokens.current.colour.status.success)
    static let statusWarning = Color(ThemeTokens.current.colour.status.warning)
    static let statusInfo = Color(ThemeTokens.current.colour.status.info)
}

extension Font {
    // A card's or member's code, read out or typed at the desk: monospaced, each character apart.
    static var codeText: Font { .system(.title3, design: .monospaced).weight(.semibold) }
}

extension View {
    // A screen in the theme's colours, with its navigation bar.
    func shopScreen() -> some View {
        scrollContentBackground(.hidden)
            .background(Color.surfaceBase.ignoresSafeArea())
            .toolbarBackground(Color.surfaceDefault, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(ThemeTokens.current.shell.colourScheme, for: .navigationBar)
    }

    func heading(_ step: ThemeTypeStepName = .subheading) -> some View {
        themeFont(step).foregroundStyle(Color.textSecondary).accessibilityAddTraits(.isHeader)
    }

    func bodyText(_ colour: Color = Color.textPrimary) -> some View {
        themeFont(.body).foregroundStyle(colour)
    }

    func mutedText() -> some View {
        themeFont(.bodySmall).foregroundStyle(Color.textMuted)
    }
}

// A scrolling column no wider than reads well on an iPad or a Mac.
struct Column<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) { content }
                .padding(16)
                .frame(maxWidth: 680, alignment: .leading)
                .frame(maxWidth: .infinity)
        }
    }
}

struct Card<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) { content }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.panel).fill(Color.surfaceDefault))
            .overlay(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.panel).strokeBorder(Color.borderDefault))
    }
}

struct PrimaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        Filled(configuration: configuration)
    }

    private struct Filled: View {
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var enabled

        var body: some View {
            configuration.label
                .themeFont(.label)
                .multilineTextAlignment(.center)
                .foregroundStyle(Color.actionOnPrimary)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).fill(Color.actionPrimary))
                .opacity(enabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
        }
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .themeFont(.body)
            .multilineTextAlignment(.center)
            .foregroundStyle(Color.actionPrimary)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).strokeBorder(Color.actionPrimary))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

// A label and its amount, the amount as the shop wrote it.
struct AmountRow: View {
    let label: String
    let amount: String
    var strong = false

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label).themeFont(strong ? .label : .body).foregroundStyle(Color.textPrimary)
            Spacer(minLength: 12)
            Text(amount).themeFont(strong ? .label : .body).foregroundStyle(Color.actionPrimary)
        }
        .accessibilityElement(children: .combine)
    }
}

// A state as a label: its name in the shop's language, in a capsule of the state's colour.
struct StatusLabel: View {
    let text: String
    var tone: Color = Color.textMuted

    var body: some View {
        Text(text)
            .themeFont(.bodySmall)
            .foregroundStyle(Color.textPrimary)
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(Capsule().fill(tone.opacity(0.2)))
            .overlay(Capsule().strokeBorder(tone.opacity(0.7)))
    }
}

struct Notice: View {
    let text: String
    var tone: Color = Color.statusError

    var body: some View {
        Text(text)
            .themeFont(.bodySmall)
            .foregroundStyle(Color.textPrimary)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).fill(tone.opacity(0.18)))
            .overlay(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).strokeBorder(tone.opacity(0.6)))
            .accessibilityIdentifier("notice")
    }
}

enum FieldKind {
    case name, phone, email, code, reference, secret, plain
}

// A labelled text field in the theme's colours.
struct ShopField: View {
    let label: String
    @Binding var text: String
    var kind: FieldKind = .plain
    var identifier: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).mutedText()
            field
                .themeFont(.body)
                .foregroundStyle(Color.textPrimary)
                .padding(12)
                .background(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).fill(Color.surfaceRaised))
                .overlay(RoundedRectangle(cornerRadius: ThemeTokens.current.radius.control).strokeBorder(Color.borderDefault))
                .accessibilityLabel(label)
                .accessibilityIdentifier(identifier)
        }
    }

    @ViewBuilder private var field: some View {
        switch kind {
        case .name:
            TextField("", text: $text).textContentType(.name).textInputAutocapitalization(.words)
        case .phone:
            TextField("", text: $text).textContentType(.telephoneNumber).keyboardType(.phonePad)
        case .email:
            TextField("", text: $text).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
        case .code:
            TextField("", text: $text).textContentType(.oneTimeCode).keyboardType(.asciiCapable).textInputAutocapitalization(.characters).autocorrectionDisabled()
        case .reference:
            TextField("", text: $text).keyboardType(.asciiCapable).textInputAutocapitalization(.characters).autocorrectionDisabled()
        case .secret:
            SecureField("", text: $text).keyboardType(.asciiCapable).textInputAutocapitalization(.never).autocorrectionDisabled()
        case .plain:
            TextField("", text: $text, axis: .vertical).lineLimit(1...4)
        }
    }
}

// Puts the keyboard away once what was typed is sent, so the shop's answer is in view.
@MainActor
func hideKeyboard() {
    UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
}

// What a screen shows while its answer is on the way, or when it failed.
struct LoadingView: View {
    var body: some View {
        ProgressView(AppText.commonLoading)
            .tint(Color.actionPrimary)
            .foregroundStyle(Color.textMuted)
            .frame(maxWidth: .infinity, minHeight: 160)
    }
}

struct FailureView: View {
    let message: String
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Notice(text: message)
            Button(AppText.commonRetry, action: retry).buttonStyle(SecondaryButtonStyle())
        }
    }
}
