package com.clodhub.webshop.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember

// Stands in for app/src/payments when the shop has no payments slot: the app then offers no payment sheet, and a payment
// page, which such a shop never asks for, opens in the browser.
object Payments {
    const val AVAILABLE = false
    const val API_VERSION = ""
}

@Composable
fun rememberSheetPresenter(onOutcome: (PayOutcome) -> Unit): SheetPresenter = remember { SheetPresenter { onOutcome(PayOutcome.Failed("")) } }

@Composable
fun SimulatedSheet(amount: String, pay: suspend () -> PayOutcome, onOutcome: (PayOutcome) -> Unit) {
    LaunchedEffect(Unit) { onOutcome(PayOutcome.Cancelled) }
}

fun openPaymentPage(context: Context, address: String): Boolean = openOutside(context, address)
