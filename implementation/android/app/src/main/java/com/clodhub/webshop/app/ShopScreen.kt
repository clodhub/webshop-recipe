package com.clodhub.webshop.app

import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.clodhub.bookingcalendar.weekdayName
import com.clodhub.webshop.api.shop.OpeningDay
import com.clodhub.webshop.api.shop.Shop
import java.time.format.TextStyle

// The shop: what it is, its opening hours, its address with a map, how to reach it (details it left empty are left out), its
// legal pages, which open in the browser, and the way into staff mode.
@Composable
fun ShopScreen(model: AppModel, shop: Shop) {
    val context = LocalContext.current
    Screen(AppText.tabsShop) {
        Heading(shop.name, step = ShopTheme.Scale.h1)
        BodyText(shop.description, colour = ShopTheme.Colour.textSoft)
        ShopCard(Modifier.testTag("shop-hours")) {
            Heading(AppText.shopHours, step = ShopTheme.Scale.h4)
            OpeningHoursList(shop.openingHours.days)
        }
        shop.address?.text?.trim()?.takeIf { it.isNotEmpty() }?.let { address ->
            ShopCard {
                Heading(AppText.shopAddress, step = ShopTheme.Scale.h4)
                BodyText(address)
                SecondaryButton(AppText.shopOpenInMaps, Modifier.testTag("shop-maps")) { openMap(context, shop, address) }
            }
        }
        val contacts = contactLinks(shop)
        if (contacts.isNotEmpty()) {
            ShopCard {
                Heading(AppText.shopContact, step = ShopTheme.Scale.h4)
                for (contact in contacts) {
                    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).clickable(role = Role.Button) { openOutside(context, contact.address, contact.web) },
                        verticalAlignment = Alignment.CenterVertically) {
                        BodyText(contact.label, Modifier.weight(1f))
                        Spacer(Modifier.width(12.dp))
                        Text(contact.value, color = ShopTheme.Colour.accent, style = ShopTheme.Scale.body.style(), textAlign = TextAlign.End)
                    }
                }
            }
        }
        if (shop.legal.isNotEmpty()) {
            ShopCard {
                Heading(AppText.shopLegal, step = ShopTheme.Scale.h4)
                for (page in shop.legal) {
                    Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).clickable(role = Role.Button) { openOutside(context, page.url) }.testTag("shop-legal-${page.page}"),
                        verticalAlignment = Alignment.CenterVertically) {
                        BodyText(page.title, Modifier.weight(1f))
                        Icon(painterResource(R.drawable.ic_open), contentDescription = null, tint = ShopTheme.Colour.muted)
                    }
                }
            }
        }
        model.staff?.let { staff ->
            Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).clickable(role = Role.Button) { model.staffOpen = true }.testTag("shop-staff"),
                verticalAlignment = Alignment.CenterVertically) {
                Icon(painterResource(R.drawable.ic_staff), contentDescription = null, tint = ShopTheme.Colour.textSoft)
                Spacer(Modifier.width(12.dp))
                Text(if (staff.signedIn) AppText.staffDesk else AppText.staffEntry, Modifier.weight(1f), color = ShopTheme.Colour.textSoft,
                    style = ShopTheme.Scale.bodySmall.style())
                Icon(painterResource(R.drawable.ic_chevron), contentDescription = null, tint = ShopTheme.Colour.muted)
            }
        }
    }
}

// Opening hours day by day, from the device region's first weekday, each window's times as the device shows times.
@Composable
fun OpeningHoursList(days: List<OpeningDay>) {
    val first = Dates.firstWeekday
    for (day in days.sortedBy { (it.day - first + 7) % 7 }) {
        // The weekday keeps its width; the hours wrap between windows.
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
            BodyText(weekday(day.day))
            Spacer(Modifier.width(12.dp))
            Text(hours(day), Modifier.weight(1f), color = if (day.windows.isEmpty()) ShopTheme.Colour.muted else ShopTheme.Colour.textSoft,
                style = ShopTheme.Scale.body.style(), textAlign = TextAlign.End)
        }
    }
}

// A weekday as opening-hours numbers it (0 Sunday to 6 Saturday), in full in the shop's language.
private fun weekday(day: Int): String = weekdayName(day, Texts.locale, TextStyle.FULL_STANDALONE).replaceFirstChar { it.titlecase(Texts.locale) }

private fun hours(day: OpeningDay): String {
    if (day.windows.isEmpty()) return if (day.byAppointment) AppText.shopByAppointment else AppText.shopClosed
    // A window stays on one line (a word joiner after its dash); a day's windows wrap between them.
    return day.windows.joinToString(", ") { "${Dates.time(it.open)}\u2013\u2060${Dates.time(it.close)}" }
}

// The shop on the phone's maps app at its position (else its address), or on the web when no maps app is installed.
private fun openMap(context: android.content.Context, shop: Shop, address: String) {
    val position = shop.position
    val query = if (position != null) "${position.lat},${position.lng}(${shop.name})" else address
    if (!openOutside(context, "geo:0,0?q=${Uri.encode(query)}", browsable = false)) {
        val search = if (position != null) "${position.lat},${position.lng}" else address
        openOutside(context, "https://www.google.com/maps/search/?api=1&query=${Uri.encode(search)}")
    }
}

private class Contact(val label: String, val value: String, val address: String, val web: Boolean)

private fun contactLinks(shop: Shop): List<Contact> {
    fun present(value: String?) = value?.trim()?.ifEmpty { null }
    val links = mutableListOf<Contact>()
    present(shop.contact.email)?.let { links.add(Contact(AppText.shopEmail, it, "mailto:$it", false)) }
    present(shop.contact.phone)?.let { phone -> links.add(Contact(AppText.shopPhone, phone, "tel:${phone.filter { it.isDigit() || it == '+' }}", false)) }
    present(shop.contact.whatsapp)?.let { number -> links.add(Contact(AppText.shopWhatsapp, number, "https://wa.me/${number.filter { it.isDigit() }}", true)) }
    Uri.parse(shop.siteAddress).host?.let { links.add(Contact(AppText.shopWebsite, it, shop.siteAddress, true)) }
    return links
}
