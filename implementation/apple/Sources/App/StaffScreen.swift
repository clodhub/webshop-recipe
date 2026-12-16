import SwiftUI

// Staff mode, reached from The shop: the PIN sign-in, then the desk for gift cards and member codes and, for the owner, the
// opening hours in force.
struct StaffScreen: View {
    let staff: StaffModel
    @Environment(AppModel.self) private var model

    var body: some View {
        Group {
            if staff.signedIn {
                StaffDeskView(staff: staff, desk: staff.desk, hours: staff.hours, shop: model.shop)
            } else {
                StaffSignInView(staff: staff)
            }
        }
        .shopScreen()
        .navigationTitle(staff.signedIn ? AppText.staffDesk : AppText.staffEntry)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if staff.signedIn {
                ToolbarItem(placement: .primaryAction) {
                    Button(AppText.staffSignOut) { staff.signOut() }
                        .accessibilityIdentifier("staff-sign-out")
                }
            }
        }
    }
}

struct StaffSignInView: View {
    @Bindable var staff: StaffModel

    var body: some View {
        Column {
            Text(AppText.staffEntry).heading(ShopTheme.Scale.h2)
            Text(AppText.staffSignInText).bodyText(ShopTheme.Colour.textSoft)
            Picker(AppText.staffRole, selection: $staff.role) {
                Text(AppText.staffRoleStaff).tag(StaffAccessHTTP.StaffRole.staff)
                Text(AppText.staffRoleAdmin).tag(StaffAccessHTTP.StaffRole.admin)
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("staff-role")
            ShopField(label: AppText.staffPin, text: $staff.pin, kind: .secret, identifier: "staff-pin")
                .submitLabel(.go)
                .onSubmit(signIn)
            Button(AppText.staffSignIn, action: signIn)
                .buttonStyle(PrimaryButtonStyle())
                .disabled(!staff.canSignIn)
                .accessibilityIdentifier("staff-sign-in")
            if let failure = staff.failure { Notice(text: failure) }
            if let until = staff.waitUntil {
                Text(AppText.staffTryAgainAt(time: Dates.clock(until))).mutedText().accessibilityIdentifier("staff-wait")
            }
            if staff.busy { ProgressView().tint(ShopTheme.Colour.accent).frame(maxWidth: .infinity) }
        }
    }

    private func signIn() {
        hideKeyboard()
        Task { await staff.signIn() }
    }
}

struct StaffDeskView: View {
    let staff: StaffModel
    @Bindable var desk: DeskModel
    let hours: HoursModel
    let shop: ShopHTTP.Shop?

    var body: some View {
        Column {
            if let session = staff.session, let ends = Dates.instant(session.expiresAt), let shop {
                let until = Dates.moment(ends, timeZone: shop.timeZone)
                Text(session.role == .admin ? AppText.staffSignedInAdmin(date: until) : AppText.staffSignedInStaff(date: until)).mutedText()
            }
            Card {
                Picker(AppText.staffLookUp, selection: $desk.lookup) {
                    Text(AppText.staffGiftCard).tag(DeskModel.Lookup.giftCard)
                    Text(AppText.staffMember).tag(DeskModel.Lookup.member)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("desk-lookup")
                DeskCodeField(label: desk.lookup == .giftCard ? AppText.staffCardCode : AppText.staffMemberCode, text: $desk.code) {
                    // The code scanner (a later slice) puts its button here: what it reads goes into desk.code and is looked up as
                    // a typed code is.
                    EmptyView()
                }
                .onSubmit(lookUp)
                Button(AppText.staffLookUp, action: lookUp)
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(!desk.canLookUp)
                    .accessibilityIdentifier("desk-look-up")
            }
            if let failure = desk.failure { Notice(text: failure) }
            if let outcome = desk.outcome { Notice(text: outcome, tone: ShopTheme.Colour.success) }
            if desk.busy { ProgressView().tint(ShopTheme.Colour.accent).frame(maxWidth: .infinity) }
            if let card = desk.card, let shop { DeskCardView(card: card, desk: desk, timeZone: shop.timeZone) }
            if let member = desk.member, let shop { DeskMemberView(member: member, timeZone: shop.timeZone) }
            if staff.isAdmin, let shop { HoursSection(hours: hours, shop: shop) }
        }
        .onChange(of: desk.lookup) { desk.clear(keepingCode: true) }
    }

    private func lookUp() {
        hideKeyboard()
        Task { await desk.lookUp() }
    }
}

// The desk's code field, typed for now. Beside it, `accessory` holds what else fills it in.
struct DeskCodeField<Accessory: View>: View {
    let label: String
    @Binding var text: String
    @ViewBuilder var accessory: Accessory

    var body: some View {
        HStack(alignment: .bottom, spacing: 8) {
            ShopField(label: label, text: $text, kind: .reference, identifier: "desk-code")
            accessory
        }
    }
}

// A card as the desk sees it, and what can be done with it there: a session of a service card or pack, or a typed amount from
// an amount card.
struct DeskCardView: View {
    let card: GiftCardsHTTP.StaffGiftCard
    @Bindable var desk: DeskModel
    let timeZone: String

    var body: some View {
        Card {
            Text(kind).heading(ShopTheme.Scale.h4)
            Text(card.code).font(.codeText).foregroundStyle(ShopTheme.Colour.accent).textSelection(.enabled)
                .accessibilityLabel(card.code.map { String($0) }.joined(separator: " "))
            GiftCardStatusLabel(status: card.status)
            AmountRow(label: AppText.staffValue, amount: card.value.text)
            if let balance = card.balance {
                AmountRow(label: AppText.staffBalance, amount: balance.text).accessibilityIdentifier("desk-balance")
            } else {
                Text(AppText.walletSessions(left: String(card.sessionsLeft), total: String(card.sessionsTotal))).bodyText()
                    .accessibilityIdentifier("desk-sessions")
            }
            if let ends = Dates.instant(card.expiresAt) {
                Text(AppText.walletValidUntil(date: Dates.moment(ends, timeZone: timeZone, time: false))).mutedText()
            }
            if !card.recipientName.isEmpty { Text(AppText.staffRecipient(name: card.recipientName)).mutedText() }
            if !card.senderName.isEmpty { Text(AppText.staffSender(name: card.senderName)).mutedText() }
            if let issued = Dates.instant(card.issuedAt) {
                let day = Dates.moment(issued, timeZone: timeZone, time: false)
                Text(card.issuedBy == .admin ? AppText.staffGiven(date: day) : AppText.staffBought(date: day)).mutedText()
            }
            if let used = Dates.instant(card.redeemedAt) {
                Text(AppText.staffUsedUpOn(date: Dates.moment(used, timeZone: timeZone, time: false))).mutedText()
            }
        }
        if card.status == .issued {
            if let balance = card.balance {
                MoneyField(label: AppText.staffAmountToTake, text: $desk.amount, currency: balance.currency, identifier: "desk-amount")
                Button(AppText.staffTakeAmount) {
                    hideKeyboard()
                    Task { await desk.takeAmount() }
                }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(desk.busy || desk.typedAmount == nil)
                    .accessibilityIdentifier("desk-take-amount")
            } else if card.sessionsLeft > 0 {
                Button(AppText.staffUseSession) { Task { await desk.useSession() } }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(desk.busy)
                    .accessibilityIdentifier("desk-use-session")
            }
        }
    }

    private var kind: String {
        let service = card.item.map { item in item.minutes.map { "\(item.name), \(AppText.commonMinutes(count: String($0)))" } ?? item.name } ?? ""
        if card.pack { return AppText.staffKindPack(count: String(card.sessionsTotal), service: service) }
        return card.kind == .amount ? AppText.staffKindAmount : AppText.staffKindItem(service: service)
    }
}

// An amount typed in a currency, with the currency's sign beside it; the field keeps only what TypedMoney takes.
struct MoneyField: View {
    let label: String
    @Binding var text: String
    let currency: String
    let identifier: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label).mutedText()
            HStack(spacing: 8) {
                Text(TypedMoney.symbol(currency)).foregroundStyle(ShopTheme.Colour.muted).accessibilityHidden(true)
                TextField(TypedMoney.placeholder(currency), text: $text)
                    .keyboardType(TypedMoney.fractionDigits(currency) > 0 ? .decimalPad : .numberPad)
                    .accessibilityLabel("\(label), \(currency)")
                    .accessibilityIdentifier(identifier)
            }
            .font(.shop(ShopTheme.Scale.body))
            .foregroundStyle(ShopTheme.Colour.text)
            .padding(12)
            .background(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).fill(ShopTheme.Colour.raised))
            .overlay(RoundedRectangle(cornerRadius: ShopTheme.Radius.md).strokeBorder(ShopTheme.Colour.border))
        }
        .onChange(of: text) { _, typed in
            let kept = TypedMoney.filtered(typed, currency: currency)
            if kept != typed { text = kept }
        }
    }
}

// A member as the desk sees it: who, the code's state, the plan's prices and until when.
struct DeskMemberView: View {
    let member: MemberPricingHTTP.StaffMember
    let timeZone: String

    var body: some View {
        Card {
            Text(member.name).heading(ShopTheme.Scale.h4)
            Text(member.code).font(.codeText).foregroundStyle(ShopTheme.Colour.accent).textSelection(.enabled)
                .accessibilityLabel(member.code.map { String($0) }.joined(separator: " "))
            MemberStatusLabel(status: member.status)
            if let plan = member.plan.title { Text(AppText.walletMemberPlan(plan: plan)).bodyText() }
            let covered = member.plan.categories + member.plan.items
            if member.plan.discountPercent > 0, member.plan.allItems || !covered.isEmpty {
                let percent = String(member.plan.discountPercent)
                Text(member.plan.allItems ? AppText.staffDiscountAll(percent: percent) : AppText.staffDiscountSome(percent: percent, services: covered.joined(separator: ", ")))
                    .bodyText()
            }
            ForEach(Array(member.plan.prices.enumerated()), id: \.offset) { _, price in
                switch price {
                case .fixed(let fixed):
                    AmountRow(label: "\(fixed.name), \(AppText.commonMinutes(count: String(fixed.minutes)))", amount: fixed.price.text)
                case .discount(let discount):
                    AmountRow(label: discount.name, amount: AppText.homePercentOff(percent: String(discount.discountPercent)))
                case .unknown:
                    EmptyView()
                }
            }
            if let ends = Dates.instant(member.expiresAt) {
                Text(AppText.walletValidUntil(date: Dates.moment(ends, timeZone: timeZone, time: false))).mutedText()
            }
            Text(member.email).mutedText().textSelection(.enabled)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("desk-member")
    }
}

// For the owner: the shop's sets of opening hours, the one in force marked, another put in force once confirmed.
struct HoursSection: View {
    @Bindable var hours: HoursModel
    let shop: ShopHTTP.Shop

    var body: some View {
        Card {
            Text(AppText.staffHours).heading(ShopTheme.Scale.h4)
            Text(AppText.staffHoursText).mutedText()
            ForEach(shop.openingHours.schedules, id: \.id) { option in
                HStack(spacing: 12) {
                    Text(option.name ?? option.id).bodyText()
                    Spacer(minLength: 8)
                    if option.id == shop.openingHours.schedule {
                        StatusLabel(text: AppText.staffInForce, tone: ShopTheme.Colour.success).accessibilityIdentifier("hours-in-force-\(option.id)")
                    } else {
                        Button(AppText.staffUseHours) { hours.asking = option }
                            .font(.shop(ShopTheme.Scale.bodySmall))
                            .foregroundStyle(ShopTheme.Colour.accent)
                            .disabled(hours.busy)
                            .accessibilityIdentifier("hours-use-\(option.id)")
                    }
                }
                .frame(minHeight: 44)
            }
            Divider().overlay(ShopTheme.Colour.border)
            OpeningHoursList(days: shop.openingHours.days)
        }
        .confirmationDialog(hours.asking.map { AppText.staffSwitchQuestion(name: $0.name ?? $0.id) } ?? "",
                            isPresented: Binding(get: { hours.asking != nil }, set: { if !$0 { hours.asking = nil } }),
                            titleVisibility: .visible, presenting: hours.asking) { option in
            Button(AppText.staffSwitch) { Task { await hours.choose(option) } }
                .accessibilityIdentifier("hours-switch")
            Button(AppText.staffKeepHours, role: .cancel) {}
        } message: { _ in
            Text(AppText.staffSwitchText)
        }
        if let switched = hours.switched { Notice(text: switched, tone: ShopTheme.Colour.success) }
        if let failure = hours.failure { Notice(text: failure) }
        if hours.busy { ProgressView().tint(ShopTheme.Colour.accent).frame(maxWidth: .infinity) }
    }
}
