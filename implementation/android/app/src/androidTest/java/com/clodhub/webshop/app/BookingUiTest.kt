package com.clodhub.webshop.app

import android.os.Build
import android.os.LocaleList
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.Until
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

// Against a running shop, in name order: browse the catalogue, book a time, pay on the shop's simulated payment page in the
// browser, come back, and find the booking confirmed in the wallet; then a gift card, the app in Spanish with larger text, the
// other screens, and times on both clocks.
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class BookingUiTest : ShopUiTest() {
    @Test
    fun bookPayInTheBrowserAndFindTheBookingInTheWallet() {
        launch(fresh = true)
        val services = waitFor(hasTestTag("tab-services"), 60)
        shot("01-home")
        services.performClick()
        waitFor(hasTestTag("category-example-category-1")).performScrollTo().performClick()
        shot("02-services")
        val item = waitFor(hasTestTag("item-example-service-1"))
        shot("03-category")
        item.performScrollTo().performClick()
        val book = waitFor(hasTestTag("book-60"))
        shot("04-item")
        book.performScrollTo().performClick()

        // Each day reads as its full date and its state, as booking-calendar gives it to TalkBack. A day open by its hours may
        // have no free time left; the next one is tried then.
        val open = SemanticsMatcher("an open day") { node ->
            node.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString()?.endsWith(", available") == true &&
                !node.config.contains(SemanticsProperties.Disabled)
        }
        // A time as the device shows times: 09:00, or 9:00 AM.
        val time = SemanticsMatcher("a free time") { node -> node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { Regex("\\d{1,2}:\\d{2}.*").matches(it) } == true }
        waitFor(open)
        shot("05-day")
        var found = false
        for (index in 0 until 8) {
            val days = compose.onAllNodes(open).fetchSemanticsNodes()
            if (index >= days.size) break
            compose.onAllNodes(open)[index].performScrollTo().performClick()
            found = waitUntil(10) { compose.onAllNodes(time).fetchSemanticsNodes().isNotEmpty() }
            if (found) break
            compose.onNode(hasTestTag("booking-back")).performClick()
            waitFor(open)
        }
        assertTrue("a day with a free time", found)
        shot("06-time")
        val chosen = compose.onAllNodes(time).onFirst().fetchSemanticsNode().config[SemanticsProperties.ContentDescription].first()
        compose.onAllNodes(time).onFirst().performScrollTo().performClick()

        type("booking-name", "Sam Example")
        type("booking-phone", "600000001")
        type("booking-email", "app.test@example.com")
        shot("07-details")
        compose.onNode(hasTestTag("booking-continue")).performScrollTo().performClick()
        val pay = waitFor(hasTestTag("booking-pay"), 30)
        // The summary writes the time as the times grid did, and the free cancellation as a time to come or as none.
        waitFor(hasText(" at $chosen", substring = true))
        val cancellation = waitFor(hasTestTag("booking-free-cancellation")).reads()
        assertTrue(cancellation, cancellation.startsWith("Free cancellation until ") || cancellation == "This booking starts too soon for a free cancellation.")
        shot("08-summary")
        pay.performScrollTo().performClick()

        payInTheBrowser()
        backToTheApp()
        waitFor(hasTestTag("booking-done"), 30)
        shot("11-confirmed")

        // The first booking offers reminders; the system asks once whether the app may notify (Android 13 and later).
        compose.onNode(hasTestTag("booking-remind-me")).performScrollTo().performClick()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val allow = device.wait(Until.findObject(By.res("com.android.permissioncontroller:id/permission_allow_button")), 15_000)
            shot("12-reminders-question", app = false)
            allow?.click()
        }
        waitFor(hasTestTag("booking-reminders"), 15).performScrollTo()
        shot("13-reminders")

        // device-calendar's "new event" screen in the calendar app, or the app's note that the device has none.
        compose.onNode(hasTestTag("booking-add-to-calendar")).performScrollTo().performClick()
        Thread.sleep(3000)
        shot("14-add-to-calendar", app = false)
        if (device.currentPackageName != context.packageName) {
            device.pressBack()
            if (!device.wait(Until.hasObject(By.pkg(context.packageName).depth(0)), 5_000)) backToTheApp()
        }

        compose.onNode(hasTestTag("booking-finish")).performScrollTo().performClick()
        compose.onNode(hasTestTag("tab-wallet")).performClick()
        val booked = waitFor(SemanticsMatcher("a booking in the wallet") { it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("wallet-booking-") == true }, 30)
        booked.assert(hasText("Example service 1", substring = true))
        booked.assert(hasText("Confirmed", substring = true))
        shot("15-wallet")
    }

    // The other screens, after the booking above: home with the next booking and the promotions, gift cards, the shop.
    @Test
    fun theOtherScreens() {
        launch(fresh = false)
        waitFor(hasTestTag("tab-services"), 60)
        Thread.sleep(1500)
        shot("16-home-next-booking")
        compose.onNode(hasTestTag("tab-gift-cards")).performClick()
        val amount = waitFor(SemanticsMatcher("an amount") { it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("gift-amount-") == true }, 30)
        shot("17-gift-cards")
        amount.performScrollTo().performClick()
        waitFor(hasTestTag("gift-buy"))
        shot("18-gift-card-details")
        compose.onNode(hasTestTag("tab-shop")).performClick()
        waitFor(hasTestTag("shop-hours"))
        shot("19-shop")
        compose.onNode(hasTestTag("shop-legal-privacy")).performScrollTo()
        shot("20-shop-contact")
    }

    // A gift card through the same payment page. The buyer's address is confirmed with the emailed code, which a simulated shop
    // keeps in its outbox: the test reads it there with the admin PIN.
    @Test
    fun buyAGiftCardAndFindItInTheWallet() {
        assumeTrue("adminPin reads the emailed code from the shop's outbox", adminPin != null)
        val buyer = "app.buyer.${System.currentTimeMillis() / 1000}@example.com"
        launch(fresh = false)
        waitFor(hasTestTag("tab-gift-cards"), 60).performClick()
        waitFor(hasTestTag("gift-amount-5000"), 30).performScrollTo().performClick()
        type("gift-buyer-name", "Alex Buyer")
        type("gift-buyer-email", buyer)
        type("gift-recipient-name", "Jo Recipient")
        type("gift-recipient-email", "jo.recipient@example.com")
        compose.onNode(hasTestTag("gift-buy")).performScrollTo().performClick()
        waitFor(hasTestTag("verification-send"), 30).performScrollTo().performClick()
        waitFor(hasTestTag("verification-code"), 30)
        shot("21-gift-card-code")
        val first = emailedCode(buyer)
        type("verification-code", first)
        compose.onNode(hasTestTag("verification-confirm")).performScrollTo().performClick()

        payInTheBrowser(prefix = "22-gift-card")
        backToTheApp()
        waitFor(hasTestTag("gift-done"), 30)
        shot("23-gift-card-bought")
        compose.onNode(hasTestTag("tab-wallet")).performClick()
        val card = waitFor(SemanticsMatcher("a card in the wallet") { it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("wallet-card-") == true }, 30)
        card.assert(hasText("€50", substring = true))
        card.performScrollTo()
        shot("24-wallet-gift-card")

        // The same address brings its items back, as on a new phone (POST /wallet with the confirmed address's token).
        compose.onNode(hasTestTag("wallet-import")).performScrollTo().performClick()
        type("verification-email", buyer)
        compose.onNode(hasTestTag("verification-send")).performScrollTo().performClick()
        waitFor(hasTestTag("verification-code"), 30)
        type("verification-code", emailedCode(buyer, after = first))
        compose.onNode(hasTestTag("verification-confirm")).performScrollTo().performClick()
        waitFor(hasText("Items found", substring = true), 30)
        shot("25-wallet-import")
    }

    // The app in the shop's Spanish, as a phone set to Spanish has it, with the system's text one and a half times as large.
    @Test
    fun spanishWithLargerText() {
        assumeTrue("per-app languages need Android 13", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU)
        val locales = context.getSystemService(android.app.LocaleManager::class.java)
        device.executeShellCommand("settings put system font_scale 1.5")
        try {
            instrumentation.runOnMainSync { locales.applicationLocales = LocaleList.forLanguageTags("es") }
            launch(fresh = false)
            val services = waitFor(hasText("Servicios"), 60)
            Thread.sleep(1500)
            shot("26-es-larger-text-home")
            services.performClick()
            waitFor(hasTestTag("category-example-category-1"), 30).performScrollTo().performClick()
            waitFor(hasTestTag("item-example-service-1")).performScrollTo().performClick()
            waitFor(hasTestTag("book-60")).performScrollTo().performClick()
            waitFor(SemanticsMatcher("an open day in Spanish") { node ->
                node.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString()?.endsWith(", disponible") == true
            }, 30)
            shot("27-es-larger-text-day")
        } finally {
            instrumentation.runOnMainSync { locales.applicationLocales = LocaleList.getEmptyLocaleList() }
            device.executeShellCommand("settings put system font_scale 1.0")
        }
    }

    // Times follow the device's clock, whatever the language: the shop's hours on a 12-hour clock, then on a 24-hour one, as
    // the device's own setting (Settings, System, Date and time) has them.
    @Test
    fun timesFollowTheDevicesClock() {
        val before = device.executeShellCommand("settings get system time_12_24").trim()
        try {
            for (clock in listOf("12", "24")) {
                device.executeShellCommand("settings put system time_12_24 $clock")
                launch(fresh = false)
                waitFor(hasTestTag("tab-shop"), 60).performClick()
                waitFor(hasTestTag("shop-hours"))
                val monday = waitFor(hasText("Monday")).reads()
                assertEquals("$clock-hour clock: $monday", clock == "12", monday.contains("AM"))
                assertEquals("$clock-hour clock: $monday", clock == "24", monday.contains("13:00"))
                shot("28-shop-hours-$clock-hour-clock")
            }
        } finally {
            device.executeShellCommand(if (before == "12" || before == "24") "settings put system time_12_24 $before" else "settings delete system time_12_24")
        }
    }

    // The shop's simulated payment page in the browser: the browser's first-run questions and the site's cookie banner
    // answered as a customer would, then "Pay (simulated)". A page the browser has not drawn after 40 seconds is opened again
    // from the app, as a customer would with "Open the payment page again".
    private fun payInTheBrowser(prefix: String = "09-payment-page") {
        val answers = listOf("Use without an account", "Accept & continue", "No thanks", "No, thanks", "Not now", "Don\u2019t allow", "Don't allow", "Got it",
            "Continue to site")
        var paid = false
        var shown = false
        var opened = System.currentTimeMillis()
        val deadline = opened + 150_000
        while (!paid && System.currentTimeMillis() < deadline) {
            for (answer in answers) device.findObject(By.text(answer))?.click()
            val pay = device.findObject(By.text("Pay (simulated)")) ?: device.findObject(By.desc("Pay (simulated)"))
            if (pay == null) {
                if (System.currentTimeMillis() - opened > 40_000) {
                    shot("$prefix-not-drawn", app = false)
                    backToTheApp()
                    waitFor(hasTestTag("payment-open-again"), 15).performScrollTo().performClick()
                    opened = System.currentTimeMillis()
                }
                Thread.sleep(1000)
                continue
            }
            val cookies = device.findObject(By.text("Reject all")) ?: device.findObject(By.desc("Reject all"))
            if (cookies != null) {
                shot("$prefix-cookies", app = false)
                cookies.click()
                Thread.sleep(1000)
                continue
            }
            if (!shown) {
                shot(prefix, app = false)
                shown = true
            }
            pay.click()
            paid = device.wait(Until.gone(By.text("Pay (simulated)")), 30_000)
        }
        assertTrue("the payment page opened in the browser and took the payment", paid)
        Thread.sleep(1000)
        shot("10-paid", app = false)
    }
}
