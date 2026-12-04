package com.clodhub.webshop.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import com.clodhub.webshop.api.emailverification.ConfirmRequest
import com.clodhub.webshop.api.emailverification.EmailVerificationHTTP
import com.clodhub.webshop.api.emailverification.VerificationRequest
import com.clodhub.webshop.api.emailverification.VerificationSent
import com.clodhub.webshop.api.emailverification.Verified
import java.time.Instant
import kotlinx.coroutines.launch

// A code sent to an email address, then confirmed (email-verification's routes), for a token that names the address for 30
// minutes: a booking with nothing to pay, a gift card's buyer and the wallet's import need it.
class EmailVerificationModel(private val client: ShopClient) {
    var now: () -> Instant = Instant::now
    var email by mutableStateOf("")
    var code by mutableStateOf("")
    var sentTo by mutableStateOf<String?>(null)
    var token by mutableStateOf<String?>(null)
    var expiresAt by mutableStateOf<Instant?>(null)
    var busy by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)

    // Whether the address has a token that has not ended yet.
    fun confirmed(address: String): Boolean {
        val sent = sentTo ?: return false
        return token != null && sent == address.trim().lowercase() && (expiresAt ?: Instant.MAX).isAfter(now())
    }

    suspend fun send() {
        busy = true
        try {
            val answer = client.send(EmailVerificationHTTP.Operation.VERIFICATION_SEND.route, VerificationRequest(email.trim(), client.language),
                VerificationRequest.serializer(), VerificationSent.serializer()).value
            sentTo = answer.email
            token = null
            code = ""
            failure = null
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        } finally {
            busy = false
        }
    }

    suspend fun confirm(): Boolean {
        val sent = sentTo ?: return false
        busy = true
        return try {
            val answer = client.send(EmailVerificationHTTP.Operation.VERIFICATION_CONFIRM.route, ConfirmRequest(sent, code.trim(), client.language),
                ConfirmRequest.serializer(), Verified.serializer()).value
            token = answer.verificationToken
            expiresAt = Dates.instant(answer.expiresAt)
            failure = null
            true
        } catch (error: Exception) {
            failure = ShopError.from(error).message
            false
        } finally {
            busy = false
        }
    }
}

// Asks for the code: the address, "Send the code", then the code and "Confirm". confirmed runs once the address is confirmed.
@Composable
fun VerificationView(model: EmailVerificationModel, confirmed: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Heading(AppText.verificationTitle)
        BodyText(AppText.verificationExplain, colour = Color.textSecondary)
        ShopField(AppText.bookingEmail, model.email, { model.email = it }, "verification-email", FieldKind.EMAIL)
        val sentTo = model.sentTo
        if (sentTo != null) {
            MutedText(AppText.verificationSent(sentTo))
            ShopField(AppText.verificationCode, model.code, { model.code = it }, "verification-code", FieldKind.CODE)
            PrimaryButton(AppText.verificationConfirm, Modifier.testTag("verification-confirm"), enabled = !model.busy && model.code.isNotBlank()) {
                scope.launch { if (model.confirm()) confirmed() }
            }
            SecondaryButton(AppText.verificationAgain, Modifier.testTag("verification-again"), enabled = !model.busy) { scope.launch { model.send() } }
        } else {
            PrimaryButton(AppText.verificationSend, Modifier.testTag("verification-send"), enabled = !model.busy && model.email.isNotBlank()) {
                scope.launch { model.send() }
            }
        }
        model.failure?.let { Notice(it) }
    }
}
