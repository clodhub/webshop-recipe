// Decodes every shop API fixture's request body and answer with the generated Kotlin types of its document, writes them
// again, and compares the JSON.
import com.clodhub.webshop.api.emailverification.EmailVerificationHTTP
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.memberpricing.MemberPricingHTTP
import com.clodhub.webshop.api.openinghours.OpeningHoursHTTP
import com.clodhub.webshop.api.payments.PaymentsHTTP
import com.clodhub.webshop.api.promotions.PromotionsHTTP
import com.clodhub.webshop.api.reservations.BookingCreated
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.reservations.Payment
import com.clodhub.webshop.api.reservations.ReservationsHTTP
import com.clodhub.webshop.api.shop.ShopHTTP
import com.clodhub.webshop.api.shopcatalogue.ShopCatalogueHTTP
import com.clodhub.webshop.api.staffaccess.StaffAccessHTTP
import java.io.File
import java.math.BigDecimal
import kotlin.system.exitProcess
import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class Types(val body: KSerializer<*>?, val answer: (Int) -> KSerializer<*>?)

// The generated types of each document, by the fixture folder's name.
val documents: Map<String, (String) -> Types?> = mapOf(
    "email-verification" to { id -> EmailVerificationHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "gift-cards" to { id -> GiftCardsHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "member-pricing" to { id -> MemberPricingHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "opening-hours" to { id -> OpeningHoursHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "payments" to { id -> PaymentsHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "promotions" to { id -> PromotionsHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "reservations" to { id -> ReservationsHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "shop" to { id -> ShopHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "shop-catalogue" to { id -> ShopCatalogueHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
    "staff-access" to { id -> StaffAccessHTTP.Operation.of(id)?.let { op -> Types(op.bodySerializer(), op::answerSerializer) } },
)

val json = ReservationsHTTP.json

@Suppress("UNCHECKED_CAST")
fun roundTrip(serializer: KSerializer<*>, element: JsonElement): JsonElement {
    val typed = serializer as KSerializer<Any?>
    return json.encodeToJsonElement(typed, json.decodeFromJsonElement(typed, element))
}

// The same JSON: equal objects, arrays and text, equal numbers, and booleans only equal to booleans.
fun same(a: JsonElement, b: JsonElement): Boolean = when {
    a is JsonObject && b is JsonObject -> a.keys == b.keys && a.all { (key, value) -> same(value, b.getValue(key)) }
    a is JsonArray && b is JsonArray -> a.size == b.size && a.indices.all { same(a[it], b[it]) }
    a is JsonNull || b is JsonNull -> a is JsonNull && b is JsonNull
    a is JsonPrimitive && b is JsonPrimitive -> when {
        a.isString || b.isString -> a.isString && b.isString && a.content == b.content
        a.booleanOrNull != null || b.booleanOrNull != null -> a.booleanOrNull == b.booleanOrNull
        else -> BigDecimal(a.content).compareTo(BigDecimal(b.content)) == 0
    }
    else -> false
}

fun check(serializer: KSerializer<*>, value: JsonElement, label: String): String? =
    try {
        if (same(value, roundTrip(serializer, value))) null else "$label: ${serializer.descriptor.serialName} writes back different JSON"
    } catch (error: Exception) {
        "$label: ${serializer.descriptor.serialName}: ${error.message}"
    }

fun main(arguments: Array<String>) {
    val root = File(arguments.firstOrNull() ?: "implementation/tests/fixtures/api/v1")
    val problems = mutableListOf<String>()
    var checked = 0
    for (folder in root.listFiles { file -> file.isDirectory && !file.name.startsWith(".") }.orEmpty().sortedBy { it.name }) {
        val types = documents[folder.name]
        if (types == null) {
            problems += "${folder.name}: no generated Kotlin types for this folder"
            continue
        }
        for (file in folder.listFiles { file -> file.name.endsWith(".json") }.orEmpty().sortedBy { it.name }) {
            val label = "${folder.name}/${file.name}"
            val operation = types(file.name.substringBefore('.'))
            if (operation == null) {
                problems += "$label: no operation ${file.name.substringBefore('.')}"
                continue
            }
            val fixture = json.parseToJsonElement(file.readText()).jsonObject
            val status = fixture.getValue("status").jsonPrimitive.int
            fixture.getValue("request").jsonObject["body"]?.let { body ->
                val serializer = operation.body
                if (serializer == null) problems += "$label: a body for an operation that takes none"
                else check(serializer, body, "$label body")?.let { problems += it } ?: checked++
            }
            val answer = fixture["answer"] ?: JsonNull
            val serializer = operation.answer(status)
            if (serializer != null) check(serializer, answer, "$label answer")?.let { problems += it } ?: checked++
            else if (answer !is JsonNull && !(answer is JsonPrimitive && answer.isString)) problems += "$label: a JSON answer for status $status, which has no type"
        }
    }

    // Values a later version adds are kept: an unknown status and an unknown kind are read and written back unchanged.
    val later = json.parseToJsonElement("""{"id":"b1","token":"t1","status":"archived","payment":{"kind":"voucher"}}""")
    val created = json.decodeFromJsonElement(BookingCreated.serializer(), later)
    if (created.status != BookingStatus.Unknown("archived") || created.payment != Payment.Unknown("voucher")) problems += "unknown values: not read as unknown"
    if (!same(later, json.encodeToJsonElement(BookingCreated.serializer(), created))) problems += "unknown values: not written back"

    problems.forEach { println("FAIL $it") }
    println("Kotlin: $checked bodies and answers decoded and written back, ${problems.size} problems")
    exitProcess(if (problems.isEmpty()) 0 else 1)
}
