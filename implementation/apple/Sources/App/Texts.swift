import Foundation

// The app's texts in the shop's language: that language's entry of the string catalogue, its placeholders filled by
// position (AppText, generated with the catalogue, passes them in the order the English text has them).
enum Texts {
    // The language the shop answers in, once GET /shop has answered; the shop's texts and the app's then agree.
    static var language = "en" {
        didSet { bundles = [:] }
    }

    private static var bundles: [String: Bundle] = [:]

    static func text(_ key: String, _ values: [String] = []) -> String {
        let template = bundle(for: language).localizedString(forKey: key, value: nil, table: "Localizable")
        return String(format: template, arguments: values.map { $0 as CVarArg })
    }

    static func bundle(for language: String) -> Bundle {
        if let known = bundles[language] { return known }
        let found = Bundle.main.path(forResource: language, ofType: "lproj").flatMap(Bundle.init(path:)) ?? Bundle.main
        bundles[language] = found
        return found
    }

    // The shop's language with the device's region, for dates and weekday names.
    static var locale: Locale {
        guard let region = Locale.current.region?.identifier else { return Locale(identifier: language) }
        return Locale(identifier: "\(language)_\(region)")
    }

    // The language to ask the shop for before it has said which it speaks: the device's first.
    static var deviceLanguage: String {
        Locale.preferredLanguages.first.map { String($0.split(separator: "-")[0]) } ?? "en"
    }
}

// Dates and times as the shop's API gives them: days YYYY-MM-DD and times HH:MM on the shop's clock, instants in UTC.
enum Dates {
    private static let withFractions: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let plain: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    static func instant(_ text: String?) -> Date? {
        guard let text else { return nil }
        return withFractions.date(from: text) ?? plain.date(from: text)
    }

    // A day in full, as booking-calendar reads it to VoiceOver: "Monday 1 March 2027".
    static func day(_ date: String) -> String {
        guard date.count == 10 else { return date }
        return spokenDate(date, locale: Texts.locale)
    }

    // Whether the device shows times on a 24-hour clock: its own setting, whatever the shop's language. Every time the app
    // shows follows it.
    static var hour24: Bool {
        !(DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? "").contains("a")
    }

    // A time HH:MM on the shop's clock, as the device shows times: 14:30, or 2:30 PM.
    static func time(_ text: String, hour24: Bool = Dates.hour24) -> String {
        let parts = text.split(separator: ":").compactMap { Int($0) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        guard parts.count == 2, let instant = calendar.date(from: DateComponents(year: 2001, month: 1, day: 1, hour: parts[0], minute: parts[1])) else {
            return text
        }
        return formatter(date: false, time: true, timeZone: .gmt, hour24: hour24).string(from: instant)
    }

    // An instant on the shop's clock: its date and time, or its date only.
    static func moment(_ instant: Date, timeZone: String, time: Bool = true, hour24: Bool = Dates.hour24) -> String {
        formatter(date: true, time: time, timeZone: TimeZone(identifier: timeZone) ?? .current, hour24: hour24).string(from: instant)
    }

    // An instant's time on this device's clock.
    static func clock(_ instant: Date, hour24: Bool = Dates.hour24) -> String {
        formatter(date: false, time: true, timeZone: .current, hour24: hour24).string(from: instant)
    }

    // The shop's language writes the date and the time; the device's setting chooses the clock.
    private static func formatter(date: Bool, time: Bool, timeZone: TimeZone, hour24: Bool) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Texts.locale
        formatter.timeZone = timeZone
        formatter.setLocalizedDateFormatFromTemplate((date ? "yMMMMd" : "") + (time ? (hour24 ? "HHmm" : "hmma") : ""))
        return formatter
    }

    // Today on the shop's clock, YYYY-MM-DD.
    static func today(in timeZone: String, now: Date = Date()) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: timeZone) ?? .current
        let parts = calendar.dateComponents([.year, .month, .day], from: now)
        return String(format: "%04d-%02d-%02d", parts.year ?? 1970, parts.month ?? 1, parts.day ?? 1)
    }

    // The first weekday of the device's region, 0 Sunday to 6 Saturday, as booking-calendar numbers them.
    static var firstWeekday: Int {
        (Calendar.current.firstWeekday + 6) % 7
    }
}
