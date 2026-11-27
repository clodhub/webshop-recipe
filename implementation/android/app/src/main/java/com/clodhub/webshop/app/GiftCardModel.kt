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
import com.clodhub.webshop.api.giftcards.PaymentSimulated
import com.clodhub.webshop.api.giftcards.Person
import com.clodhub.webshop.api.giftcards.PriceOption
import com.clodhub.webshop.api.giftcards.Purchase
import com.clodhub.webshop.api.giftcards.PurchaseCreated
import com.clodhub.webshop.api.giftcards.PurchaseReference
import com.clodhub.webshop.api.giftcards.PurchaseRequest
import com.clodhub.webshop.api.giftcards.PurchaseStatus
import com.clodhub.webshop.api.shop.Shop

// Buying a gift card: an amount the shop suggests or a service, then the buyer and the recipient, the buyer's email address
// confirmed, then the payment on the provider's page in the browser. The paid cards go into the wallet.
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

    var openPage: (String) -> Unit = {}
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
    var paymentPage by mutableStateOf<String?>(null)
    var cards by mutableStateOf<List<GiftCard>>(emptyList())
    var busy by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)

    val peopleComplete: Boolean get() = listOf(buyerName, buyerEmail, recipientName, recipientEmail).all { it.isNotBlank() }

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

    // The buyer's address must be confirmed before the purchase.
    suspend fun next() {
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
            val request = PurchaseRequest(
                language = client.language, gift = choice.gift, buyer = Person(buyerName.trim(), buyerEmail.trim()),
                recipient = Person(recipientName.trim(), recipientEmail.trim()), message = message.trim().ifEmpty { null },
                payment = PaymentChoice.Checkout, verificationToken = verification.token,
            )
            val created = client.send(GiftCardsHTTP.Operation.GIFT_CARD_PURCHASE.route, request, PurchaseRequest.serializer(), PurchaseCreated.serializer()).value
            purchase = created.purchase
            failure = null
            read()
            val page = when (val payment = created.payment) {
                is PaymentCheckout -> payment.url
                is PaymentSimulated -> shop.simulatedPaymentPage(payment.id)
                else -> null
            }
            if (page == null) {
                failure = AppText.commonFailed
                return
            }
            paymentPage = page
            step = Step.PAYING
            openPage(page)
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

    fun openPaymentPageAgain() {
        paymentPage?.let(openPage)
    }

    // Back from the browser, or "I have paid": once the purchase is paid its cards are in the wallet.
    suspend fun checkPayment(asked: Boolean = false) {
        if (step != Step.PAYING) return
        busy = true
        try {
            val fetched = read() ?: return
            when (fetched.status) {
                PurchaseStatus.Paid -> {
                    cards = fetched.cards
                    notice = null
                    step = Step.DONE
                }
                PurchaseStatus.Expired -> failure = AppText.paymentExpired
                else -> notice = if (asked) AppText.paymentNotYet else null
            }
        } finally {
            busy = false
        }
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
