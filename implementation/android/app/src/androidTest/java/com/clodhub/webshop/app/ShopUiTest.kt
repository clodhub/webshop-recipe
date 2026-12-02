package com.clodhub.webshop.app

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import java.net.HttpURLConnection
import java.net.URI
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule

// What the instrumented tests share: the app against the running shop it was built for (-PserverUrl), the shop's routes for
// what a test sets up, finding and typing, and screenshots, saved in /data/local/tmp/webshop-screens/ on the device. The
// instrumentation arguments adminPin and staffPin are the shop's PINs; with adminPin the tests read the emailed codes from
// the simulated shop's outbox.
abstract class ShopUiTest {
    @get:Rule
    val compose = createEmptyComposeRule()
    protected val instrumentation = InstrumentationRegistry.getInstrumentation()
    protected val context = instrumentation.targetContext
    protected val device: UiDevice = UiDevice.getInstance(instrumentation)
    protected val adminPin: String? = InstrumentationRegistry.getArguments().getString("adminPin")?.takeIf { it.isNotEmpty() }
    protected val staffPin: String? = InstrumentationRegistry.getArguments().getString("staffPin")?.takeIf { it.isNotEmpty() }
    protected val shopAddress = BuildConfig.SERVER_URL.trimEnd('/')
    private var scenario: ActivityScenario<MainActivity>? = null
    // The website's owner cookie, once signInAsOwner has set it.
    private var ownerCookie = ""

    @After
    fun close() {
        scenario?.close()
        scenario = null
    }

    // The app as it opens; fresh, as a customer opens it the first time: an empty wallet, never asked about reminders.
    protected fun launch(fresh: Boolean) {
        if (fresh) {
            File(context.filesDir, "customer-wallet.sealed").delete()
            context.getSharedPreferences(ReminderScheduler.PREFERENCES, 0).edit().clear().commit()
        }
        close()
        scenario = ActivityScenario.launch(MainActivity::class.java)
    }

    // The app in front again, as when the customer switches back to it (started by the shell, which may bring an app forward
    // while another is in front).
    protected fun backToTheApp() {
        device.executeShellCommand("am start -n ${context.packageName}/${MainActivity::class.java.name} --activity-reorder-to-front")
        device.wait(Until.hasObject(By.pkg(context.packageName).depth(0)), 15_000)
    }

    // A booking up to its summary: the first service for 60 minutes, the first day with a free time, its first time and the
    // customer's details. Gives the chosen time as the times grid reads it. With shots, each screen on the way.
    protected fun bookUntilSummary(name: String, email: String, shots: Boolean = false): String {
        val services = waitFor(hasTestTag("tab-services"), 60)
        if (shots) shot("01-home")
        services.performClick()
        waitFor(hasTestTag("category-example-category-1")).performScrollTo().performClick()
        if (shots) shot("02-services")
        val item = waitFor(hasTestTag("item-example-service-1"))
        if (shots) shot("03-category")
        item.performScrollTo().performClick()
        val book = waitFor(hasTestTag("book-60"))
        if (shots) shot("04-item")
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
        if (shots) shot("05-day")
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
        if (shots) shot("06-time")
        val chosen = compose.onAllNodes(time).onFirst().fetchSemanticsNode().config[SemanticsProperties.ContentDescription].first()
        compose.onAllNodes(time).onFirst().performScrollTo().performClick()

        type("booking-name", name)
        type("booking-phone", "600000001")
        type("booking-email", email)
        if (shots) shot("07-details")
        compose.onNode(hasTestTag("booking-continue")).performScrollTo().performClick()
        waitFor(hasTestTag("booking-pay"), 30)
        return chosen
    }

    // How the shop takes payments now: live or simulated.
    protected fun paymentMode(): String? = call("GET", "/api/v1/shop?language=en")["payment"]["mode"].text

    // One of the shop's JSON routes, as a test sets up what it needs: with the shop's Origin, the owner's cookie once
    // signInAsOwner has set it, and a staff session's bearer token when given.
    protected fun call(method: String, path: String, body: String? = null, bearer: String? = null): JsonObject {
        val answer = exchange(method, path, body, bearer)
        if (answer.status !in 200..299) throw AssertionError("$method $path: ${answer.status} ${answer.text}")
        return if (answer.text.isBlank()) JsonObject(emptyMap()) else Json.parseToJsonElement(answer.text).jsonObject
    }

    protected fun signInAsOwner() {
        val answer = exchange("POST", "/api/admin/login", """{"role": "admin", "pin": "$adminPin"}""", null)
        if (answer.status !in 200..299) throw AssertionError("the owner's sign-in: ${answer.status} ${answer.text}")
        ownerCookie = answer.cookies.joinToString("; ") { it.substringBefore(";") }
    }

    // The code in the newest email to the address, once it is not the one used before: the shop's outbox, read as the owner.
    protected fun emailedCode(email: String, after: String? = null): String {
        signInAsOwner()
        repeat(20) {
            val messages = call("GET", "/api/admin/outbox")["messages"]?.jsonArray.orEmpty().map { it.jsonObject }
            val subject = messages.firstOrNull { message -> message["to"]?.jsonArray?.any { it.jsonPrimitive.content == email } == true }?.get("subject")?.text
            val code = subject?.takeLast(6)
            if (code != null && code != after) return code
            Thread.sleep(1000)
        }
        throw AssertionError("no new code was emailed to $email")
    }

    protected fun type(tag: String, text: String) {
        waitFor(hasTestTag(tag)).performScrollTo().performTextInput(text)
    }

    protected fun waitUntil(seconds: Long, condition: () -> Boolean): Boolean = try {
        compose.waitUntil(seconds * 1000, condition)
        true
    } catch (timeout: Throwable) {
        false
    }

    // A node that matches, once there is one; while one activity gives way to another there may be no screen to search.
    protected fun waitFor(matcher: SemanticsMatcher, seconds: Long = 15): SemanticsNodeInteraction {
        compose.waitUntil(seconds * 1000) { runCatching { compose.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty() }.getOrDefault(false) }
        return compose.onAllNodes(matcher).onFirst()
    }

    // What a node reads: its texts, or its content description, joined.
    protected fun SemanticsNodeInteraction.reads(): String {
        val config = fetchSemanticsNode().config
        val texts = config.getOrNull(SemanticsProperties.Text)?.map { it.text }.orEmpty() + config.getOrNull(SemanticsProperties.EditableText)?.text.let { listOfNotNull(it) }
        return texts.ifEmpty { config.getOrNull(SemanticsProperties.ContentDescription).orEmpty() }.joinToString(" ")
    }

    // The screen as it is now, saved on the device as <device>-<name>.png, or staff-<device>-<rest>.png for a name that starts
    // with staff- (screencap runs as the shell, whose folder outlives the app's removal).
    protected fun shot(name: String, app: Boolean = true) {
        if (app) {
            compose.waitForIdle()
            Thread.sleep(600)
        }
        val kind = if (context.resources.configuration.smallestScreenWidthDp >= 600) "tablet" else "phone"
        val file = if (name.startsWith("staff-")) "staff-$kind-${name.removePrefix("staff-")}" else "$kind-$name"
        device.executeShellCommand("mkdir -p $SCREENS")
        device.executeShellCommand("screencap -p $SCREENS/$file.png")
    }

    protected operator fun JsonElement?.get(name: String): JsonElement? = (this as? JsonObject)?.get(name)

    protected fun JsonElement?.first(): JsonElement? = (this as? JsonArray)?.firstOrNull()

    protected val JsonElement?.text: String? get() = (this as? JsonPrimitive)?.contentOrNull

    private class Exchange(val status: Int, val text: String, val cookies: List<String>)

    private fun exchange(method: String, path: String, body: String?, bearer: String?): Exchange {
        val connection = URI.create(shopAddress + path).toURL().openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.setRequestProperty("Origin", shopAddress)
            if (ownerCookie.isNotEmpty()) connection.setRequestProperty("Cookie", ownerCookie)
            bearer?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toByteArray()) }
            }
            val status = connection.responseCode
            val text = (if (status >= 400) connection.errorStream else connection.inputStream)?.use { it.readBytes().decodeToString() } ?: ""
            val cookies = connection.headerFields.entries.filter { it.key.equals("Set-Cookie", ignoreCase = true) }.flatMap { it.value }
            return Exchange(status, text, cookies)
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val SCREENS = "/data/local/tmp/webshop-screens"
    }
}
