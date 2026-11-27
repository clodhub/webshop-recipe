import Foundation
import Observation

// Staff mode's secrets on this device, each under its own name in the Keychain through customer-wallet's storage, which keeps
// them on this device only: the session until it ends, and each role's device mark, which signing out keeps.
final class StaffVault {
    static let session = "session"

    static func mark(_ role: StaffAccessHTTP.StaffRole) -> String { "device-\(role.rawValue)" }

    private let place: (String) -> WalletStorage
    private var places: [String: WalletStorage] = [:]

    init(place: @escaping (String) -> WalletStorage) {
        self.place = place
    }

    static func keychain() -> StaffVault {
        StaffVault { KeychainWalletStorage(service: "com.clodhub.webshop.staff", account: $0) }
    }

    static func memory() -> StaffVault {
        StaffVault { _ in MemoryWalletStorage() }
    }

    func read(_ name: String) -> Data? { try? storage(name).load() }
    func write(_ name: String, _ data: Data) { try? storage(name).save(data) }
    func remove(_ name: String) { try? storage(name).clear() }

    // A device that never signed in: no session and no marks.
    func forgetAll() {
        for name in [Self.session, Self.mark(.staff), Self.mark(.admin)] { remove(name) }
    }

    private func storage(_ name: String) -> WalletStorage {
        if let known = places[name] { return known }
        let made = place(name)
        places[name] = made
        return made
    }
}

// Signing staff in with the shop's PIN for their role (POST /staff/sessions). The session's bearer token is kept until it
// ends; the device mark of each answer is sent with the role's next sign-in, so the shop counts this device's wrong PINs on
// their own. Signing out forgets the session and keeps the marks.
@MainActor @Observable
final class StaffModel {
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored private let vault: StaffVault
    @ObservationIgnored var now: () -> Date
    private(set) var session: StaffAccessHTTP.StaffSession?
    var role: StaffAccessHTTP.StaffRole = .staff
    var pin = ""
    var busy = false
    var failure: String?
    // After too many wrong PINs, until when the shop holds this device's sign-ins back (its Retry-After).
    private(set) var waitUntil: Date?
    let desk: DeskModel
    let hours: HoursModel

    init(client: ShopClient, vault: StaffVault, now: @escaping () -> Date = Date.init) {
        self.client = client
        self.vault = vault
        self.now = now
        desk = DeskModel(client: client)
        hours = HoursModel(client: client)
        session = vault.read(StaffVault.session).flatMap { try? JSONDecoder().decode(StaffAccessHTTP.StaffSession.self, from: $0) }
        desk.staff = self
        hours.staff = self
        if session != nil, token == nil { forget() }
    }

    // The session's bearer token, while the session lasts.
    var token: String? {
        guard let session, let ends = Dates.instant(session.expiresAt), ends > now() else { return nil }
        return session.token
    }

    var signedIn: Bool { token != nil }
    var isAdmin: Bool { signedIn && session?.role == .admin }
    var canSignIn: Bool { !busy && !pin.isEmpty && waitUntil == nil }

    func signIn() async {
        guard canSignIn else { return }
        busy = true
        failure = nil
        defer {
            busy = false
            pin = ""
        }
        let mark = vault.read(StaffVault.mark(role)).map { String(decoding: $0, as: UTF8.self) }
        do {
            let fetched = try await client.send(StaffAccessHTTP.Operation.staffSessionCreate,
                                                body: StaffAccessHTTP.SessionRequest(role: role, pin: pin, language: client.language, device: mark),
                                                as: StaffAccessHTTP.StaffSession.self)
            vault.write(StaffVault.mark(fetched.value.role), Data(fetched.value.device.utf8))
            vault.write(StaffVault.session, fetched.data)
            session = fetched.value
        } catch {
            let refusal = ShopError.from(error)
            failure = refusal.message
            if refusal.code == StaffAccessHTTP.ErrorCode.tooManyAttempts.rawValue, let wait = refusal.retryAfter { hold(for: wait) }
        }
    }

    func signOut() {
        forget()
        failure = nil
    }

    // A staff route's refusal, as its message: UNAUTHORIZED means the shop ended the session, which the app then forgets, and
    // the sign-in shows why.
    func refused(_ error: Error) -> String {
        let refusal = ShopError.from(error)
        if refusal.status == 401 {
            forget()
            failure = refusal.message
        }
        return refusal.message
    }

    private func forget() {
        vault.remove(StaffVault.session)
        session = nil
        desk.clear()
        hours.clear()
    }

    private func hold(for seconds: TimeInterval) {
        let until = now().addingTimeInterval(seconds)
        waitUntil = until
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard let self, self.waitUntil == until else { return }
            self.waitUntil = nil
            self.failure = nil
        }
    }
}

// The desk: a gift card or a member looked up by its typed code, and a card used there, a session of a service card or pack,
// or a typed amount from an amount card, sent in the currency's minor units. What the card has left is the shop's answer. A
// session that has ended is still sent: the shop's refusal says to sign in again.
@MainActor @Observable
final class DeskModel {
    enum Lookup: Hashable {
        case giftCard, member
    }

    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored weak var staff: StaffModel?
    var lookup: Lookup = .giftCard
    var code = ""
    var amount = ""
    private(set) var card: GiftCardsHTTP.StaffGiftCard?
    private(set) var member: MemberPricingHTTP.StaffMember?
    // What the last use of the card did.
    private(set) var outcome: String?
    var failure: String?
    var busy = false

    init(client: ShopClient) {
        self.client = client
    }

    var canLookUp: Bool { !busy && !code.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    // The typed amount in the card's currency's minor units, or nil while it is not an amount above zero.
    var typedAmount: Int? {
        card?.balance.flatMap { TypedMoney.minorUnits(amount, currency: $0.currency) }
    }

    func lookUp() async {
        let code = self.code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !code.isEmpty, let token = staff?.session?.token else { return }
        busy = true
        clear(keepingCode: true)
        defer { busy = false }
        do {
            switch lookup {
            case .giftCard:
                card = try await client.get(GiftCardsHTTP.Operation.staffGiftCardGet, path: ["code": code], bearer: token, as: GiftCardsHTTP.StaffGiftCard.self).value
            case .member:
                member = try await client.get(MemberPricingHTTP.Operation.staffMemberGet, path: ["code": code], bearer: token,
                                              as: MemberPricingHTTP.StaffMember.self).value
            }
        } catch {
            failure = staff?.refused(error) ?? ShopError.from(error).message
        }
    }

    func useSession() async {
        await redeem(nil)
    }

    func takeAmount() async {
        guard let units = typedAmount else { return }
        await redeem(units)
    }

    private func redeem(_ units: Int?) async {
        guard let card, let token = staff?.session?.token else { return }
        busy = true
        failure = nil
        outcome = nil
        defer { busy = false }
        do {
            let used = try await client.send(GiftCardsHTTP.Operation.staffGiftCardRedeem, path: ["code": card.code],
                                             body: GiftCardsHTTP.RedemptionRequest(amount: units, language: client.language), bearer: token,
                                             as: GiftCardsHTTP.Redemption.self).value
            var after = card
            after.sessionsUsed = used.sessionsUsed
            after.sessionsTotal = used.sessionsTotal
            after.sessionsLeft = used.sessionsLeft
            if let balance = used.balance { after.balance = balance }
            if used.fullyRedeemed { after.status = .redeemed }
            self.card = after
            amount = ""
            let what: String
            if let taken = used.taken, let balance = used.balance {
                what = AppText.staffAmountTaken(taken: taken.text, balance: balance.text)
            } else {
                what = AppText.staffSessionUsed(left: String(used.sessionsLeft), total: String(used.sessionsTotal))
            }
            outcome = used.fullyRedeemed ? "\(what) \(AppText.staffUsedUp)" : what
        } catch {
            failure = staff?.refused(error) ?? ShopError.from(error).message
        }
    }

    func clear(keepingCode: Bool = false) {
        if !keepingCode { code = "" }
        amount = ""
        card = nil
        member = nil
        outcome = nil
        failure = nil
    }
}

// For the owner: which of the shop's sets of opening hours is in force (PUT /staff/schedule). The shop is read again after a
// switch, so every screen shows the hours now in force.
@MainActor @Observable
final class HoursModel {
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored weak var staff: StaffModel?
    @ObservationIgnored var reload: () async -> Void = {}
    // The hours the owner is asked to confirm.
    var asking: ShopHTTP.ScheduleOption?
    private(set) var switched: String?
    var failure: String?
    var busy = false

    init(client: ShopClient) {
        self.client = client
    }

    func choose(_ option: ShopHTTP.ScheduleOption) async {
        guard let token = staff?.session?.token else { return }
        busy = true
        failure = nil
        switched = nil
        defer { busy = false }
        do {
            _ = try await client.send(OpeningHoursHTTP.Operation.scheduleSet, body: OpeningHoursHTTP.ScheduleRequest(schedule: option.id, language: client.language),
                                      bearer: token, as: OpeningHoursHTTP.ScheduleSet.self)
            switched = AppText.staffSwitched(name: option.name ?? option.id)
            await reload()
        } catch {
            failure = staff?.refused(error) ?? ShopError.from(error).message
        }
    }

    func clear() {
        asking = nil
        switched = nil
        failure = nil
    }
}

// Money as staff type it at the desk, for the shop in the currency's minor units: digits and one decimal separator, with no
// more decimals than the currency has. The app adds no amounts up and writes none out; the shop's answer does.
enum TypedMoney {
    static func fractionDigits(_ currency: String) -> Int {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = currency
        return formatter.maximumFractionDigits
    }

    // The currency's sign, shown beside the field.
    static func symbol(_ currency: String) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.locale = Texts.locale
        formatter.currencyCode = currency
        return formatter.currencySymbol
    }

    // What the empty field shows: a zero with the currency's decimals.
    static func placeholder(_ currency: String) -> String {
        let digits = fractionDigits(currency)
        return digits > 0 ? "0\(separator)\(String(repeating: "0", count: digits))" : "0"
    }

    // The device keyboard's decimal separator; a point and a comma are taken as well.
    static var separator: Character { Locale.current.decimalSeparator?.first ?? "." }

    // What the field keeps of what was typed: digits, then one separator and as many decimals as the currency has.
    static func filtered(_ typed: String, currency: String) -> String {
        let digits = fractionDigits(currency)
        var whole = ""
        var fraction: String?
        for character in typed {
            if character.isASCII, character.isNumber {
                if let part = fraction {
                    if part.count < digits { fraction = part + String(character) }
                } else if whole.count < 9 {
                    whole.append(character)
                }
            } else if [".", ",", separator].contains(character), fraction == nil {
                fraction = ""
            }
        }
        guard let fraction, digits > 0 else { return whole }
        return "\(whole)\(separator)\(fraction)"
    }

    // The typed amount in minor units: "10,5" in euros is 1050 cents. Nil when it is not an amount above zero.
    static func minorUnits(_ typed: String, currency: String) -> Int? {
        let digits = fractionDigits(currency)
        let parts = typed.trimmingCharacters(in: .whitespaces).split(omittingEmptySubsequences: false) { [".", ",", separator].contains($0) }
        guard (1...2).contains(parts.count), parts.allSatisfy({ $0.allSatisfy { $0.isASCII && $0.isNumber } }),
              parts.count == 1 || parts[1].count <= digits, parts[0].count <= 9, parts.contains(where: { !$0.isEmpty }) else { return nil }
        let whole = Int(parts[0]) ?? 0
        let fraction = parts.count == 2 && digits > 0 ? Int(parts[1].padding(toLength: digits, withPad: "0", startingAt: 0)) ?? 0 : 0
        let units = whole * Int(pow(10, Double(digits))) + fraction
        return units > 0 ? units : nil
    }
}
