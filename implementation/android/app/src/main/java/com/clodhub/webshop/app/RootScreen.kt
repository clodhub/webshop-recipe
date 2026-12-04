package com.clodhub.webshop.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.NavigationRailItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.clodhub.webshop.api.shop.Shop
import kotlinx.coroutines.launch

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun RootScreen(model: AppModel) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { if (model.shop == null) model.start() }
    // Back in front, maybe after paying in the browser.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { scope.launch { model.becameActive() } }
    val shop = model.shop
    Box(Modifier.fillMaxSize().background(Color.surfaceBase).semantics { testTagsAsResourceId = true }) {
        when {
            model.client == null -> Screen("") { Notice(AppText.commonNoAddress) }
            shop != null && model.walletModel != null && model.catalogue != null -> Tabs(model, shop, model.walletModel, model.catalogue)
            model.failure != null -> Screen("") { FailureView(model.failure ?: "") { scope.launch { model.start() } } }
            else -> LoadingView(Modifier.fillMaxSize())
        }
    }
}

private val AppTab.label: String
    get() = when (this) {
        AppTab.HOME -> AppText.tabsHome
        AppTab.SERVICES -> AppText.tabsServices
        AppTab.GIFT_CARDS -> AppText.tabsGiftCards
        AppTab.WALLET -> AppText.tabsWallet
        AppTab.SHOP -> AppText.tabsShop
    }

private val AppTab.icon: Int
    get() = when (this) {
        AppTab.HOME -> R.drawable.ic_tab_home
        AppTab.SERVICES -> R.drawable.ic_tab_services
        AppTab.GIFT_CARDS -> R.drawable.ic_tab_gifts
        AppTab.WALLET -> R.drawable.ic_tab_wallet
        AppTab.SHOP -> R.drawable.ic_tab_shop
    }

// The five tabs: at the foot of a phone's screen, down the side of a tablet's. A booking, a wallet import or staff mode covers
// them, and TalkBack and touches then reach only what covers them.
@Composable
private fun Tabs(model: AppModel, shop: Shop, wallet: WalletModel, catalogue: CatalogueModel) {
    val wide = LocalConfiguration.current.screenWidthDp >= 600
    // With the system's largest text sizes the five labels no longer fit a phone's tab bar: only the chosen tab shows its label,
    // and every icon names its tab to TalkBack.
    val crowded = !wide && LocalDensity.current.fontScale > 1.3f
    val tabs = AppTab.entries.filter { it != AppTab.GIFT_CARDS || shop.features.giftCards }
    BackHandler(enabled = model.tab != AppTab.HOME && !(model.tab == AppTab.SERVICES && model.opened.isNotEmpty())) { model.tab = AppTab.HOME }
    val covered = model.booking != null || model.importing != null || (model.staffOpen && model.staff != null)
    Row(Modifier.fillMaxSize().then(if (covered) Modifier.clearAndSetSemantics {} else Modifier)) {
        if (wide) {
            NavigationRail(containerColor = Color.surfaceDefault, windowInsets = WindowInsets.safeDrawing.only(WindowInsetsSides.Start + WindowInsetsSides.Vertical)) {
                for (tab in tabs) {
                    NavigationRailItem(
                        selected = model.tab == tab, onClick = { model.tab = tab },
                        icon = { Icon(painterResource(tab.icon), contentDescription = null) },
                        label = { Text(tab.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                        colors = NavigationRailItemDefaults.colors(selectedIconColor = Color.actionPrimary, selectedTextColor = Color.actionPrimary, indicatorColor = Color.surfaceRaised,
                            unselectedIconColor = Color.textMuted, unselectedTextColor = Color.textMuted),
                        modifier = Modifier.testTag("tab-${tab.tag}"),
                    )
                }
            }
        }
        Column(Modifier.weight(1f).fillMaxHeight()) {
            Box(Modifier.weight(1f).then(if (wide) Modifier.navigationBarsPadding() else Modifier)) {
                when (model.tab) {
                    AppTab.HOME -> HomeScreen(model, shop, wallet)
                    AppTab.SERVICES -> CatalogueTab(model, shop, catalogue, wallet)
                    AppTab.GIFT_CARDS -> GiftCardTab(model, shop)
                    AppTab.WALLET -> WalletScreen(model, shop, wallet)
                    AppTab.SHOP -> ShopScreen(model, shop)
                }
            }
            if (!wide) {
                NavigationBar(containerColor = Color.surfaceDefault) {
                    for (tab in tabs) {
                        val selected = model.tab == tab
                        NavigationBarItem(
                            selected = selected, onClick = { model.tab = tab }, alwaysShowLabel = !crowded,
                            icon = { Icon(painterResource(tab.icon), contentDescription = if (crowded && !selected) tab.label else null) },
                            label = { Text(tab.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            colors = NavigationBarItemDefaults.colors(selectedIconColor = Color.actionPrimary, selectedTextColor = Color.actionPrimary, indicatorColor = Color.surfaceRaised,
                                unselectedIconColor = Color.textMuted, unselectedTextColor = Color.textMuted),
                            modifier = Modifier.testTag("tab-${tab.tag}"),
                        )
                    }
                }
            }
        }
    }
    model.booking?.let { booking -> Layer { BookingFlow(booking, wide) { model.booking = null } } }
    model.importing?.let { verification -> Layer { ImportScreen(wallet, verification) { model.importing = null } } }
    if (model.staffOpen) model.staff?.let { staff -> Layer { StaffScreen(staff, shop) { model.staffOpen = false } } }
}

// A screen over the tabs that takes every touch, including those on its empty parts.
@Composable
private fun Layer(content: @Composable () -> Unit) {
    Box(Modifier.fillMaxSize().pointerInput(Unit) {}) { content() }
}
