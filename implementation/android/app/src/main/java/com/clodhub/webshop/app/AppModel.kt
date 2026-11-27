package com.clodhub.webshop.app

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import com.clodhub.wallet.CustomerWallet
import com.clodhub.wallet.EncryptedFileWalletStorage
import com.clodhub.webshop.api.promotions.Promotion
import com.clodhub.webshop.api.promotions.Promotions
import com.clodhub.webshop.api.promotions.PromotionsHTTP
import com.clodhub.webshop.api.shop.Shop
import com.clodhub.webshop.api.shop.ShopHTTP
import com.clodhub.webshop.api.shopcatalogue.Catalogue
import com.clodhub.webshop.api.shopcatalogue.CatalogueItem
import com.clodhub.webshop.api.shopcatalogue.ShopCatalogueHTTP
import java.io.File
import java.net.URLEncoder
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

enum class AppTab(val tag: String) { HOME("home"), SERVICES("services"), GIFT_CARDS("gift-cards"), WALLET("wallet"), SHOP("shop") }

sealed interface CatalogueRoute {
    data class Category(val slug: String) : CatalogueRoute

    data class Item(val slug: String) : CatalogueRoute
}

// The app's state: the shop as GET /shop describes it, the catalogue, the promotions on now, the wallet and staff mode, and
// where the customer is: the tab, the services they opened, a booking, a wallet import or staff mode in progress.
class AppModel(val client: ShopClient?, wallet: CustomerWallet, reminders: ReminderScheduling, staffVault: StaffVault) {
    val walletModel: WalletModel? = client?.let { WalletModel(wallet, it, reminders) }
    val catalogue: CatalogueModel? = client?.let { CatalogueModel(it) }
    val staff: StaffModel? = client?.let { StaffModel(it, staffVault) }
    var shop by mutableStateOf<Shop?>(null)
    var offline by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    var promotions by mutableStateOf<List<Promotion>>(emptyList())
    var tab by mutableStateOf(AppTab.HOME)
    val opened = mutableStateListOf<CatalogueRoute>()
    var booking by mutableStateOf<BookingModel?>(null)
    var importing by mutableStateOf<EmailVerificationModel?>(null)
    var giftCards by mutableStateOf<GiftCardModel?>(null)
    var staffOpen by mutableStateOf(false)

    init {
        staff?.hours?.reload = { loadShop() }
    }

    suspend fun start() {
        if (client == null) return
        loadShop()
        if (shop == null) return
        coroutineScope {
            launch { loadCatalogue() }
            launch { loadPromotions() }
            launch { refreshWallet() }
        }
    }

    suspend fun refreshWallet() {
        walletModel?.refresh()
    }

    // The shop answers in the language asked when it has it, else in its own default; the app's texts follow it.
    suspend fun loadShop() {
        val client = client ?: return
        try {
            val fetched = client.cached(ShopHTTP.Operation.SHOP_GET.route, Shop.serializer(), key = "shop-${client.language}")
            shop = fetched.value
            offline = fetched.offline
            failure = null
            client.language = fetched.value.language
            Texts.language = fetched.value.language
            walletModel?.shopName = fetched.value.name
            if (giftCards == null && walletModel != null) giftCards = GiftCardModel(fetched.value, client, walletModel)
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        }
    }

    suspend fun loadCatalogue() {
        catalogue?.load()
    }

    suspend fun loadPromotions() {
        val client = client ?: return
        if (shop?.features?.promotions != true) return
        promotions = try {
            client.get(PromotionsHTTP.Operation.PROMOTIONS_LIST.route, Promotions.serializer()).value.promotions
        } catch (error: Exception) {
            ShopError.from(error)
            promotions
        }
    }

    // A new purchase, after one is done, with the options the shop gave already.
    fun giftCardsAgain() {
        val done = giftCards ?: return
        giftCards = GiftCardModel(done.shop, client ?: return, walletModel ?: return).also { it.options = done.options }
    }

    // Back in front, maybe after paying in the browser: the shop and the wallet are read again.
    suspend fun becameActive() {
        if (shop == null) return
        loadShop()
        refreshWallet()
    }

    companion object {
        fun live(context: Context, reminders: ReminderScheduling): AppModel {
            val address = BuildConfig.SERVER_URL.takeIf { it.isNotBlank() }
            val client = address?.let { ShopClient(it, ConnectionTransport(), ResponseCache(File(context.filesDir, "shop-answers")), Texts.language) }
            return AppModel(client, CustomerWallet(EncryptedFileWalletStorage(context)), reminders, StaffVault.device(context))
        }
    }
}

// The catalogue, kept on the device with its ETag so it can be browsed offline.
class CatalogueModel(private val client: ShopClient) {
    var catalogue by mutableStateOf<Catalogue?>(null)
    var offline by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)

    suspend fun load() {
        try {
            val fetched = client.cached(ShopCatalogueHTTP.Operation.CATALOGUE_GET.route, Catalogue.serializer(), key = "catalogue-${client.language}")
            catalogue = fetched.value
            offline = fetched.offline
            failure = null
        } catch (error: Exception) {
            failure = ShopError.from(error).message
        }
    }

    fun item(slug: String): CatalogueItem? = catalogue?.categories?.asSequence()?.flatMap { it.items }?.firstOrNull { it.slug == slug }
}

// The shop's simulated payment page, which stands in for the provider's page while the shop is not live.
fun Shop.simulatedPaymentPage(id: String): String {
    val prefix = if (language == defaultLanguage) "" else "/$language"
    return "${siteAddress.trimEnd('/')}$prefix/simulated-checkout?id=${URLEncoder.encode(id, "UTF-8")}"
}

// The app's state across the activity's restarts (a turn of the screen): the model and the reminders.
class AppHolder : ViewModel() {
    var model: AppModel? = null
    var reminders: ReminderScheduler? = null
}
