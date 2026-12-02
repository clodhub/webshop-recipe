package com.clodhub.payments

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import com.stripe.android.PaymentConfiguration
import com.stripe.android.paymentsheet.PaymentSheet
import com.stripe.android.paymentsheet.PaymentSheetResult

// What a payment sheet needs: the shop API's sheet payment (its client secret, customer and ephemeral key) with the
// publishable key GET /shop gives.
data class SheetPayment(val publishableKey: String, val clientSecret: String, val customer: String, val ephemeralKey: String)

// How a payment sheet ended. Completed means the customer paid; the shop confirms what was bought when the payment's
// event reaches its webhook.
sealed interface SheetOutcome {
    data object Completed : SheetOutcome

    data object Cancelled : SheetOutcome

    data class Failed(val message: String) : SheetOutcome
}

// The customer as the sheet fills them in.
data class SheetPayer(val name: String? = null, val email: String? = null)

// The sheet in the app's look, used whether the device is in light or dark mode: colours as 0xAARRGGBB, corners in dp and
// an optional font resource.
data class SheetLook(
    val primary: Long,
    val onPrimary: Long,
    val surface: Long,
    val onSurface: Long,
    val component: Long,
    val onComponent: Long,
    val border: Long,
    val subtitle: Long,
    val placeholder: Long,
    val error: Long,
    val cornerRadius: Float,
    val fontResId: Int? = null,
)

// Stripe's PaymentSheet for one payment intent at a time, cards only, with no Google Pay and no Link. Made by
// rememberPaymentSheetPresenter, which reports how each sheet ended.
class PaymentSheetPresenter internal constructor(private val sheet: PaymentSheet, private val context: State<Context>) {
    // The sheet is a new customer's each time (the shop makes a Stripe customer per payment), so it offers no saved cards
    // and no box to save one: it runs as a guest's.
    fun present(payment: SheetPayment, merchantName: String, payer: SheetPayer = SheetPayer(), look: SheetLook? = null) {
        PaymentConfiguration.init(context.value, payment.publishableKey)
        sheet.presentWithPaymentIntent(payment.clientSecret, sheetConfiguration(merchantName, payer, look))
    }

    companion object {
        // The Stripe API version of this SDK: the shop makes the sheet's ephemeral key for it (the shop API's sheetApiVersion).
        const val API_VERSION: String = "2020-03-02"
    }
}

@Composable
fun rememberPaymentSheetPresenter(onOutcome: (SheetOutcome) -> Unit): PaymentSheetPresenter {
    val report = rememberUpdatedState(onOutcome)
    val context = rememberUpdatedState(LocalContext.current.applicationContext)
    val sheet = remember { PaymentSheet.Builder { result -> report.value(sheetOutcome(result)) } }.build()
    return remember(sheet) { PaymentSheetPresenter(sheet, context) }
}

internal fun sheetOutcome(result: PaymentSheetResult): SheetOutcome = when (result) {
    is PaymentSheetResult.Completed -> SheetOutcome.Completed
    is PaymentSheetResult.Canceled -> SheetOutcome.Cancelled
    is PaymentSheetResult.Failed -> SheetOutcome.Failed(result.error.localizedMessage ?: result.error.javaClass.simpleName)
}

internal fun sheetConfiguration(merchantName: String, payer: SheetPayer, look: SheetLook?): PaymentSheet.Configuration {
    val builder = PaymentSheet.Configuration.Builder(merchantName)
        .defaultBillingDetails(PaymentSheet.BillingDetails(email = payer.email, name = payer.name))
        .allowsDelayedPaymentMethods(false)
        .link(PaymentSheet.LinkConfiguration(PaymentSheet.LinkConfiguration.Display.Never))
    if (look != null) builder.appearance(sheetAppearance(look))
    return builder.build()
}

internal fun sheetAppearance(look: SheetLook): PaymentSheet.Appearance {
    val colours = PaymentSheet.Colors(
        primary = look.primary.toInt(), surface = look.surface.toInt(), component = look.component.toInt(), componentBorder = look.border.toInt(),
        componentDivider = look.border.toInt(), onComponent = look.onComponent.toInt(), onSurface = look.onSurface.toInt(), subtitle = look.subtitle.toInt(),
        placeholderText = look.placeholder.toInt(), appBarIcon = look.onSurface.toInt(), error = look.error.toInt(),
    )
    val button = PaymentSheet.PrimaryButtonColors(background = look.primary.toInt(), onBackground = look.onPrimary.toInt(), border = look.primary.toInt())
    return PaymentSheet.Appearance(
        colorsLight = colours, colorsDark = colours,
        shapes = PaymentSheet.Shapes(cornerRadiusDp = look.cornerRadius, borderStrokeWidthDp = 1f),
        typography = PaymentSheet.Typography(sizeScaleFactor = 1f, fontResId = look.fontResId),
        primaryButton = PaymentSheet.PrimaryButton(colorsLight = button, colorsDark = button, shape = PaymentSheet.PrimaryButtonShape(cornerRadiusDp = look.cornerRadius)),
    )
}
