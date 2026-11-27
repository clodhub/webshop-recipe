import CoreText
import SwiftUI
import UIKit

// The theme's fonts, registered from the bundled files for this process at launch, so Info.plist needs no UIAppFonts.
enum ShopFonts {
    private(set) static var names: [ShopTheme.Family: String] = [:]

    static func register() {
        for (family, file) in [(ShopTheme.Family.heading, ShopTheme.headingFont), (.body, ShopTheme.bodyFont)] {
            guard let file, let url = Bundle.main.url(forResource: file, withExtension: nil, subdirectory: "Art/Fonts") else { continue }
            // Registering a file twice (one font for both families) fails harmlessly.
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            if let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor], let first = descriptors.first,
               let name = CTFontDescriptorCopyAttribute(first, kCTFontNameAttribute) as? String {
                names[family] = name
            }
        }
    }
}

extension Font {
    // A step of the theme's type scale in its family, sized by the step's text style so it follows Dynamic Type.
    static func shop(_ step: ShopTheme.Step) -> Font {
        if let name = ShopFonts.names[step.family] {
            return .custom(name, size: baseSize(step.style), relativeTo: step.style).weight(step.weight)
        }
        return .system(step.style, design: step.family == .heading ? ShopTheme.headingDesign : ShopTheme.bodyDesign).weight(step.weight)
    }

    // A card's or member's code, read out or typed at the desk: monospaced, each character apart.
    static var codeText: Font { .system(.title3, design: .monospaced).weight(.semibold) }

    // The size of each text style at the default Dynamic Type setting.
    private static func baseSize(_ style: Font.TextStyle) -> CGFloat {
        switch style {
        case .largeTitle: 34
        case .title: 28
        case .title2: 22
        case .title3: 20
        case .headline, .body: 17
        case .callout: 16
        case .subheadline: 15
        case .footnote: 13
        case .caption: 12
        case .caption2: 11
        default: 17
        }
    }
}

extension View {
    // A screen in the theme's colours, with its navigation bar.
    func shopScreen() -> some View {
        scrollContentBackground(.hidden)
            .background(ShopTheme.Colour.background.ignoresSafeArea())
            .toolbarBackground(ShopTheme.Colour.surface, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbarColorScheme(ShopTheme.scheme, for: .navigationBar)
    }

    func heading(_ step: ShopTheme.Step = ShopTheme.Scale.h3) -> some View {
        font(.shop(step)).foregroundStyle(ShopTheme.Colour.textSoft).accessibilityAddTraits(.isHeader)
    }

    func bodyText(_ colour: Color = ShopTheme.Colour.text) -> some View {
        font(.shop(ShopTheme.Scale.body)).foregroundStyle(colour)
    }

    func mutedText() -> some View {
        font(.shop(ShopTheme.Scale.bodySmall)).foregroundStyle(ShopTheme.Colour.muted)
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
            .background(RoundedRectangle(cornerRadius: ShopTheme.Radius.lg).fill(ShopTheme.Colour.surface))
            .overlay(RoundedRectangle(cornerRadius: ShopTheme.Radius.lg).strokeBorder(ShopTheme.Colour.border))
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
                .font(.shop(ShopTheme.Scale.h4))
                .multilineTextAlignment(.center)
                .foregroundStyle(ShopTheme.Colour.onAccent)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity, minHeight: 50)
                .background(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).fill(ShopTheme.Colour.accent))
                .opacity(enabled ? (configuration.isPressed ? 0.8 : 1) : 0.45)
        }
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.shop(ShopTheme.Scale.body))
            .multilineTextAlignment(.center)
            .foregroundStyle(ShopTheme.Colour.accent)
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 44)
            .overlay(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).strokeBorder(ShopTheme.Colour.borderAccent))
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
            Text(label).font(.shop(strong ? ShopTheme.Scale.h4 : ShopTheme.Scale.body)).foregroundStyle(ShopTheme.Colour.text)
            Spacer(minLength: 12)
            Text(amount).font(.shop(strong ? ShopTheme.Scale.h4 : ShopTheme.Scale.body)).foregroundStyle(ShopTheme.Colour.accent)
        }
        .accessibilityElement(children: .combine)
    }
}

// A state as a label: its name in the shop's language, in a capsule of the state's colour.
struct StatusLabel: View {
    let text: String
    var tone: Color = ShopTheme.Colour.muted

    var body: some View {
        Text(text)
            .font(.shop(ShopTheme.Scale.bodySmall))
            .foregroundStyle(ShopTheme.Colour.text)
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(Capsule().fill(tone.opacity(0.2)))
            .overlay(Capsule().strokeBorder(tone.opacity(0.7)))
    }
}

struct Notice: View {
    let text: String
    var tone: Color = ShopTheme.Colour.error

    var body: some View {
        Text(text)
            .font(.shop(ShopTheme.Scale.bodySmall))
            .foregroundStyle(ShopTheme.Colour.text)
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).fill(tone.opacity(0.18)))
            .overlay(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).strokeBorder(tone.opacity(0.6)))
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
                .font(.shop(ShopTheme.Scale.body))
                .foregroundStyle(ShopTheme.Colour.text)
                .padding(12)
                .background(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).fill(ShopTheme.Colour.raised))
                .overlay(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).strokeBorder(ShopTheme.Colour.border))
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
            .tint(ShopTheme.Colour.accent)
            .foregroundStyle(ShopTheme.Colour.muted)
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
