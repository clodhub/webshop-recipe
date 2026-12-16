package com.clodhub.webshop.app

import com.clodhub.webshop.api.giftcards.GiftCardKind
import com.clodhub.webshop.api.giftcards.GiftCardState
import com.clodhub.webshop.api.memberpricing.MemberStatus
import com.clodhub.webshop.api.reservations.BookingStatus
import com.clodhub.webshop.api.staffaccess.StaffRole
import java.net.CookieHandler
import java.net.URI
import java.time.Instant
import java.util.Locale
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

// Staff mode over the API's fixtures: the sign-in with its kept token and device mark, the desk's gift cards and member
// codes, and the owner's opening hours; then the times, free cancellation and states as the app shows them.
class StaffModelTest : ShopTest() {
    private lateinit var vault: StaffVault
    private val token = "1795600000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1"
    private val adminToken = "1795600000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2"
    private val mark = "DDDDDDDDDDDDDDDDDDDDD1.MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM1"

    @Before
    fun emptyVault() {
        vault = StaffVault.memory()
    }

    private fun staffModel(at: Instant = now) = StaffModel(client, vault) { at }

    private suspend fun signedIn(session: FixtureTransport.Answer = FixtureTransport.answer("staff-access/staff-session-create.staff")): StaffModel {
        val staff = staffModel()
        transport.queue(session)
        staff.pin = "246813"
        staff.signIn()
        assertTrue(staff.signedIn)
        return staff
    }

    private fun kept(name: String): String? = vault.read(name)?.decodeToString()

    private fun sent(index: Int, field: String): String? = transport.body(index)[field]?.jsonPrimitive?.contentOrNull

    @Test
    fun signingInKeepsTheSessionAndSigningOutKeepsTheDeviceMark(): Unit = runBlocking {
        val staff = staffModel()
        assertFalse(staff.signedIn)
        transport.queue("staff-access/staff-session-create.staff")
        staff.pin = "246813"
        staff.signIn()
        assertTrue(staff.signedIn)
        assertFalse(staff.isAdmin)
        assertEquals(token, staff.token)
        assertEquals("the PIN is not kept", "", staff.pin)
        assertEquals("staff", sent(0, "role"))
        assertEquals("246813", sent(0, "pin"))
        assertEquals("en", sent(0, "language"))
        assertNull("a first sign-in has no mark", transport.body(0)["device"])
        assertNull("the app sets no cookie handler, so the shop's cookies are not kept", CookieHandler.getDefault())
        assertNull(transport.requests[0].headers["Cookie"])
        assertEquals("the session is kept on the device until it ends", token, staffModel().token)
        assertEquals(mark, kept(StaffVault.mark(StaffRole.Staff)))

        staff.signOut()
        assertFalse(staff.signedIn)
        assertNull(vault.read(StaffVault.SESSION))
        assertEquals("signing out keeps the device mark", mark, kept(StaffVault.mark(StaffRole.Staff)))

        transport.queue("staff-access/staff-session-create.staff")
        staff.pin = "246813"
        staff.signIn()
        assertEquals("the next sign-in sends the mark", mark, sent(1, "device"))
        assertNull("a mark is the role's", vault.read(StaffVault.mark(StaffRole.Admin)))
    }

    @Test
    fun aWrongPinShowsTheShopsRefusal(): Unit = runBlocking {
        val staff = staffModel()
        transport.queue("staff-access/staff-session-create.invalid-pin")
        staff.pin = "975310"
        staff.signIn()
        assertFalse(staff.signedIn)
        assertEquals("That PIN is not right.", staff.failure)
        assertNull(staff.waitUntil)
        assertNull(vault.read(StaffVault.SESSION))
        staff.pin = "246813"
        assertTrue(staff.canSignIn)
    }

    @Test
    fun tooManyWrongPinsHoldTheSignInForTheShopsWait(): Unit = runBlocking {
        val staff = staffModel()
        vault.write(StaffVault.mark(StaffRole.Staff), mark.toByteArray())
        transport.queue(FixtureTransport.changing("staff-access/staff-session-create.too-many-attempts", headers = mapOf("Retry-After" to "900")))
        staff.pin = "246813"
        staff.signIn()
        assertEquals("the device's mark goes with the sign-in", mark, sent(0, "device"))
        assertEquals("Too many wrong PINs from here. Please try again in 15 min.", staff.failure)
        assertEquals(now.plusSeconds(900), staff.waitUntil)
        staff.pin = "246813"
        assertFalse("nothing is sent before the wait is over", staff.canSignIn)
        staff.signIn()
        assertEquals(1, transport.requests.size)

        staff.now = { now.plusSeconds(900) }
        staff.waitOut()
        assertNull("once the wait is over, the sign-in opens again", staff.waitUntil)
        assertNull(staff.failure)
        assertTrue(staff.canSignIn)
    }

    @Test
    fun anEndedSessionIsForgotten() {
        vault.write(StaffVault.SESSION, FixtureTransport.answer("staff-access/staff-session-create.staff").body)
        assertTrue(staffModel().signedIn)
        val later = staffModel(at = now.plusSeconds(8 * 86_400L))
        assertFalse(later.signedIn)
        assertNull("an ended session is no longer kept", vault.read(StaffVault.SESSION))
    }

    @Test
    fun theDeskLooksUpAnAmountCardAndTakesATypedAmountInCents(): Unit = runBlocking {
        val desk = signedIn().desk
        transport.queue("gift-cards/staff-gift-card-get.desk")
        desk.code = " TEST-CODE-ABAB "
        desk.lookUp()
        val lookup = URI(transport.requests[1].url)
        assertEquals("/api/v1/staff/gift-cards/TEST-CODE-ABAB", lookup.path)
        assertEquals("language=en", lookup.rawQuery)
        assertEquals("Bearer $token", transport.requests[1].headers["Authorization"])
        assertEquals(GiftCardKind.Amount, desk.card?.kind)
        assertEquals("€50", desk.card?.balance?.text)
        assertEquals("2027-11-26T10:00:00.000Z", desk.card?.expiresAt)

        desk.amount = "10"
        assertEquals(1000L, desk.typedAmount)
        transport.queue("gift-cards/staff-gift-card-redeem.part")
        desk.takeAmount()
        assertEquals("typed money goes as minor units", 1000, transport.body(2)["amount"]?.jsonPrimitive?.int)
        assertEquals("en", sent(2, "language"))
        assertEquals("Taken: €10. Left on the card: €40.", desk.outcome)
        assertEquals("€40", desk.card?.balance?.text)
        assertEquals(GiftCardState.Issued, desk.card?.status)
        assertEquals("", desk.amount)

        desk.amount = "50"
        transport.queue("gift-cards/staff-gift-card-redeem.insufficient-balance")
        desk.takeAmount()
        assertEquals("The card does not have that much left.", desk.failure)
        assertEquals("€40", desk.card?.balance?.text)
    }

    @Test
    fun aUseWithoutAnAmountTakesWhatIsLeft(): Unit = runBlocking {
        val desk = signedIn().desk
        transport.queue("gift-cards/staff-gift-card-get.desk", "gift-cards/staff-gift-card-redeem.used-up")
        desk.code = "TEST-CODE-ABAB"
        desk.lookUp()
        desk.useSession()
        assertNull(transport.body(2)["amount"])
        assertEquals("Taken: €40. Left on the card: €0. The card is now used up.", desk.outcome)
        assertEquals(GiftCardState.Redeemed, desk.card?.status)
        assertEquals(0, desk.card?.sessionsLeft)
    }

    @Test
    fun aPacksSessionIsUsedAndTheSessionsLeftChange(): Unit = runBlocking {
        val desk = signedIn().desk
        val path = "/staff/gift-cards/TEST-CODE-PACK"
        transport.queue(FixtureTransport.changing("gift-cards/staff-gift-card-get.desk", """{"code": "TEST-CODE-PACK", "kind": "item", "pack": true, "balance": null,
            "sessionsTotal": 5, "sessionsLeft": 5, "item": {"itemSlug": "example-service-1", "name": "Example service 1", "minutes": 60}}""", path))
        transport.queue(FixtureTransport.changing("gift-cards/staff-gift-card-redeem.used-up", """{"code": "TEST-CODE-PACK", "sessionsUsed": 1, "sessionsTotal": 5,
            "sessionsLeft": 4, "fullyRedeemed": false, "taken": null, "balance": null}""", "$path/redemptions"))
        desk.code = "TEST-CODE-PACK"
        desk.lookUp()
        assertNull("a pack keeps sessions, not an amount", desk.typedAmount)
        desk.useSession()
        assertEquals("Session used. Sessions left: 4 of 5.", desk.outcome)
        assertEquals(4, desk.card?.sessionsLeft)
        assertEquals(GiftCardState.Issued, desk.card?.status)
    }

    @Test
    fun theDeskLooksUpAMember(): Unit = runBlocking {
        val desk = signedIn().desk
        desk.choose(DeskModel.Lookup.MEMBER)
        transport.queue("member-pricing/staff-member-get.desk")
        desk.code = "TEST-CODE-ADAB"
        desk.lookUp()
        assertEquals("/api/v1/staff/members/TEST-CODE-ADAB", URI(transport.requests[1].url).path)
        assertEquals("Bearer $token", transport.requests[1].headers["Authorization"])
        val member = desk.member
        assertNotNull(member)
        assertEquals("Robin Example", member?.name)
        assertEquals(MemberStatus.Active, member?.status)
        assertEquals("Friends", member?.plan?.title)
        assertEquals("20% off every service", AppText.staffDiscountAll(member?.plan?.discountPercent.toString()))
        assertNull(desk.card)
    }

    @Test
    fun aSessionTheShopEndedSignsOutAndKeepsTheMark(): Unit = runBlocking {
        val staff = signedIn()
        transport.queue("gift-cards/staff-gift-card-get.desk", "gift-cards/staff-gift-card-redeem.unauthorized")
        staff.desk.code = "TEST-CODE-ABAB"
        staff.desk.lookUp()
        staff.desk.useSession()
        assertFalse(staff.signedIn)
        assertEquals("Please sign in again.", staff.failure)
        assertNull("the desk is cleared", staff.desk.card)
        assertNull(vault.read(StaffVault.SESSION))
        assertEquals(mark, kept(StaffVault.mark(StaffRole.Staff)))

        transport.queue("staff-access/staff-session-create.staff")
        staff.pin = "246813"
        staff.signIn()
        assertNull("a new session starts at a clear desk", staff.desk.failure)
    }

    @Test
    fun theAdminPutsOtherHoursInForce(): Unit = runBlocking {
        val staff = signedIn(FixtureTransport.changing("staff-access/staff-session-create.staff", """{"role": "admin", "token": "$adminToken"}"""))
        assertTrue(staff.isAdmin)
        var reloads = 0
        staff.hours.reload = { reloads += 1 }
        val quiet = shop.openingHours.schedules.first { it.id == "quiet" }
        transport.queue("opening-hours/schedule-set.switched")
        staff.hours.choose(quiet)
        val put = transport.requests[1]
        assertEquals("PUT", put.method)
        assertEquals("/api/v1/staff/schedule", URI(put.url).path)
        assertEquals("Bearer $adminToken", put.headers["Authorization"])
        assertEquals("quiet", sent(1, "schedule"))
        assertNull(staff.hours.failure)
        assertEquals("Now in force: Quiet season.", staff.hours.switched)
        assertEquals("the shop is read again, so every screen shows the hours in force", 1, reloads)
    }

    @Test
    fun staffMayNotChooseTheHours(): Unit = runBlocking {
        val staff = signedIn()
        val regular = shop.openingHours.schedules.first { it.id == "regular" }
        transport.queue("opening-hours/schedule-set.forbidden")
        staff.hours.choose(regular)
        assertEquals("Only the owner can do this.", staff.hours.failure)
        assertNull(staff.hours.switched)
        assertTrue("a refusal other than an ended session keeps the session", staff.signedIn)
    }

    @Test
    fun typedMoneyFollowsTheCurrencysDecimals() {
        val point = TypedMoney.separator
        assertEquals(2, TypedMoney.fractionDigits("EUR"))
        assertEquals(0, TypedMoney.fractionDigits("JPY"))
        assertEquals(3, TypedMoney.fractionDigits("KWD"))
        assertEquals(1000L, TypedMoney.minorUnits("10", "EUR"))
        assertEquals(1050L, TypedMoney.minorUnits("10,5", "EUR"))
        assertEquals(1005L, TypedMoney.minorUnits("10.05", "EUR"))
        assertEquals(50L, TypedMoney.minorUnits(",50", "EUR"))
        assertNull("more decimals than the euro has", TypedMoney.minorUnits("10.555", "EUR"))
        assertNull(TypedMoney.minorUnits("1.000,50", "EUR"))
        assertNull(TypedMoney.minorUnits("0", "EUR"))
        assertNull(TypedMoney.minorUnits("", "EUR"))
        assertNull("at most nine whole digits", TypedMoney.minorUnits("1234567890", "EUR"))
        assertEquals(1500L, TypedMoney.minorUnits("1500", "JPY"))
        assertNull(TypedMoney.minorUnits("15.5", "JPY"))
        assertEquals(1250L, TypedMoney.minorUnits("1.250", "KWD"))
        assertEquals("12${point}34", TypedMoney.filtered("12a,345", "EUR"))
        assertEquals("1500", TypedMoney.filtered("1500.5", "JPY"))
        assertEquals("123456789", TypedMoney.filtered("1234567890", "EUR"))
        assertEquals("0${point}00", TypedMoney.placeholder("EUR"))
    }

    @Test
    fun timesFollowTheDevicesClock() {
        val region = Locale.getDefault()
        Locale.setDefault(Locale.US)
        try {
            val plain = { text: String -> text.replace('\u202F', ' ').replace('\u00A0', ' ') }
            assertEquals("12:20", Dates.time("12:20", hour24 = true))
            assertEquals("09:05", Dates.time("09:05", hour24 = true))
            assertEquals("12:20 PM", plain(Dates.time("12:20", hour24 = false)))
            assertEquals("9:05 AM", plain(Dates.time("09:05", hour24 = false)))
            val until = Dates.instant("2026-11-26T11:20:00.000Z")!!
            assertTrue(plain(Dates.moment(until, "Europe/Madrid", hour24 = false)).endsWith(" 12:20 PM"))
            assertTrue(Dates.moment(until, "Europe/Madrid", hour24 = true).endsWith(" 12:20"))
            Texts.language = "es"
            assertEquals("15:30", Dates.time("15:30", hour24 = true))
            Texts.language = "de"
            assertTrue(plain(Dates.moment(until, "Europe/Madrid", hour24 = false)).endsWith(" 12:20 PM"))
        } finally {
            Locale.setDefault(region)
        }
    }

    @Test
    fun aFreeCancellationTimeThatHasPassedIsNotShown() {
        val until = Dates.instant("2026-11-26T08:00:00.000Z")!!
        assertEquals("This booking starts too soon for a free cancellation.", freeCancellationText(until, "Europe/Madrid", now))
        assertTrue(freeCancellationText(until, "Europe/Madrid", until.minusSeconds(60)).startsWith("Free cancellation until "))
    }

    @Test
    fun statesAreLabelsWithACapitalInEveryLanguage() {
        for (language in listOf("en", "es", "fr", "de")) {
            Texts.language = language
            for (status in listOf(BookingStatus.Pending, BookingStatus.Confirmed, BookingStatus.Cancelled, BookingStatus.Expired, BookingStatus.Completed)) {
                val text = bookingStatusText(status)
                assertEquals("$language: $text", text.take(1).uppercase(Texts.locale), text.take(1))
            }
        }
        Texts.language = "es"
        assertEquals("Confirmada", bookingStatusText(BookingStatus.Confirmed))
        assertEquals("an expired card and an expired member code each have their own word", "Caducada", giftCardStatusText(GiftCardState.Expired))
        assertEquals("Caducado", memberStatusText(MemberStatus.Expired))
        Texts.language = "de"
        assertEquals("Wartet auf Zahlung", bookingStatusText(BookingStatus.Pending))
    }
}
