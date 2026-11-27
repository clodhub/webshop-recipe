import SwiftUI

// The shop: what it is, its opening hours, its address with Maps, how to reach it (details it left empty are left out), and its
// legal pages, which open in the system browser.
struct ShopScreen: View {
    let shop: ShopHTTP.Shop
    @Environment(\.openURL) private var openURL

    var body: some View {
        Column {
            Text(shop.name).heading(ShopTheme.Scale.h1)
            Text(shop.description).bodyText(ShopTheme.Colour.textSoft)
            Card {
                Text(AppText.shopHours).heading(ShopTheme.Scale.h4)
                ForEach(orderedDays, id: \.day) { day in
                    HStack(alignment: .firstTextBaseline) {
                        Text(weekday(day.day)).bodyText()
                        Spacer(minLength: 12)
                        Text(hours(day)).bodyText(day.windows.isEmpty ? ShopTheme.Colour.muted : ShopTheme.Colour.textSoft).multilineTextAlignment(.trailing)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .accessibilityIdentifier("shop-hours")
            if let address = shop.address, !address.text.isEmpty {
                Card {
                    Text(AppText.shopAddress).heading(ShopTheme.Scale.h4)
                    Text(address.text).bodyText().textSelection(.enabled)
                    if let maps = mapsAddress(address.text) {
                        Button { openURL(maps) } label: { Label(AppText.shopOpenInMaps, systemImage: "map") }
                            .buttonStyle(SecondaryButtonStyle())
                            .accessibilityIdentifier("shop-maps")
                    }
                }
            }
            let contacts = contactLinks
            if !contacts.isEmpty {
                Card {
                    Text(AppText.shopContact).heading(ShopTheme.Scale.h4)
                    ForEach(contacts, id: \.label) { contact in
                        Button { openURL(contact.url) } label: {
                            HStack {
                                Label(contact.label, systemImage: contact.symbol).foregroundStyle(ShopTheme.Colour.text)
                                Spacer(minLength: 12)
                                Text(contact.value).foregroundStyle(ShopTheme.Colour.accent).multilineTextAlignment(.trailing)
                            }
                            .font(.shop(ShopTheme.Scale.body))
                            .frame(minHeight: 44)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            if !shop.legal.isEmpty {
                Card {
                    Text(AppText.shopLegal).heading(ShopTheme.Scale.h4)
                    ForEach(shop.legal, id: \.page) { page in
                        if let url = URL(string: page.url) {
                            Button { openURL(url) } label: {
                                HStack {
                                    Text(page.title).bodyText()
                                    Spacer()
                                    Image(systemName: "arrow.up.right.square").foregroundStyle(ShopTheme.Colour.muted).accessibilityHidden(true)
                                }
                                .frame(minHeight: 44)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("shop-legal-\(page.page)")
                        }
                    }
                }
            }
        }
        .shopScreen()
        .navigationTitle(AppText.tabsShop)
        .navigationBarTitleDisplayMode(.inline)
    }

    // The week from the device region's first day, as opening-hours numbers its days (0 Sunday to 6 Saturday).
    private var orderedDays: [ShopHTTP.OpeningDay] {
        let first = Dates.firstWeekday
        return shop.openingHours.days.sorted { ($0.day - first + 7) % 7 < ($1.day - first + 7) % 7 }
    }

    private func weekday(_ day: Int) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Texts.locale
        let names = calendar.standaloneWeekdaySymbols
        let name = names.indices.contains(day) ? names[day] : String(day)
        return name.prefix(1).uppercased(with: Texts.locale) + name.dropFirst()
    }

    private func hours(_ day: ShopHTTP.OpeningDay) -> String {
        if day.windows.isEmpty { return day.byAppointment ? AppText.shopByAppointment : AppText.shopClosed }
        return day.windows.map { "\($0.open)\u{2013}\($0.close)" }.joined(separator: ", ")
    }

    private func mapsAddress(_ text: String) -> URL? {
        var components = URLComponents(string: "https://maps.apple.com/")
        if let position = shop.position {
            components?.queryItems = [URLQueryItem(name: "ll", value: "\(position.lat),\(position.lng)"), URLQueryItem(name: "q", value: shop.name)]
        } else {
            components?.queryItems = [URLQueryItem(name: "address", value: text)]
        }
        return components?.url
    }

    private struct Contact {
        let label: String
        let value: String
        let symbol: String
        let url: URL
    }

    private var contactLinks: [Contact] {
        var links: [Contact] = []
        let present = { (value: String?) in value.map { $0.trimmingCharacters(in: .whitespaces) }.flatMap { $0.isEmpty ? nil : $0 } }
        if let email = present(shop.contact.email), let url = URL(string: "mailto:\(email)") {
            links.append(Contact(label: AppText.shopEmail, value: email, symbol: "envelope", url: url))
        }
        if let phone = present(shop.contact.phone), let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") {
            links.append(Contact(label: AppText.shopPhone, value: phone, symbol: "phone", url: url))
        }
        if let whatsapp = present(shop.contact.whatsapp), let url = URL(string: "https://wa.me/\(whatsapp.filter(\.isNumber))") {
            links.append(Contact(label: AppText.shopWhatsapp, value: whatsapp, symbol: "message", url: url))
        }
        if let site = URL(string: shop.siteAddress), let host = site.host {
            links.append(Contact(label: AppText.shopWebsite, value: host, symbol: "safari", url: site))
        }
        return links
    }
}
