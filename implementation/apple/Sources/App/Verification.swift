import Foundation
import Observation
import SwiftUI

// A code sent to an email address, then confirmed (email-verification's routes), for a token that names the address for 30
// minutes: a booking with nothing to pay, a gift card's buyer and the wallet's import need it.
@MainActor @Observable
final class EmailVerificationModel {
    @ObservationIgnored private let client: ShopClient
    @ObservationIgnored var now: () -> Date = Date.init
    var email = ""
    var code = ""
    var sentTo: String?
    var token: String?
    var expiresAt: Date?
    var busy = false
    var failure: String?

    init(client: ShopClient) {
        self.client = client
    }

    // Whether the address has a token that has not ended yet.
    func confirmed(_ address: String) -> Bool {
        guard token != nil, let sentTo else { return false }
        return sentTo == address.trimmingCharacters(in: .whitespaces).lowercased() && (expiresAt ?? .distantFuture) > now()
    }

    func send() async {
        busy = true
        defer { busy = false }
        do {
            let answer = try await client.send(EmailVerificationHTTP.Operation.verificationSend,
                                               body: EmailVerificationHTTP.VerificationRequest(email: email.trimmingCharacters(in: .whitespaces), language: client.language),
                                               as: EmailVerificationHTTP.VerificationSent.self).value
            sentTo = answer.email
            token = nil
            code = ""
            failure = nil
        } catch {
            failure = ShopError.from(error).message
        }
    }

    func confirm() async -> Bool {
        guard let sentTo else { return false }
        busy = true
        defer { busy = false }
        do {
            let answer = try await client.send(EmailVerificationHTTP.Operation.verificationConfirm,
                                               body: EmailVerificationHTTP.ConfirmRequest(email: sentTo, code: code.trimmingCharacters(in: .whitespaces), language: client.language),
                                               as: EmailVerificationHTTP.Verified.self).value
            token = answer.verificationToken
            expiresAt = Dates.instant(answer.expiresAt)
            failure = nil
            return true
        } catch {
            failure = ShopError.from(error).message
            return false
        }
    }
}

// Asks for the code: the address, "Send the code", then the code and "Confirm". confirmed runs once the address is confirmed.
struct VerificationView: View {
    @Bindable var model: EmailVerificationModel
    let confirmed: () async -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(AppText.verificationTitle).heading()
            Text(AppText.verificationExplain).bodyText(ShopTheme.Colour.textSoft)
            ShopField(label: AppText.bookingEmail, text: $model.email, kind: .email, identifier: "verification-email")
            if let sentTo = model.sentTo {
                Text(AppText.verificationSent(email: sentTo)).mutedText()
                ShopField(label: AppText.verificationCode, text: $model.code, kind: .code, identifier: "verification-code")
                Button(AppText.verificationConfirm) {
                    Task { if await model.confirm() { await confirmed() } }
                }
                .buttonStyle(PrimaryButtonStyle())
                .disabled(model.busy || model.code.trimmingCharacters(in: .whitespaces).isEmpty)
                .accessibilityIdentifier("verification-confirm")
                Button(AppText.verificationAgain) { Task { await model.send() } }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(model.busy)
            } else {
                Button(AppText.verificationSend) { Task { await model.send() } }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(model.busy || model.email.trimmingCharacters(in: .whitespaces).isEmpty)
                    .accessibilityIdentifier("verification-send")
            }
            if let failure = model.failure { Notice(text: failure) }
        }
    }
}
