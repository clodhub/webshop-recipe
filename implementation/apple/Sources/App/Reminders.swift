import Foundation
import UserNotifications

// booking-reminders' local notifications for the wallet's bookings, with texts in the shop's language. The customer is
// asked once, after their first booking, whether the app may show them.
@MainActor
final class ReminderScheduler {
    private let reminders: BookingReminders
    private let defaults: UserDefaults

    init(center: ReminderCenter = UNUserNotificationCenter.current(), defaults: UserDefaults = .standard) {
        let leadMinutes = (try? BookingRemindersSettings.installed())?.leadMinutes ?? BookingRemindersSettings.defaults.leadMinutes
        reminders = BookingReminders(center: center, leadMinutes: leadMinutes)
        self.defaults = defaults
    }

    // Whether the customer has been asked already.
    var asked: Bool { defaults.bool(forKey: "remindersAsked") }

    // True when reminders may be shown; the first call asks the customer.
    func askOnce() async -> Bool {
        if !asked {
            defaults.set(true, forKey: "remindersAsked")
            return (try? await reminders.authorize()) ?? false
        }
        return await reminders.canNotify()
    }

    func allowed() async -> Bool {
        await reminders.canNotify()
    }

    // Replaces the scheduled reminders with those the bookings need now: confirmed bookings only, the soonest first.
    func update(_ bookings: [ReservationsHTTP.Booking], shopName: String) async {
        guard await reminders.canNotify() else { return }
        let known = Dictionary(bookings.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let planned = bookings.compactMap { booking in
            Dates.instant(booking.startsAt).map { ReminderBooking(id: booking.id, status: booking.status.rawValue, startsAt: $0) }
        }
        _ = try? await reminders.replaceAll(planned) { reminder in
            guard let booking = known[reminder.bookingId] else { return ReminderText(title: shopName, body: "") }
            return ReminderText(title: AppText.remindersTitle(shop: shopName), body: Self.describe(booking))
        }
    }

    func cancel(bookingId: String) async {
        await reminders.cancel(bookingId: bookingId)
    }

    // "Example service 1 on Monday 1 March 2027 at 09:00.", in the shop's language.
    static func describe(_ booking: ReservationsHTTP.Booking) -> String {
        AppText.remindersBody(services: booking.services.map(\.itemName).joined(separator: ", "), date: Dates.day(booking.date), time: Dates.time(booking.time))
    }
}

// A booking as an entry for the customer's own calendar, as the shop's calendar file has it: the same uid, title, place
// and notes, so adding both leaves one event.
func bookingCalendarEntry(_ booking: ReservationsHTTP.Booking, shop: ShopHTTP.Shop) -> CalendarEntry? {
    guard let start = Dates.instant(booking.startsAt), let end = Dates.instant(booking.endsAt) else { return nil }
    let names = booking.services.map(\.itemName)
    let host = URL(string: shop.siteAddress)?.host ?? "shop"
    let place: (String, String)
    switch booking.place {
    case .shop(let at): place = (at.name, at.address)
    case .home(let at): place = ("", [at.street, "\(at.postalCode) \(at.city)".trimmingCharacters(in: .whitespaces)].filter { !$0.isEmpty }.joined(separator: ", "))
    case .unknown: place = (shop.name, shop.address?.text ?? "")
    }
    let status: CalendarEntryStatus = switch booking.status {
    case .cancelled, .expired: .cancelled
    case .pending: .tentative
    default: .confirmed
    }
    return CalendarEntry(uid: "\(booking.id)@\(host)", title: "\(names.joined(separator: ", ")) - \(shop.name)", start: start, end: end,
                         place: place.0, address: place.1, notes: booking.services.map { "\($0.itemName) (\($0.minutes) min)" }.joined(separator: "\n"),
                         status: status, sequence: status == .cancelled ? 1 : 0)
}
