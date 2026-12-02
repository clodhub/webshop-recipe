package com.clodhub.webshop.app

// How the customer pays: with a card in the app's payment sheet, or on the payment page in the browser (other ways to pay).
enum class PayWay { SHEET, PAGE }

// How a payment sheet ended. Completed means the customer paid; the shop confirms what was bought when the payment's event
// reaches it.
sealed interface PayOutcome {
    data object Completed : PayOutcome

    data object Cancelled : PayOutcome

    data class Failed(val message: String) : PayOutcome
}

// What the payment sheet shows: the shop API's sheet payment with GET /shop's publishable key, the shop's name and who pays.
data class SheetRequest(
    val publishableKey: String,
    val clientSecret: String,
    val customer: String,
    val ephemeralKey: String,
    val merchantName: String,
    val payerName: String,
    val payerEmail: String,
)

// The payment under way: the sheet, the simulated sheet of a shop that is not live (its payment's id and the amount it
// shows), or the payment page.
sealed interface Paying {
    data class Sheet(val request: SheetRequest) : Paying

    data class Simulated(val id: String, val amount: String) : Paying

    data class Page(val address: String) : Paying
}

// Shows the payment sheet; how it ended comes back to the model.
fun interface SheetPresenter {
    fun present(request: SheetRequest)
}
