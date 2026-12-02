package com.clodhub.payments

import com.stripe.android.core.ApiVersion
import com.stripe.android.paymentsheet.PaymentSheetResult
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PaymentSheetPresenterTest {
    private val look = SheetLook(
        primary = 0xFFC8A84BL, onPrimary = 0xFF0B0B0BL, surface = 0xFF1C1C1CL, onSurface = 0xFFF5F1E8L, component = 0xFF2A2A2AL, onComponent = 0xFFF5F1E8L,
        border = 0xFF3A3A3AL, subtitle = 0xFFB9B2A4L, placeholder = 0xFF8C8577L, error = 0xFFE5735CL, cornerRadius = 12f,
    )

    @Test
    fun theApiVersionTheShopMakesTheKeyForIsTheSdks() {
        assertEquals(ApiVersion.API_VERSION_CODE, PaymentSheetPresenter.API_VERSION)
    }

    @Test
    fun eachSheetResultIsAnOutcome() {
        val completed = PaymentSheetResult.Completed::class.java.getDeclaredConstructor(java.lang.Boolean.TYPE).newInstance(true)
        val cancelled = PaymentSheetResult.Canceled::class.java.getDeclaredConstructor(java.lang.Boolean.TYPE).newInstance(true)
        val failed = PaymentSheetResult.Failed::class.java.getDeclaredConstructor(Throwable::class.java).newInstance(IOException("No connection"))
        assertEquals(SheetOutcome.Completed, sheetOutcome(completed))
        assertEquals(SheetOutcome.Cancelled, sheetOutcome(cancelled))
        assertEquals(SheetOutcome.Failed("No connection"), sheetOutcome(failed))
    }

    // Cards only, for a guest (no saved cards, no box to save one), with no Google Pay and no Link, the payer filled in.
    @Test
    fun theSheetTakesCardsFromAGuestWithThePayerFilledIn() {
        val configuration = sheetConfiguration("Example Shop", SheetPayer(name = "Sam Example", email = "sam@example.com"), look).toString()
        for (part in listOf("merchantDisplayName=Example Shop", "customer=null", "googlePay=null", "allowsDelayedPaymentMethods=false", "email=sam@example.com",
            "name=Sam Example", "display=Never")) {
            assertTrue("$part in $configuration", configuration.contains(part))
        }
    }

    @Test
    fun theLookColoursTheSheetInLightAndDarkModeAlike() {
        val appearance = sheetAppearance(look)
        assertEquals(appearance.getColors(isDark = false), appearance.getColors(isDark = true))
        val colours = appearance.getColors(isDark = true).toString()
        assertTrue(colours, colours.contains("primary=${0xFFC8A84BL.toInt()}"))
        assertTrue(colours, colours.contains("surface=${0xFF1C1C1CL.toInt()}"))
        assertTrue(colours, colours.contains("error=${0xFFE5735CL.toInt()}"))
        assertTrue(appearance.toString(), appearance.toString().contains("cornerRadiusDp=12.0"))
    }
}
