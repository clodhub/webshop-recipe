package com.clodhub.webshop.app

import android.util.Log
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.uiautomator.By
import androidx.test.uiautomator.BySelector
import androidx.test.uiautomator.UiObject2
import androidx.test.uiautomator.Until
import java.io.ByteArrayOutputStream
import java.util.regex.Pattern
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

// Stripe's payment sheet against a live-mode test shop, which runs with Stripe's test keys while `stripe listen` forwards the
// payments' events to its webhook; against any other shop every test is skipped. Cards: one that pays, one that asks for
// 3-D Secure, one that is declined; a sheet closed unpaid; a gift card; and other ways to pay on Stripe Checkout in a Custom
// Tab, coming back to the app.
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class PaymentUiTest : ShopUiTest() {
    @Before
    fun liveShop() {
        val payment = call("GET", "/api/v1/shop?language=en")["payment"]
        assumeTrue("a live-mode shop with Stripe's test keys", payment["mode"].text == "live" && payment["sheet"].text == "true")
    }

    // 4242 4242 4242 4242 pays; the booking is confirmed once the payment's event has reached the shop's webhook.
    @Test
    fun aCardPaysTheDepositAndTheWebhookConfirmsTheBooking() {
        launch(fresh = true)
        bookUntilSummary("Sam Card", "card.paid@example.com")
        shot("pay-01-summary")
        compose.onNode(hasTestTag("booking-pay")).performScrollTo().performClick()
        card("4242424242424242")
        shot("pay-02-sheet")
        payInTheSheet()
        waitFor(hasTestTag("booking-done"), 90)
        shot("pay-03-confirmed")
        compose.onNode(hasTestTag("booking-finish")).performScrollTo().performClick()
        compose.onNode(hasTestTag("tab-wallet")).performClick()
        waitFor(walletBooking, 30).assert(hasText("Confirmed", substring = true))
        shot("pay-04-wallet")
    }

    // 4000 0025 0000 3155 asks the bank: its test page lets the payment through.
    @Test
    fun aCardThatAsksForThreeDSecurePaysOnceTheBankAgrees() {
        launch(fresh = false)
        bookUntilSummary("Sam Secure", "card.3ds@example.com")
        compose.onNode(hasTestTag("booking-pay")).performScrollTo().performClick()
        card("4000002500003155")
        payInTheSheet()
        val complete = Pattern.compile("(?i)complete( authentication)?").let { outside(listOf(By.text(it), By.desc(it)), "pay-05-3ds-page") }
        complete.click()
        waitFor(hasTestTag("booking-done"), 90)
        shot("pay-06-3ds-confirmed")
    }

    // 4000 0000 0000 9995 is declined: the sheet says so and stays open; closed, the booking waits for its payment.
    @Test
    fun aDeclinedCardIsRefusedInTheSheetAndTheBookingWaits() {
        launch(fresh = false)
        bookUntilSummary("Sam Declined", "card.declined@example.com")
        compose.onNode(hasTestTag("booking-pay")).performScrollTo().performClick()
        card("4000000000009995")
        payInTheSheet()
        val refusal = waitFor(hasTestTag("PAYMENT_SHEET_ERROR"), 60).reads()
        assertTrue(refusal, refusal.contains("insufficient funds", ignoreCase = true) || refusal.contains("declined", ignoreCase = true))
        shot("pay-07-declined")
        closeTheSheet()
        waitFor(hasTestTag("payment-pay-again"), 30)
        shot("pay-08-waiting")
    }

    // A gift card for 50 euros: the buyer's address confirmed with the emailed code (the test shop keeps its email in its
    // outbox), then 4242 in the sheet; the card is issued once the payment's event reaches the shop.
    @Test
    fun aGiftCardPaidInTheSheetIsIssuedToTheWallet() {
        assumeTrue("adminPin reads the emailed code from the shop's outbox", adminPin != null)
        val buyer = "app.card.${System.currentTimeMillis() / 1000}@example.com"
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
        type("verification-code", emailedCode(buyer))
        compose.onNode(hasTestTag("verification-confirm")).performScrollTo().performClick()
        card("4242424242424242")
        shot("pay-09-gift-sheet")
        payInTheSheet()
        waitFor(hasTestTag("gift-done"), 90)
        shot("pay-10-gift-bought")
        compose.onNode(hasTestTag("tab-wallet")).performClick()
        waitFor(SemanticsMatcher("a card in the wallet") { it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("wallet-card-") == true }, 30)
            .assert(hasText("€50", substring = true))
    }

    // Closed before paying, the sheet opens again with the same payment.
    @Test
    fun aSheetClosedUnpaidOpensAgain() {
        launch(fresh = false)
        bookUntilSummary("Sam Later", "card.later@example.com")
        compose.onNode(hasTestTag("booking-pay")).performScrollTo().performClick()
        waitFor(cardField("Card number"), 60)
        closeTheSheet()
        waitFor(hasTestTag("payment-pay-again"), 30).performScrollTo()
        shot("pay-11-closed")
        compose.onNode(hasTestTag("payment-pay-again")).performClick()
        waitFor(cardField("Card number"), 60)
        shot("pay-12-sheet-again")
        closeTheSheet()
        waitFor(hasTestTag("payment-pay-again"), 30)
    }

    // Other ways to pay: Stripe Checkout in a Custom Tab, paid there with 4242; the customer closes the tab, and the app finds
    // the booking confirmed, at once or once asked ("I have paid").
    @Test
    fun otherWaysToPayOpenStripeCheckoutAndComeBack() {
        launch(fresh = false)
        bookUntilSummary("Sam Other", "card.other@example.com")
        compose.onNode(hasTestTag("booking-other-ways")).performScrollTo().performClick()
        val app = context.packageName
        // The page opens in front of the app, or the app says why not. While the tab comes up the app's screen may be gone.
        val refused = { runCatching { compose.onAllNodes(hasTestTag("notice")).fetchSemanticsNodes().isNotEmpty() }.getOrDefault(false) }
        waitUntil(30) { device.currentPackageName != app || refused() }
        if (device.currentPackageName == app) {
            shot("pay-13-checkout-refused")
            throw AssertionError(if (refused()) "the app says: " + compose.onNode(hasTestTag("notice")).reads() else "the payment page did not open")
        }
        outside(listOf(By.res("payment-numberInput"), By.hint(Pattern.compile("(?i)card number.*"))), "pay-13-checkout")
        assertTrue("Checkout took the card", payOnCheckout())
        shot("pay-14-checkout-paid", app = false)
        closeTheTab()
        if (!waitUntil(15) { compose.onAllNodes(hasTestTag("booking-done")).fetchSemanticsNodes().isNotEmpty() }) {
            waitFor(hasTestTag("payment-check"), 30).performScrollTo().performClick()
        }
        waitFor(hasTestTag("booking-done"), 60)
        shot("pay-15-checkout-confirmed")
    }

    private val walletBooking = SemanticsMatcher("a booking in the wallet") { it.config.getOrNull(SemanticsProperties.TestTag)?.startsWith("wallet-booking-") == true }

    // A field of Stripe's card form: by its label, or by the description it gives TalkBack in place of one.
    private fun cardField(vararg names: String): SemanticsMatcher = hasSetTextAction() and
        names.map { hasText(it, substring = true, ignoreCase = true) or hasContentDescription(it, substring = true, ignoreCase = true) }.reduce { one, other -> one or other }

    // Stripe's card form in its sheet, which runs in the app's process: the card, a date to come, any CVC and, when the country
    // asks for one, a postal code.
    private fun card(number: String) {
        waitFor(cardField("Card number"), 60).performTextInput(number)
        waitFor(cardField("Expiration date", "MM / YY")).performTextInput("1234")
        waitFor(cardField("CVC")).performTextInput("123")
        val postal = cardField("ZIP", "Postal code")
        if (waitUntil(3) { compose.onAllNodes(postal).fetchSemanticsNodes().isNotEmpty() }) compose.onAllNodes(postal).onFirst().performTextInput("10001")
    }

    // The sheet's button, once the card is complete.
    private fun payInTheSheet() {
        waitFor((hasTestTag("PRIMARY_BUTTON_TEST_TAG") or hasTestTag("PRIMARY_BUTTON")) and isEnabled(), 30).performClick()
    }

    private fun closeTheSheet() {
        val close = hasContentDescription("Close") and hasClickAction()
        if (compose.onAllNodes(close).fetchSemanticsNodes().isNotEmpty()) compose.onAllNodes(close).onFirst().performClick() else device.pressBack()
    }

    // An element outside the app's Compose screens (a page in a Custom Tab, or the bank's test screen); its screen is saved
    // first. Not found, the screen and what it holds are kept.
    private fun outside(selectors: List<BySelector>, name: String): UiObject2 {
        val deadline = System.currentTimeMillis() + 90_000
        while (System.currentTimeMillis() < deadline) {
            selectors.firstNotNullOfOrNull { device.findObject(it) }?.let {
                Thread.sleep(1500)
                shot(name, app = false)
                return selectors.firstNotNullOfOrNull { selector -> device.findObject(selector) } ?: it
            }
            Thread.sleep(1000)
        }
        shot("$name-not-found", app = false)
        logScreen(name)
        throw AssertionError("nothing matching $selectors appeared")
    }

    // The screen's accessibility tree, in the device's log.
    private fun logScreen(name: String) {
        val tree = ByteArrayOutputStream().also { device.dumpWindowHierarchy(it) }.toString()
        tree.chunked(3000).forEach { Log.i("PaymentUiTest", "$name: $it") }
    }

    // Stripe Checkout's card form in the Custom Tab, field by field, each in view and typed in as the customer types (the page
    // sees each key); then its Pay button, further down the page. Chrome's offer to keep the card is declined. True once
    // Checkout took the payment and went on to the shop's page.
    private fun payOnCheckout(): Boolean {
        val fields = listOf(
            listOf(By.res("payment-numberInput"), By.hint(Pattern.compile("(?i)card number.*"))) to "4242424242424242",
            listOf(By.res("payment-expiryInput"), By.hint(Pattern.compile("(?i)(expiration|mm ?/ ?yy).*"))) to "1234",
            listOf(By.res("payment-cvcInput"), By.hint(Pattern.compile("(?i)(security code|cvc).*"))) to "123",
            listOf(By.res("payment-nameInput"), By.hint(Pattern.compile("(?i)name on card.*"))) to "Sam%sOther",
            listOf(By.hint(Pattern.compile("(?i)(zip|postal).*"))) to "10001",
        )
        for ((selectors, value) in fields) {
            hideKeyboard()
            val field = inView(selectors) ?: continue
            field.click()
            Thread.sleep(500)
            device.executeShellCommand("input text $value")
            Thread.sleep(700)
        }
        hideKeyboard()
        shot("pay-13-checkout-filled", app = false)
        // Pay, not Link's button, which also begins with it.
        val button = inView(listOf(By.text(Pattern.compile("(?i)pay(\\s+[^a-z]+)?")).clickable(true)))
        if (button == null) {
            logScreen("pay-13-checkout-filled")
            return false
        }
        button.click()
        // Paid, Checkout goes on to the shop's page, whose address the tab's bar shows.
        val shopPage = By.text(Pattern.compile(".*10\\.0\\.2\\.2.*"))
        val deadline = System.currentTimeMillis() + 60_000
        while (System.currentTimeMillis() < deadline) {
            device.findObject(By.text("No thanks"))?.click()
            if (device.wait(Until.hasObject(shopPage), 2_000)) return true
        }
        shot("pay-14-checkout-stayed", app = false)
        logScreen("pay-14-checkout-stayed")
        return false
    }

    // The keyboard that shows now.
    private val keyboard by lazy { device.executeShellCommand("settings get secure default_input_method").trim().substringBefore('/') }

    // Hides the keyboard when it shows (back goes to the keyboard first, never to the page then).
    private fun hideKeyboard() {
        if (keyboard.isNotEmpty() && device.hasObject(By.pkg(keyboard))) {
            device.pressBack()
            device.wait(Until.gone(By.pkg(keyboard)), 3_000)
        }
    }

    // An element of the page, scrolled up into the upper part of the screen, above where the keyboard comes.
    private fun inView(selectors: List<BySelector>): UiObject2? {
        val width = device.displayWidth
        val height = device.displayHeight
        repeat(12) {
            val found = selectors.firstNotNullOfOrNull { device.findObject(it) }
            if (found != null && found.visibleBounds.height() > 0 && found.visibleBounds.bottom < height * 55 / 100 && found.visibleBounds.top > height * 12 / 100) return found
            if (found != null && found.visibleBounds.top <= height * 12 / 100) device.swipe(width / 2, height * 35 / 100, width / 2, height * 50 / 100, 40)
            else device.swipe(width / 2, height * 60 / 100, width / 2, height * 35 / 100, 40)
            Thread.sleep(400)
        }
        return selectors.firstNotNullOfOrNull { device.findObject(it) }
    }

    // The customer closes the Custom Tab; the app comes back in front.
    private fun closeTheTab() {
        device.findObject(By.desc(Pattern.compile("(?i)close tab")))?.click() ?: device.pressBack()
        if (!device.wait(Until.hasObject(By.pkg(context.packageName).depth(0)), 10_000)) backToTheApp()
    }
}
