package com.clodhub.webshop.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.webshop.api.shop.Shop
import com.clodhub.webshop.api.shopcatalogue.CatalogueItem
import com.clodhub.webshop.api.shopcatalogue.Category
import com.clodhub.webshop.api.shopcatalogue.ItemSection
import com.clodhub.webshop.api.shopcatalogue.PriceOption
import kotlinx.coroutines.launch

// The categories, then a category's items, then an item with its lengths, prices and sections.
@Composable
fun CatalogueTab(model: AppModel, shop: Shop, catalogue: CatalogueModel, wallet: WalletModel) {
    val back: () -> Unit = { model.opened.removeAt(model.opened.lastIndex) }
    BackHandler(enabled = model.opened.isNotEmpty()) { back() }
    when (val route = model.opened.lastOrNull()) {
        null -> CatalogueScreen(model, catalogue)
        is CatalogueRoute.Category -> catalogue.catalogue?.categories?.firstOrNull { it.slug == route.slug }?.let { CategoryScreen(model, it, back) }
        is CatalogueRoute.Item -> catalogue.item(route.slug)?.let { item ->
            ItemScreen(item, shop, back) { option ->
                model.client?.let { model.booking = BookingModel(item, option, shop, it, wallet) }
            }
        }
    }
}

@Composable
private fun CatalogueScreen(model: AppModel, catalogue: CatalogueModel) {
    val scope = rememberCoroutineScope()
    LaunchedEffect(catalogue) { if (catalogue.catalogue == null) catalogue.load() }
    Screen(AppText.tabsServices) {
        if (catalogue.offline) Notice(AppText.commonOffline, Color.statusWarning)
        val answer = catalogue.catalogue
        val failure = catalogue.failure
        when {
            answer != null -> {
                if (answer.categories.isEmpty()) BodyText(AppText.catalogueEmpty, colour = Color.textMuted)
                for (category in answer.categories) {
                    ShopCard(Modifier.testTag("category-${category.slug}").semantics(mergeDescendants = true) {}, onClick = { model.opened.add(CatalogueRoute.Category(category.slug)) }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (category.image != null) {
                                Picture(category.image, 64.dp, Modifier.size(64.dp))
                                Spacer(Modifier.width(12.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Heading(category.name, step = ThemeTypeStepName.label)
                                category.minPrice?.let { MutedText(AppText.catalogueFrom(it.text)) }
                            }
                            Icon(painterResource(R.drawable.ic_chevron), contentDescription = null, tint = Color.textMuted)
                        }
                    }
                }
            }
            failure != null -> FailureView(failure) { scope.launch { catalogue.load() } }
            else -> LoadingView()
        }
    }
}

@Composable
private fun CategoryScreen(model: AppModel, category: Category, back: () -> Unit) {
    Screen(category.name, onBack = back) {
        for (item in category.items) {
            ShopCard(Modifier.testTag("item-${item.slug}").semantics(mergeDescendants = true) {}, onClick = { model.opened.add(CatalogueRoute.Item(item.slug)) }) {
                Picture(item.image, 140.dp)
                Heading(item.title, step = ThemeTypeStepName.label)
                Text(item.summary, color = Color.textSecondary, style = ThemeTypeStepName.body.style(), maxLines = 3, overflow = TextOverflow.Ellipsis)
                item.options.firstOrNull()?.let { BodyText(AppText.catalogueFrom(it.price.text), colour = Color.actionPrimary) }
            }
        }
    }
}

@Composable
private fun ItemScreen(item: CatalogueItem, shop: Shop, back: () -> Unit, book: (PriceOption) -> Unit) {
    Screen(item.title, onBack = back) {
        Picture(item.image, 200.dp)
        Heading(item.title, step = ThemeTypeStepName.title)
        BodyText(item.summary, colour = Color.textSecondary)
        if (item.atHome && shop.features.homeVisits) MutedText(AppText.catalogueAtHome)
        if (item.asGift && shop.features.giftCards) MutedText(AppText.catalogueAsGift)
        ShopCard {
            Heading(AppText.cataloguePrices, step = ThemeTypeStepName.label)
            for (option in item.options) {
                Column(Modifier.padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    AmountRow(option.label, option.price.text)
                    val minutes = option.minutes
                    if (shop.features.booking && minutes != null) {
                        PrimaryButton(AppText.catalogueBookOption(option.label), Modifier.testTag("book-$minutes")) { book(option) }
                    }
                }
            }
        }
        for (section in item.sections) Section(section)
    }
}

@Composable
private fun Section(section: ItemSection) {
    ShopCard {
        Heading(section.heading, step = ThemeTypeStepName.label)
        for (paragraph in section.paragraphs) BodyText(paragraph, colour = Color.textSecondary)
        for (line in section.bullets) BodyText("\u2022 $line", colour = Color.textSecondary)
    }
}
