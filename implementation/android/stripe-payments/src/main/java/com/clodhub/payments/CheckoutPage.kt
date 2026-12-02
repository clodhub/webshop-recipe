package com.clodhub.payments

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent

// Stripe Checkout, for other ways to pay than the sheet's cards, in a Custom Tab over the app; the customer comes back by
// closing it. toolbar is the tab's colour as 0xAARRGGBB. False when the device has no browser to show it.
fun openCheckoutPage(context: Context, address: String, toolbar: Long? = null): Boolean {
    val builder = CustomTabsIntent.Builder().setShowTitle(true).setShareState(CustomTabsIntent.SHARE_STATE_OFF)
    if (toolbar != null) builder.setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(toolbar.toInt()).build())
    val tab = builder.build()
    if (context !is Activity) tab.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
        tab.launchUrl(context, Uri.parse(address))
        true
    } catch (ignored: ActivityNotFoundException) {
        false
    }
}
