package com.clodhub.webshop.app

import com.clodhub.reminders.BookingRemindersSettings
import com.clodhub.reminders.ReminderText
import com.clodhub.reminders.reminderId
import com.clodhub.reminders.reminderPlan
import com.clodhub.wallet.CustomerWallet
import com.clodhub.wallet.MemoryWalletStorage
import com.clodhub.webshop.api.reservations.Booking
import com.clodhub.webshop.api.shop.Shop
import java.io.File
import java.io.IOException
import java.net.URI
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap
import javax.xml.parsers.DocumentBuilderFactory
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.w3c.dom.Element

// Serves the shop API's fixtures (tests/fixtures/api/v1/<owner>/<route>.<case>.json, the unit tests' resources) to the
// requests that come, each queued answer to the first request with its method and path. Requests are recorded; one that no
// queued answer fits is recorded as unanswered and fails as if the shop could not be reached.
class FixtureTransport : ShopTransport {
    class Answer(val method: String, val path: String, val status: Int, val body: ByteArray, val headers: Map<String, String> = emptyMap())

    private val queued = mutableListOf<Answer>()
    val requests = mutableListOf<ShopRequest>()
    val unanswered = mutableListOf<String>()

    companion object {
        fun text(name: String): String = FixtureTransport::class.java.classLoader!!.getResource(name)?.readText() ?: error("no fixture $name")

        // A fixture as an answer; path replaces the fixture's own when the test's ids differ.
        fun answer(name: String, path: String? = null): Answer {
            val fixture = Json.parseToJsonElement(text("$name.json")).jsonObject
            val request = fixture.getValue("request").jsonObject
            val body = fixture["answer"]?.let { Json.encodeToString(JsonElement.serializer(), it).toByteArray() } ?: ByteArray(0)
            return Answer(request.getValue("method").jsonPrimitive.content, path ?: request.getValue("path").jsonPrimitive.content, fixture.getValue("status").jsonPrimitive.int, body)
        }

        // A fixture's answer with some of its fields changed (a JSON object's text), for a case no fixture holds, and with headers.
        fun changing(name: String, fields: String = "{}", path: String? = null, headers: Map<String, String> = emptyMap()): Answer {
            val answer = answer(name, path)
            val changed = JsonObject(Json.parseToJsonElement(answer.body.decodeToString()).jsonObject + Json.parseToJsonElement(fields).jsonObject)
            return Answer(answer.method, answer.path, answer.status, Json.encodeToString(JsonElement.serializer(), changed).toByteArray(), headers)
        }

        // The fixture's answer decoded, as a test's starting data.
        fun <T> value(name: String, serializer: KSerializer<T>): T = shopJson.decodeFromString(serializer, answer(name).body.decodeToString())
    }

    fun queue(vararg names: String) {
        for (name in names) queue(answer(name))
    }

    fun queue(answer: Answer) {
        synchronized(this) { queued.add(answer) }
    }

    val pending: Int get() = synchronized(this) { queued.size }

    fun body(index: Int): JsonObject = synchronized(this) { requests.getOrNull(index)?.body }
        ?.let { Json.parseToJsonElement(it.decodeToString()).jsonObject } ?: JsonObject(emptyMap())

    override suspend fun send(request: ShopRequest): ShopResponse = synchronized(this) {
        requests.add(request)
        val url = URI(request.url)
        val path = url.path.removePrefix("/api/v1")
        val index = queued.indexOfFirst { it.method == request.method && it.path == path }
        if (!url.path.startsWith("/api/v1/") || index < 0) {
            unanswered.add("${request.method} ${url.path}")
            throw IOException("no fixture answers ${request.method} ${url.path}")
        }
        val answer = queued.removeAt(index)
        ShopResponse(answer.status, answer.body, mapOf("content-type" to "application/json") + answer.headers.mapKeys { it.key.lowercase() })
    }
}

// booking-reminders as the models see it, kept in memory: the plan booking-reminders makes, with the app's texts.
class FakeReminders(private val now: () -> Instant) : ReminderScheduling {
    var allowed = true
    var prompts = 0
    override var asked = false
    val scheduled = mutableListOf<Pair<String, ReminderText>>()
    val removed = mutableListOf<String>()
    private val leads = BookingRemindersSettings.DEFAULTS.leadMinutes

    override suspend fun askOnce(): Boolean {
        if (!asked) {
            asked = true
            prompts += 1
        }
        return allowed
    }

    override fun allowed(): Boolean = allowed

    override fun update(bookings: List<Booking>, shopName: String) {
        if (!allowed) return
        val texts = reminderTexts(bookings, shopName)
        scheduled.clear()
        for (reminder in reminderPlan(reminderBookings(bookings), leads, now())) scheduled.add(reminder.id to texts(reminder))
    }

    override fun cancel(bookingId: String) {
        removed += leads.map { reminderId(bookingId, it) }
        scheduled.removeAll { it.first.startsWith("booking-$bookingId-") }
    }
}

// The app's texts as the generated strings.xml has them, read as Android reads a string resource, by the ids of R.string.
object TestTexts {
    private val names: Map<Int, String> = R.string::class.java.fields.associate { it.getInt(null) to it.name }
    private val tables = ConcurrentHashMap<String, Map<String, String>>()

    fun lookup(language: String, id: Int): String {
        val name = names[id] ?: error("no string resource $id")
        return table(language)[name] ?: table("en")[name] ?: error("no text $name")
    }

    private fun table(language: String): Map<String, String> = tables.getOrPut(language) {
        val file = File("src/main/res/${if (language == "en") "values" else "values-$language"}/strings.xml")
        if (!file.isFile) return@getOrPut emptyMap()
        val strings = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).getElementsByTagName("string")
        (0 until strings.length).associate { index -> (strings.item(index) as Element).let { it.getAttribute("name") to unescape(it.textContent) } }
    }

    private fun unescape(text: String): String {
        val out = StringBuilder()
        var index = 0
        while (index < text.length) {
            val char = text[index]
            if (char == '\\' && index + 1 < text.length) {
                out.append(when (val next = text[index + 1]) { 'n' -> '\n'; 't' -> '\t'; else -> next })
                index += 2
            } else {
                out.append(char)
                index += 1
            }
        }
        return out.toString()
    }
}

// What every model test starts from: the example shop, a client over the fixtures, an empty wallet in memory and reminders in
// memory, on 26 November 2026 at 09:00 UTC.
abstract class ShopTest {
    lateinit var transport: FixtureTransport
    lateinit var client: ShopClient
    lateinit var reminders: FakeReminders
    lateinit var wallet: WalletModel
    lateinit var shop: Shop
    val now: Instant = Instant.parse("2026-11-26T09:00:00Z")

    @Before
    fun startShop() {
        Texts.lookup = TestTexts::lookup
        Texts.language = "en"
        transport = FixtureTransport()
        client = ShopClient("https://www.example.com", transport, language = "en")
        reminders = FakeReminders { now }
        wallet = WalletModel(CustomerWallet(MemoryWalletStorage(), now = { now }), client, reminders)
        wallet.now = { now }
        wallet.shopName = "Example Studio"
        shop = FixtureTransport.value("shop/shop-get.en", Shop.serializer())
    }

    @After
    fun everyRequestAnswered() {
        assertEquals("requests no fixture answered", emptyList<String>(), transport.unanswered)
        Texts.language = "en"
    }
}
