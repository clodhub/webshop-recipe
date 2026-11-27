package com.clodhub.webshop.app

import android.os.Build
import android.os.LocaleList
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

// Against a running shop, the one the app was built for (-PserverUrl), in name order: browse the catalogue, book a time, pay on
// the shop's simulated payment page in the browser, come back, and find the booking confirmed in the wallet; then a gift card,
// the app in Spanish with larger text, and the other screens. Each screen is saved in /data/local/tmp/webshop-screens/ on the
// device. The instrumentation argument adminPin lets the gift card test read the emailed codes from the simulated shop's outbox.
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class BookingUiTest {
    @get:Rule
    val compose = createEmptyComposeRule()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val device = UiDevice.getInstance(instrumentation)
    private val arguments = InstrumentationRegistry.getArguments()
    private var scenario: ActivityScenario<MainActivity>? = null

    @After
    fun close() {
        scenario?.close()
    }

    @Test
    fun bookPayInTheBrowserAndFindTheBookingInTheWallet() {
        launch(fresh = true)
        val services = waitFor(hasTestTag("tab-services"), 60)
        shot("01-home")
        services.performClick()
        waitFor(hasTestTag("category-massage")).performScrollTo().performClick()
        shot("02-services")
        val item = waitFor(hasTestTag("item-relaxing-massage"))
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
        val time = SemanticsMatcher("a free time") { node -> node.config.getOrNull(SemanticsProperties.ContentDescription)?.any { Regex("\\d{2}:\\d{2}").matches(it) } == true }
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
        compose.onAllNodes(time).onFirst().performScrollTo().performClick()

        type("booking-name", "Sam Example")
        type("booking-phone", "600000001")
        type("booking-email", "app.test@example.com")
        shot("07-details")
        compose.onNode(hasTestTag("booking-continue")).performScrollTo().performClick()
        val pay = waitFor(hasTestTag("booking-pay"), 30)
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
        booked.assert(hasText("Relaxing Massage", substring = true))
        booked.assert(hasText("confirmed", substring = true))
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
        val pin = arguments.getString("adminPin")
        assumeTrue("adminPin reads the emailed code from the shop's outbox", !pin.isNullOrEmpty())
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
        val first = emailedCode(buyer, pin!!)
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
        type("verification-code", emailedCode(buyer, pin, after = first))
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
            waitFor(hasTestTag("category-massage"), 30).performScrollTo().performClick()
            waitFor(hasTestTag("item-relaxing-massage")).performScrollTo().performClick()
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

    // The app as it opens; fresh, as a customer opens it the first time: an empty wallet, never asked about reminders.
    private fun launch(fresh: Boolean) {
        if (fresh) {
            File(context.filesDir, "customer-wallet.sealed").delete()
            context.getSharedPreferences(ReminderScheduler.PREFERENCES, 0).edit().clear().commit()
        }
        scenario = ActivityScenario.launch(MainActivity::class.java)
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

    // The app in front again, as when the customer switches back to it (started by the shell, which may bring an app forward
    // while another is in front).
    private fun backToTheApp() {
        device.executeShellCommand("am start -n ${context.packageName}/${MainActivity::class.java.name} --activity-reorder-to-front")
        device.wait(Until.hasObject(By.pkg(context.packageName).depth(0)), 15_000)
    }

    // The code in the newest email to the address, once it is not the one used before: the shop's outbox, read as the owner.
    private fun emailedCode(email: String, pin: String, after: String? = null): String {
        val shop = BuildConfig.SERVER_URL.trimEnd('/')
        val login = request("$shop/api/admin/login", "POST", """{"role":"admin","pin":"$pin"}""", origin = shop)
        val cookie = login.headerFields.entries.filter { it.key.equals("Set-Cookie", ignoreCase = true) }.flatMap { it.value }.joinToString("; ") { it.substringBefore(";") }
        login.disconnect()
        repeat(20) {
            val outbox = request("$shop/api/admin/outbox", "GET", null, cookie = cookie)
            val text = outbox.inputStream.use { it.readBytes().decodeToString() }
            outbox.disconnect()
            val messages = Json.parseToJsonElement(text).jsonObject["messages"]?.jsonArray.orEmpty().map { it.jsonObject }
            val subject = messages.firstOrNull { message -> message["to"]?.jsonArray?.any { it.jsonPrimitive.content == email } == true }?.get("subject")?.jsonPrimitive?.content
            val code = subject?.takeLast(6)
            if (code != null && code != after) return code
            Thread.sleep(1000)
        }
        throw AssertionError("no new code was emailed to $email")
    }

    private fun request(address: String, method: String, body: String?, origin: String? = null, cookie: String? = null): HttpURLConnection {
        val connection = URI.create(address).toURL().openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.connectTimeout = 15_000
        connection.readTimeout = 30_000
        origin?.let { connection.setRequestProperty("Origin", it) }
        cookie?.takeIf { it.isNotEmpty() }?.let { connection.setRequestProperty("Cookie", it) }
        if (body != null) {
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.outputStream.use { it.write(body.toByteArray()) }
        }
        connection.responseCode
        return connection
    }

    private fun type(tag: String, text: String) {
        waitFor(hasTestTag(tag)).performScrollTo().performTextInput(text)
    }

    private fun waitUntil(seconds: Long, condition: () -> Boolean): Boolean = try {
        compose.waitUntil(seconds * 1000, condition)
        true
    } catch (timeout: Throwable) {
        false
    }

    private fun waitFor(matcher: SemanticsMatcher, seconds: Long = 15): SemanticsNodeInteraction {
        compose.waitUntil(seconds * 1000) { compose.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty() }
        return compose.onAllNodes(matcher).onFirst()
    }

    // The screen as it is now, saved on the device (screencap runs as the shell, whose folder outlives the app's removal).
    private fun shot(name: String, app: Boolean = true) {
        if (app) {
            compose.waitForIdle()
            Thread.sleep(600)
        }
        val kind = if (context.resources.configuration.smallestScreenWidthDp >= 600) "tablet" else "phone"
        device.executeShellCommand("mkdir -p $SCREENS")
        device.executeShellCommand("screencap -p $SCREENS/$kind-$name.png")
    }

    private companion object {
        const val SCREENS = "/data/local/tmp/webshop-screens"
    }
}
