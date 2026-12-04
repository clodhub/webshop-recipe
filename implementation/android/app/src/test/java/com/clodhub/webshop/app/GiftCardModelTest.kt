package com.clodhub.webshop.app

import com.clodhub.webshop.api.giftcards.GiftItemChoice
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GiftCardModelTest : ShopTest() {
    // Other ways to pay: the payment page, in a Custom Tab.
    @Test
    fun aGiftCardIsPaidOnThePaymentPageAndLandsInTheWallet(): Unit = runBlocking {
        val opened = mutableListOf<String>()
        val model = GiftCardModel(shop, client, wallet)
        model.openPage = { opened.add(it) }
        model.verification.now = { now }
        transport.queue("gift-cards/gift-card-options.en")
        model.load()
        val fifty = model.options!!.amounts.first()
        assertEquals("€50", fifty.text)
        model.choose(GiftCardModel.Choice.Amount(fifty))
        assertEquals(GiftCardModel.Step.PEOPLE, model.step)
        assertEquals("€50", model.choice?.price)

        model.next()
        assertEquals(AppText.commonFillIn, model.failure)
        model.buyerName = "Alex Buyer"
        model.buyerEmail = "BUYER@EXAMPLE.COM"
        model.recipientName = "Jo Recipient"
        model.recipientEmail = "recipient@example.com"
        model.message = "Enjoy"
        model.next(PayWay.PAGE)
        assertEquals("the buyer's address is confirmed before the purchase", GiftCardModel.Step.VERIFY, model.step)

        transport.queue("email-verification/verification-send.sent", "email-verification/verification-confirm.confirmed",
            "gift-cards/gift-card-purchase.amount", "gift-cards/gift-card-purchase-get.pending")
        model.verification.send()
        model.verification.code = "K7QM4X"
        assertTrue(model.verification.confirm())
        model.verified()
        assertNull(model.failure)
        assertEquals(GiftCardModel.Step.PAYING, model.step)
        assertEquals(listOf("https://www.example.com/simulated-checkout?id=cs_sim_000000000000000000000001"), opened)
        val sent = transport.body(3)
        assertEquals("amount", sent["gift"]?.jsonObject?.get("kind")?.jsonPrimitive?.content)
        assertEquals(5000, sent["gift"]?.jsonObject?.get("amount")?.jsonPrimitive?.int)
        assertEquals("checkout", sent["payment"]?.jsonPrimitive?.content)
        assertEquals("buyer@example.com", sent["buyer"]?.jsonObject?.get("email")?.jsonPrimitive?.content)
        assertEquals("YnV5ZXJAZXhhbXBsZS5jb20.1795601800.VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV1", sent["verificationToken"]?.jsonPrimitive?.content)
        assertEquals(com.clodhub.webshop.api.giftcards.PurchaseStatus.Pending, wallet.purchases.first().purchase.status)

        transport.queue("gift-cards/gift-card-purchase-get.paid")
        model.checkPayment()
        assertEquals(GiftCardModel.Step.DONE, model.step)
        assertEquals(listOf("TEST-CODE-ABAB"), model.cards.map { it.code })
        assertEquals("€50", wallet.cards.first().card.balance?.text)
        assertEquals(0, transport.pending)
    }

    @Test
    fun aServiceCanBeGiven(): Unit = runBlocking {
        val model = GiftCardModel(shop, client, wallet)
        transport.queue("gift-cards/gift-card-options.en")
        model.load()
        val item = model.options!!.items.first()
        val option = item.options.first()
        model.choose(GiftCardModel.Choice.Item(item.itemSlug, item.title, option))
        assertEquals(option.price.text, model.choice?.price)
        val gift = model.choice?.gift as GiftItemChoice
        assertEquals(item.itemSlug, gift.itemSlug)
        assertEquals(option.minutes, gift.minutes)
    }
}
