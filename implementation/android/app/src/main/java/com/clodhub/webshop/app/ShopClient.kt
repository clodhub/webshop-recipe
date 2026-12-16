package com.clodhub.webshop.app

import com.clodhub.webshop.api.emailverification.EmailVerificationHTTP
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.memberpricing.MemberPricingHTTP
import com.clodhub.webshop.api.openinghours.OpeningHoursHTTP
import com.clodhub.webshop.api.payments.PaymentsHTTP
import com.clodhub.webshop.api.promotions.PromotionsHTTP
import com.clodhub.webshop.api.reservations.ReservationsHTTP
import com.clodhub.webshop.api.shop.ShopHTTP
import com.clodhub.webshop.api.shopcatalogue.ShopCatalogueHTTP
import com.clodhub.webshop.api.staffaccess.StaffAccessHTTP
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URI
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive

// One of the shop API's operations as the generated types name it: its method and its path, with {parameters}.
data class Route(val method: String, val path: String)

val ShopHTTP.Operation.route get() = Route(method, path)
val ShopCatalogueHTTP.Operation.route get() = Route(method, path)
val OpeningHoursHTTP.Operation.route get() = Route(method, path)
val ReservationsHTTP.Operation.route get() = Route(method, path)
val EmailVerificationHTTP.Operation.route get() = Route(method, path)
val GiftCardsHTTP.Operation.route get() = Route(method, path)
val PromotionsHTTP.Operation.route get() = Route(method, path)
val PaymentsHTTP.Operation.route get() = Route(method, path)
val MemberPricingHTTP.Operation.route get() = Route(method, path)
val StaffAccessHTTP.Operation.route get() = Route(method, path)

class ShopRequest(val method: String, val url: String, val headers: Map<String, String>, val body: ByteArray? = null)

// An answer; header names in lower case.
class ShopResponse(val status: Int, val body: ByteArray, val headers: Map<String, String> = emptyMap())

// What carries the requests: HttpURLConnection in the app, the API's fixtures in the unit tests.
fun interface ShopTransport {
    suspend fun send(request: ShopRequest): ShopResponse
}

// The app sets no CookieHandler, so HttpURLConnection keeps none of the shop's cookies: staff sign in with a bearer token, and
// the device's mark goes in the sign-in's body.
class ConnectionTransport : ShopTransport {
    override suspend fun send(request: ShopRequest): ShopResponse = withContext(Dispatchers.IO) {
        val connection = URI.create(request.url).toURL().openConnection() as HttpURLConnection
        try {
            connection.requestMethod = request.method
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            connection.useCaches = false
            for ((name, value) in request.headers) connection.setRequestProperty(name, value)
            request.body?.let { body ->
                connection.doOutput = true
                connection.setFixedLengthStreamingMode(body.size)
                connection.outputStream.use { it.write(body) }
            }
            val status = connection.responseCode
            val stream = when {
                status >= 400 -> connection.errorStream
                status == HttpURLConnection.HTTP_NOT_MODIFIED || status == HttpURLConnection.HTTP_NO_CONTENT -> null
                else -> connection.inputStream
            }
            val body = stream?.use { it.readBytes() } ?: ByteArray(0)
            val headers = connection.headerFields.entries.filter { it.key != null }.associate { it.key.lowercase() to (it.value.lastOrNull() ?: "") }
            ShopResponse(status, body, headers)
        } finally {
            connection.disconnect()
        }
    }
}

// A refusal carries the server's code and its message in the shop's language, which is what the app shows, and the seconds
// its Retry-After asks the app to wait.
sealed class ShopError(override val message: String, val code: String? = null) : Exception(message) {
    class Refused(val status: Int, code: String, message: String, val retryAfter: Long? = null) : ShopError(message, code)
    class Offline : ShopError(AppText.commonNoConnection)
    class Unreadable : ShopError(AppText.commonFailed)

    companion object {
        // What went wrong, as the app shows it; a cancelled coroutine stays cancelled.
        fun from(error: Throwable): ShopError = when (error) {
            is CancellationException -> throw error
            is ShopError -> error
            is IOException -> Offline()
            else -> Unreadable()
        }
    }
}

// An answer, with its text as it came: the wallet keeps that as the item's snapshot.
class Fetched<T>(val value: T, val text: String, val offline: Boolean = false)

// Answers kept on the device with their ETags, so the shop and the catalogue can be shown offline.
class ResponseCache(private val directory: File) {
    @Synchronized
    fun bookingKey(fingerprint: String): String {
        directory.mkdirs()
        val file = File(directory, "booking-request")
        val saved = file.takeIf { it.isFile }?.readLines()
        if (saved != null && saved.size == 2 && saved[0] == fingerprint) return saved[1]
        val key = UUID.randomUUID().toString()
        val next = File(directory, "booking-request.next")
        next.writeText("$fingerprint\n$key")
        if (!next.renameTo(file)) throw IOException("Cannot retain booking request")
        return key
    }

    @Synchronized
    fun clearBookingRequest() {
        File(directory, "booking-request").delete()
    }
    fun read(key: String): Pair<String?, String>? {
        val body = File(directory, "$key.json").takeIf { it.isFile }?.readText() ?: return null
        return File(directory, "$key.etag").takeIf { it.isFile }?.readText() to body
    }

    fun write(key: String, etag: String?, body: String) {
        try {
            directory.mkdirs()
            val next = File(directory, "$key.json.next")
            next.writeText(body)
            next.renameTo(File(directory, "$key.json"))
            val tag = File(directory, "$key.etag")
            if (etag != null) tag.writeText(etag) else tag.delete()
        } catch (ignored: IOException) {
        }
    }
}

// Reads answers with fields this version does not know, and leaves out absent optional fields when writing, as each
// generated document's own Json does.
val shopJson = Json { ignoreUnknownKeys = true; encodeDefaults = false }

// The shop API v1 under the shop's address. Every request names the language the texts come back in.
class ShopClient(
    val address: String,
    private val transport: ShopTransport = ConnectionTransport(),
    private val cache: ResponseCache? = null,
    language: String,
) {
    private val requestKeys = mutableMapOf<String, String>()

    fun clearBookingRequest() {
        cache?.clearBookingRequest()
        synchronized(requestKeys) { requestKeys.clear() }
    }
    @Volatile
    var language: String = language

    fun url(route: Route, path: Map<String, String> = emptyMap(), query: Map<String, String> = emptyMap()): String {
        var filled = route.path
        for ((name, value) in path) filled = filled.replace("{$name}", encode(value))
        val search = query.toSortedMap().entries.joinToString("&") { "${encode(it.key)}=${encode(it.value)}" }
        return address.trimEnd('/') + "/api/v1" + filled + if (search.isEmpty()) "" else "?$search"
    }

    // A staff route's request carries the session's bearer token.
    suspend fun <T> get(route: Route, answer: KSerializer<T>, path: Map<String, String> = emptyMap(), query: Map<String, String> = emptyMap(),
                        bearer: String? = null): Fetched<T> =
        answer(ShopRequest(route.method, url(route, path, mapOf("language" to language) + query), headers(bearer)), answer)

    suspend fun <B, T> send(route: Route, body: B, bodySerializer: KSerializer<B>, answer: KSerializer<T>, path: Map<String, String> = emptyMap(),
                            bearer: String? = null): Fetched<T> {
        val bytes = shopJson.encodeToString(bodySerializer, body).toByteArray()
        val booking = route.method == "POST" && route.path == "/bookings"
        val requestHeaders = headers(bearer) + ("Content-Type" to "application/json") + if (booking) {
            val fingerprint = MessageDigest.getInstance("SHA-256").digest(address.toByteArray() + bytes).joinToString("") { "%02x".format(it) }
            val key = cache?.bookingKey(fingerprint) ?: synchronized(requestKeys) { requestKeys.getOrPut(fingerprint) { UUID.randomUUID().toString() } }
            mapOf("Idempotency-Key" to key)
        } else emptyMap()
        try {
            return answer(ShopRequest(route.method, url(route, path), requestHeaders, bytes), answer)
        } catch (error: ShopError.Refused) {
            if (booking && error.status < 500) clearBookingRequest()
            throw error
        }
    }

    private fun headers(bearer: String?): Map<String, String> = ACCEPT + (bearer?.let { mapOf("Authorization" to "Bearer $it") } ?: emptyMap())

    // A GET whose answer is kept on the device: sent with the kept copy's ETag, so the shop answers 304 when nothing changed,
    // and the kept copy stands in when the shop cannot be reached.
    suspend fun <T> cached(route: Route, answer: KSerializer<T>, key: String, query: Map<String, String> = emptyMap()): Fetched<T> {
        val kept = cache?.read(key)
        val headers = ACCEPT + (kept?.first?.let { mapOf("If-None-Match" to it) } ?: emptyMap())
        val response = try {
            transport.send(ShopRequest(route.method, url(route, query = mapOf("language" to language) + query), headers))
        } catch (error: Throwable) {
            val shown = ShopError.from(error)
            val value = kept?.let { runCatching { shopJson.decodeFromString(answer, it.second) }.getOrNull() } ?: throw shown
            return Fetched(value, kept.second, offline = true)
        }
        if (response.status == HttpURLConnection.HTTP_NOT_MODIFIED && kept != null) return Fetched(decode(answer, kept.second), kept.second)
        val fetched = check(response, answer)
        cache?.write(key, response.headers["etag"], fetched.text)
        return fetched
    }

    private suspend fun <T> answer(request: ShopRequest, answer: KSerializer<T>): Fetched<T> {
        val response = try {
            transport.send(request)
        } catch (error: Throwable) {
            throw ShopError.from(error)
        }
        return check(response, answer)
    }

    // Every document's refusal has one shape; a code the document does not name is kept as it came.
    private fun <T> check(response: ShopResponse, answer: KSerializer<T>): Fetched<T> {
        val text = response.body.toString(Charsets.UTF_8)
        if (response.status !in 200..299) {
            val error = runCatching { (shopJson.parseToJsonElement(text) as JsonObject)["error"] as JsonObject }.getOrNull()
            val code = error?.get("code")?.jsonPrimitive?.contentOrNull
            val message = error?.get("message")?.jsonPrimitive?.contentOrNull
            if (code != null && message != null) throw ShopError.Refused(response.status, code, message, response.headers["retry-after"]?.trim()?.toLongOrNull())
            throw ShopError.Unreadable()
        }
        return Fetched(decode(answer, text), text)
    }

    private fun <T> decode(answer: KSerializer<T>, text: String): T = try {
        shopJson.decodeFromString(answer, text)
    } catch (error: IllegalArgumentException) {
        throw ShopError.Unreadable()
    }

    private companion object {
        val ACCEPT = mapOf("Accept" to "application/json")

        fun encode(value: String): String = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
    }
}
