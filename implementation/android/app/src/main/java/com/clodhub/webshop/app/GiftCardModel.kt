package com.clodhub.webshop.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.clodhub.webshop.api.giftcards.ErrorCode
import com.clodhub.webshop.api.giftcards.GiftAmount
import com.clodhub.webshop.api.giftcards.GiftCard
import com.clodhub.webshop.api.giftcards.GiftCardOptions
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.giftcards.GiftChoice
import com.clodhub.webshop.api.giftcards.GiftItemChoice
import com.clodhub.webshop.api.giftcards.Money
import com.clodhub.webshop.api.giftcards.PaymentCheckout
import com.clodhub.webshop.api.giftcards.PaymentChoice
import com.clodhub.webshop.api.giftcards.PaymentSheet
import com.clodhub.webshop.api.giftcards.PaymentSimulated
import com.clodhub.webshop.api.giftcards.Person
import com.clodhub.webshop.api.giftcards.PriceOption
import com.clodhub.webshop.api.giftcards.Purchase
import com.clodhub.webshop.api.giftcards.PurchaseCreated
import com.clodhub.webshop.api.giftcards.PurchaseReference
import com.clodhub.webshop.api.giftcards.PurchaseRequest
import com.clodhub.webshop.api.giftcards.PurchaseStatus
import com.clodhub.webshop.api.payments.PaymentsHTTP
import com.clodhub.webshop.api.payments.SimulateAction
import com.clodhub.webshop.api.payments.SimulateRequest
import com.clodhub.webshop.api.payments.SimulateResult
import com.clodhub.webshop.api.shop.Shop
import kotlinx.coroutines.delay

// Buying a gift card: an amount the shop suggests or a service, then the buyer and the recipient, the buyer's email address
// confirmed, then the payment with a card in the payment sheet or on the payment page. The paid cards go into the wallet.
class GiftCardModel(val shop: Shop, private val client: ShopClient, private val wallet: WalletModel) {
    enum class Step { CHOOSE, PEOPLE, VERIFY, PAYING, DONE }

    sealed interface Choice {
        val price: String
        val gift: GiftChoice

        data class Amount(val money: Money) : Choice {
            override val price: String get() = money.text
            override val gift: GiftChoice get() = GiftAmount(money.amount)
        }

        data class Item(val itemSlug: String, val title: String, val option: PriceOption) : Choice {
            override val price: String get() = option.price.text
            override val gift: GiftChoice get() = GiftItemChoice(itemSlug, option.minutes)
        }
    }

    // Opens a payment page in a Custom Tab over the app.
    var openPage: (String) -> Unit = {}
    // Shows the payment sheet; how it ended comes back through sheetFinished.
    var presentSheet: (SheetRequest) -> Unit = {}
    // The wait between two readings of the purchase while the shop confirms a payment.
    var pause: suspend (Long) -> Unit = { delay(it) }
    val verification = EmailVerificationModel(client)

    var step by mutableStateOf(Step.CHOOSE)
    var options by mutableStateOf<GiftCardOptions?>(null)
    var choice by mutableStateOf<Choice?>(null)
    var buyerName by mutableStateOf("")
    var buyerEmail by mutableStateOf("")
    var recipientName by mutableStateOf("")
    var recipientEmail by mutableStateOf("")
    var message by mutableStateOf("")
    var purchase by mutableStateOf<PurchaseReference?>(null)
    var way by mutableStateOf(PayWay.SHEET)
    var paying by mutableStateOf<Paying?>(null)
    // The simulated sheet is showing.
    var simulatedOpen by mutableStateOf(false)
    // The sheet took the payment; the shop is issuing the cards.
    var confirming by mutableStateOf(false)
    var cards by mutableStateOf<List<GiftCard>>(emptyList())
    var busy by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)

    val peopleComplete: Boolean get() = listOf(buyerName, buyerEmail, recipientName, recipientEmail).all { it.isNotBlank() }

    // A card in the app's payment sheet while the shop offers it and the app has the payments slot's sheet; otherwise, and
    // for other ways to pay, the payment page.
    val sheetOffered: Boolean get() = shop.payment.sheet && Payments.AVAILABLE

    suspend fun load() {
        busy = true
        try {
            options = client.get(GiftCardsHTTP.Operation.GIFT_CARD_OPTIONS.route, GiftCardOptions.serializer()).value
            failure = null
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        } finally {
            busy = false
        }
    }

    fun choose(choice: Choice) {
        this.choice = choice
        failure = null
        step = Step.PEOPLE
    }

    // The buyer's address must be confirmed before the purchase, paid as the customer chose.
    suspend fun next(way: PayWay = if (sheetOffered) PayWay.SHEET else PayWay.PAGE) {
        this.way = way
        if (!peopleComplete) {
            failure = AppText.commonFillIn
            return
        }
        if (verification.confirmed(buyerEmail)) {
            buy()
        } else {
            verification.email = buyerEmail
            failure = null
            step = Step.VERIFY
        }
    }

    suspend fun verified() {
        buyerEmail = verification.sentTo ?: buyerEmail
        buy()
    }

    suspend fun buy() {
        val choice = choice ?: return
        busy = true
        try {
            val sheet = way == PayWay.SHEET && sheetOffered
            val request = PurchaseRequest(
                language = client.language, gift = choice.gift, buyer = Person(buyerName.trim(), buyerEmail.trim()),
                recipient = Person(recipientName.trim(), recipientEmail.trim()), message = message.trim().ifEmpty { null },
                payment = if (sheet) PaymentChoice.Sheet else PaymentChoice.Checkout, sheetApiVersion = if (sheet) Payments.API_VERSION else null,
                verificationToken = verification.token,
            )
            val created = client.send(GiftCardsHTTP.Operation.GIFT_CARD_PURCHASE.route, request, PurchaseRequest.serializer(), PurchaseCreated.serializer()).value
            purchase = created.purchase
            failure = null
            read()
            val payment = when (val payment = created.payment) {
                is PaymentCheckout -> Paying.Page(payment.url)
                is PaymentSheet -> Paying.Sheet(SheetRequest(shop.payment.publishableKey ?: "", payment.clientSecret, payment.customer, payment.ephemeralKey,
                    shop.name, buyerName.trim(), buyerEmail.trim()))
                is PaymentSimulated -> if (sheet) Paying.Simulated(payment.id, choice.price) else Paying.Page(shop.simulatedPaymentPage(payment.id))
                else -> null
            }
            if (payment == null) {
                failure = AppText.commonFailed
                return
            }
            paying = payment
            step = Step.PAYING
            pay()
        } catch (error: Exception) {
            val refusal = ShopError.from(error)
            if (refusal.code == ErrorCode.EmailNotVerified.value) {
                verification.email = buyerEmail
                step = Step.VERIFY
            } else {
                step = Step.PEOPLE
            }
            failure = refusal.message
        } finally {
            busy = false
        }
    }

    // Shows the sheet, the simulated sheet or the payment page: first, and again after the customer closed it unpaid.
    fun pay() {
        failure = null
        notice = null
        when (val payment = paying) {
            is Paying.Sheet -> presentSheet(payment.request)
            is Paying.Simulated -> simulatedOpen = true
            is Paying.Page -> openPage(payment.address)
            null -> {}
        }
    }

    // The simulated sheet's payment, which the shop takes as it takes the provider's event for a real one.
    suspend fun settleSimulated(): PayOutcome {
        val payment = paying as? Paying.Simulated ?: return PayOutcome.Cancelled
        return try {
            client.send(PaymentsHTTP.Operation.PAYMENT_SIMULATE.route, SimulateRequest(SimulateAction.Pay, client.language), SimulateRequest.serializer(),
                SimulateResult.serializer(), mapOf("id" to payment.id))
            PayOutcome.Completed
        } catch (error: Exception) {
            PayOutcome.Failed(ShopError.from(error).message)
        }
    }

    // How the sheet ended. Paid: the shop issues the cards once the payment's event reaches it. Closed: the customer can pay
    // again. Failed: the sheet could not take the payment; a simulated one says why.
    suspend fun sheetFinished(outcome: PayOutcome) {
        simulatedOpen = false
        when (outcome) {
            PayOutcome.Completed -> confirm()
            PayOutcome.Cancelled -> failure = null
            is PayOutcome.Failed -> failure = if (paying is Paying.Simulated && outcome.message.isNotEmpty()) outcome.message else AppText.commonFailed
        }
    }

    // Reads the purchase until its cards are issued, for a few seconds; then "I have paid" reads it again.
    private suspend fun confirm() {
        confirming = true
        try {
            for (attempt in 1..BookingModel.CONFIRMATION_READS) {
                val fetched = read() ?: return
                when (fetched.status) {
                    PurchaseStatus.Paid -> {
                        paid(fetched)
                        return
                    }
                    PurchaseStatus.Expired -> {
                        failure = AppText.paymentExpired
                        return
                    }
                    else -> if (attempt < BookingModel.CONFIRMATION_READS) pause(1000)
                }
            }
            notice = AppText.paymentNotYet
        } finally {
            confirming = false
        }
    }

    // Back from the browser or the sheet, or "I have paid": once the purchase is paid its cards are in the wallet.
    suspend fun checkPayment(asked: Boolean = false) {
        if (step != Step.PAYING || confirming) return
        busy = true
        try {
            val fetched = read() ?: return
            when (fetched.status) {
                PurchaseStatus.Paid -> paid(fetched)
                PurchaseStatus.Expired -> failure = AppText.paymentExpired
                else -> notice = if (asked) AppText.paymentNotYet else null
            }
        } finally {
            busy = false
        }
    }

    private fun paid(purchase: Purchase) {
        cards = purchase.cards
        notice = null
        step = Step.DONE
    }

    private suspend fun read(): Purchase? {
        val purchase = purchase ?: return null
        return try {
            val fetched = client.get(GiftCardsHTTP.Operation.GIFT_CARD_PURCHASE_GET.route, Purchase.serializer(), path = mapOf("id" to purchase.id),
                query = mapOf("token" to purchase.token))
            wallet.keepPurchase(fetched, purchase.token)
            fetched.value
        } catch (error: Exception) {
            failure = ShopError.from(error).message
            null
        }
    }
}
