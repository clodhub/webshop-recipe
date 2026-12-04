package com.clodhub.webshop.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.clodhub.payments.PaymentSheetPresenter
import com.clodhub.payments.SheetLook
import com.clodhub.payments.SheetOutcome
import com.clodhub.payments.SheetPayer
import com.clodhub.payments.SheetPayment
import com.clodhub.payments.SimulatedPaymentSheet
import com.clodhub.payments.SimulatedSheetTexts
import com.clodhub.payments.openCheckoutPage
import com.clodhub.payments.rememberPaymentSheetPresenter
import com.clodhub.theme.ThemeTokens
import com.clodhub.theme.colourOver

// The payments slot's sheet (stripe-payments), its simulated sheet and its payment page in a Custom Tab, in the shop's look.
object Payments {
    const val AVAILABLE = true

    // The Stripe API version the sheet's ephemeral key is made for: POST /bookings' and gift card purchases' sheetApiVersion.
    const val API_VERSION = PaymentSheetPresenter.API_VERSION
}

@Composable
fun rememberSheetPresenter(onOutcome: (PayOutcome) -> Unit): SheetPresenter {
    val presenter = rememberPaymentSheetPresenter { onOutcome(it.payOutcome()) }
    return remember(presenter) {
        SheetPresenter { request ->
            presenter.present(SheetPayment(request.publishableKey, request.clientSecret, request.customer, request.ephemeralKey), request.merchantName,
                SheetPayer(request.payerName, request.payerEmail), shopSheetLook)
        }
    }
}

@Composable
fun SimulatedSheet(amount: String, pay: suspend () -> PayOutcome, onOutcome: (PayOutcome) -> Unit) {
    SimulatedPaymentSheet(
        SimulatedSheetTexts(AppText.paymentSimulatedTitle, AppText.paymentSimulatedText, AppText.bookingPay(amount), AppText.commonClose), shopSheetLook,
        pay = { pay().sheetOutcome() }, onOutcome = { onOutcome(it.payOutcome()) },
    )
}

// The payment page in a Custom Tab over the app, in the shop's colours. False when no browser can show it.
fun openPaymentPage(context: Context, address: String): Boolean = openCheckoutPage(context, address, drawn(ThemeTokens.current.colour.surface.default))

// The look's colours as the sheet takes them, drawn on the look's base so that a translucent colour arrives opaque.
private fun drawn(colour: Long): Long = colourOver(colour, ThemeTokens.current.colour.surface.base)

// A field's boundary in text.muted, as the shop's own.
private val shopSheetLook: SheetLook
    get() = ThemeTokens.current.colour.let { c ->
        SheetLook(primary = drawn(c.action.primary), onPrimary = drawn(c.action.onPrimary), surface = drawn(c.surface.default), onSurface = drawn(c.text.primary),
            component = drawn(c.surface.raised), onComponent = drawn(c.text.primary), border = drawn(c.text.muted), subtitle = drawn(c.text.secondary),
            placeholder = drawn(c.text.muted), error = drawn(c.status.error), cornerRadius = ThemeTokens.current.radius.control)
    }

private fun SheetOutcome.payOutcome(): PayOutcome = when (this) {
    SheetOutcome.Completed -> PayOutcome.Completed
    SheetOutcome.Cancelled -> PayOutcome.Cancelled
    is SheetOutcome.Failed -> PayOutcome.Failed(message)
}

private fun PayOutcome.sheetOutcome(): SheetOutcome = when (this) {
    PayOutcome.Completed -> SheetOutcome.Completed
    PayOutcome.Cancelled -> SheetOutcome.Cancelled
    is PayOutcome.Failed -> SheetOutcome.Failed(message)
}
