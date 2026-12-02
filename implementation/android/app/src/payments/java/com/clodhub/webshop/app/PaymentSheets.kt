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
fun openPaymentPage(context: Context, address: String): Boolean = openCheckoutPage(context, address, ShopTheme.Colour.surface.argb())

private val shopSheetLook: SheetLook
    get() = ShopTheme.Colour.let { c ->
        SheetLook(primary = c.accent.argb(), onPrimary = c.onAccent.argb(), surface = c.surface.argb(), onSurface = c.text.argb(), component = c.raised.argb(),
            onComponent = c.text.argb(), border = c.border.argb(), subtitle = c.textSoft.argb(), placeholder = c.muted.argb(), error = c.error.argb(),
            cornerRadius = ShopTheme.Radius.md.value)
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
