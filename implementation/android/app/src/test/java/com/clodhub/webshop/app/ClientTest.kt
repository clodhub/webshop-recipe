package com.clodhub.webshop.app

import com.clodhub.webshop.api.shopcatalogue.Catalogue
import com.clodhub.webshop.api.shopcatalogue.PriceOption
import java.net.URI
import java.nio.file.Files
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ClientTest : ShopTest() {
    @Test
    fun theShopAnswersInItsLanguageAndTheAppFollows(): Unit = runBlocking {
        transport.queue("shop/shop-get.en", "shop-catalogue/catalogue-get.es", "promotions/promotions-list.active")
        val model = AppModel(client, wallet.wallet, reminders, StaffVault.memory())
        client.language = "it"
        model.start()
        assertEquals("Example Shop", model.shop?.name)
        assertEquals("the shop has no Italian, so it answers in its default language", "en", client.language)
        assertEquals("en", Texts.language)
        assertEquals(listOf("example-category-1", "example-category-2", "example-category-3"), model.catalogue?.catalogue?.categories?.map { it.slug })
        assertEquals("Cinco sesiones", model.promotions.first().title)
        assertEquals("language=it", URI(transport.requests.first().url).rawQuery)
        assertEquals(0, transport.pending)
    }

    @Test
    fun theCatalogueKeptOnTheDeviceServesA304AndBrowsingOffline(): Unit = runBlocking {
        val directory = Files.createTempDirectory("shop-answers").toFile()
        try {
            val cached = ShopClient(client.address, transport, ResponseCache(directory), language = "es")
            val first = FixtureTransport.answer("shop-catalogue/catalogue-get.es")
            transport.queue(FixtureTransport.Answer(first.method, first.path, first.status, first.body, mapOf("ETag" to "\"v1\"")))
            val model = CatalogueModel(cached)
            model.load()
            assertEquals("Categoría de ejemplo 1", model.catalogue?.categories?.first()?.name)
            assertFalse(model.offline)

            transport.queue(FixtureTransport.Answer("GET", "/catalogue", 304, ByteArray(0)))
            model.load()
            assertEquals("\"v1\"", transport.requests.last().headers["If-None-Match"])
            assertEquals(3, model.catalogue?.categories?.size)
            assertFalse(model.offline)

            val away = CatalogueModel(ShopClient(client.address, FixtureTransport(), ResponseCache(directory), language = "es"))
            away.load()
            assertTrue("with no connection the kept answer is shown", away.offline)
            assertEquals(model.catalogue?.categories?.first()?.items?.first()?.title, away.catalogue?.categories?.first()?.items?.first()?.title)
            assertNull(away.failure)
        } finally {
            directory.deleteRecursively()
        }
    }

    @Test
    fun aRefusalShowsTheShopsOwnMessage(): Unit = runBlocking {
        transport.queue("reservations/availability-get.invalid-duration")
        val catalogue = FixtureTransport.value("shop-catalogue/catalogue-get.es", Catalogue.serializer())
        val item = catalogue.categories[2].items[0]
        val booking = BookingModel(item, PriceOption("5 minutes", 5, item.options[0].price), shop, client, wallet)
        booking.chooseDay("2027-03-01")
        assertEquals("This booking is too short or too long to book online. Please change the services.", booking.failure)
        assertEquals(BookingModel.Step.DAY, booking.step)
    }

    @Test
    fun textsFollowTheShopsLanguageWithTheirPlaceholdersInPlace() {
        Texts.language = "es"
        assertEquals("Pagar 45,00 €", AppText.bookingPay("45,00 €"))
        assertEquals("10 % de descuento", AppText.homePercentOff("10"))
        Texts.language = "de"
        assertEquals("45,00 € bezahlen", AppText.bookingPay("45,00 €"))
        assertEquals("Beispielleistung 1 am Montag, 1. März 2027 um 09:00.", AppText.bookingDoneText("Beispielleistung 1", "Montag, 1. März 2027", "09:00"))
        Texts.language = "en"
        assertEquals("10% off", AppText.homePercentOff("10"))
        assertEquals("Sessions left: 2 of 5", AppText.walletSessions("2", "5"))
        assertEquals("You are booked", AppText.bookingDoneTitle)
    }

    @Test
    fun theSimulatedPaymentPageIsTheShopsInTheCustomersLanguage() {
        assertEquals("https://www.example.com/simulated-checkout?id=cs_sim_1", shop.simulatedPaymentPage("cs_sim_1"))
        assertEquals("https://www.example.com/es/simulated-checkout?id=cs_sim_1", shop.copy(language = "es").simulatedPaymentPage("cs_sim_1"))
    }

    @Test
    fun aShopThatCannotBeReachedSaysSoInItsLanguage(): Unit = runBlocking {
        Texts.language = "fr"
        val model = AppModel(ShopClient(client.address, FixtureTransport(), language = "fr"), wallet.wallet, reminders, StaffVault.memory())
        model.start()
        assertNull(model.shop)
        assertEquals(AppText.commonNoConnection, model.failure)
        assertTrue(model.failure!!.isNotEmpty())
    }
}
