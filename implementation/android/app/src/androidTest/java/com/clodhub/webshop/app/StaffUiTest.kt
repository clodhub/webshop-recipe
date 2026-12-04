package com.clodhub.webshop.app

import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

// Staff mode against a running shop, with its PINs (the instrumentation arguments staffPin and adminPin). At the desk: a
// session of a pack and part of an amount card, both bought in the test, and a member. The owner switches the opening hours
// and back. A wrong PIN is refused, and too many hold the device back for the shop's wait; that test runs last, in name order.
// Each test starts on a device that never signed staff in.
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class StaffUiTest : ShopUiTest() {
    @Before
    fun needPins() {
        assumeTrue("staffPin and adminPin sign in, and adminPin reads the emailed code", staffPin != null && adminPin != null)
        context.filesDir.listFiles { file -> file.name.startsWith("staff-") }?.forEach { it.delete() }
    }

    @Test
    fun deskUsesAPackSessionAndPartOfAnAmountCardAndFindsAMember() {
        assumeTrue("the cards are bought with the simulated payments of a shop that is not live", paymentMode() == "simulated")
        val cards = buyCards()
        val member = makeMember()
        launch(fresh = false)
        openStaffMode()
        shot("staff-02-sign-in")
        signIn(staffPin!!)
        waitFor(hasTestTag("desk-code"), 30)
        shot("staff-03-desk")

        lookUp(cards.first)
        val sessions = waitFor(hasTestTag("desk-sessions"), 30)
        assertEquals("Sessions left: 5 of 5", sessions.reads())
        waitFor(hasTestTag("desk-use-session")).performScrollTo()
        shot("staff-04-pack")
        compose.onNode(hasTestTag("desk-use-session")).performClick()
        waitFor(hasText("Session used. Sessions left: 4 of 5."), 30)
        assertEquals("Sessions left: 4 of 5", compose.onNode(hasTestTag("desk-sessions")).reads())
        shot("staff-05-session-used")
        // The shop's own count, read again: the desk clears what it showed once the lookup starts.
        lookUp(cards.first)
        waitUntil(30) { compose.onAllNodes(hasText("Session used. Sessions left: 4 of 5.")).fetchSemanticsNodes().isEmpty() }
        assertEquals("Sessions left: 4 of 5", waitFor(hasTestTag("desk-sessions"), 30).reads())

        lookUp(cards.second)
        val balance = waitFor(hasTestTag("desk-balance"), 30).reads()
        assertTrue(balance, balance.contains("€50"))
        type("desk-amount", "12.50")
        waitFor(hasTestTag("desk-take-amount")).performScrollTo()
        shot("staff-06-amount-card")
        compose.onNode(hasTestTag("desk-take-amount")).performClick()
        val taken = waitFor(hasText("Taken: ", substring = true), 30).reads()
        assertEquals("Taken: €12.50. Left on the card: €37.50.", taken)
        shot("staff-07-amount-taken")

        compose.onNode(hasTestTag("desk-lookup-member")).performScrollTo().performClick()
        lookUp(member)
        val found = waitFor(hasTestTag("desk-member"), 30).reads()
        assertTrue(found, found.contains("Robin Example"))
        assertTrue(found, found.contains("20% off every service"))
        shot("staff-08-member")
        lookUp("NO-SUCH-CODE")
        assertEquals("No member has that code.", waitFor(hasTestTag("notice"), 30).reads())
        shot("staff-09-member-not-found")

        compose.onNode(hasTestTag("staff-sign-out")).performClick()
        waitFor(hasTestTag("staff-pin"), 10)
    }

    @Test
    fun ownerSwitchesTheOpeningHoursAndBack() {
        try {
            launch(fresh = false)
            openStaffMode()
            compose.onNode(hasTestTag("staff-role-admin")).performClick()
            signIn(adminPin!!)
            val quiet = waitFor(hasTestTag("hours-use-quiet"), 30)
            waitFor(hasTestTag("hours-in-force-regular"))
            quiet.performScrollTo()
            shot("staff-10-hours")
            quiet.performClick()
            val confirm = waitFor(hasTestTag("hours-switch"), 10)
            shot("staff-11-hours-question")
            confirm.performClick()
            waitFor(hasText("Now in force: Quiet season."), 30)
            waitFor(hasTestTag("hours-use-regular"), 30)
            waitFor(hasTestTag("hours-in-force-quiet"))
            shot("staff-12-hours-switched")

            waitFor(hasTestTag("hours-use-regular")).performScrollTo().performClick()
            waitFor(hasTestTag("hours-switch"), 10).performClick()
            waitFor(hasTestTag("hours-use-quiet"), 30)
        } finally {
            // Whatever happened here, the shop's regular hours come back.
            val session = call("POST", "/api/v1/staff/sessions", """{"role": "admin", "pin": "$adminPin"}""")
            call("PUT", "/api/v1/staff/schedule", """{"schedule": "regular"}""", bearer = session["token"].text)
        }
    }

    @Test
    fun wrongPinsAreRefusedAndTooManyHoldTheDeviceBack() {
        val pin = staffPin!!
        launch(fresh = false)
        openStaffMode()
        // Signed in once, the device has its mark, so the shop counts its wrong PINs on their own.
        signIn(pin)
        waitFor(hasTestTag("desk-code"), 30)
        compose.onNode(hasTestTag("staff-sign-out")).performClick()

        signIn("not-the-pin-1")
        assertEquals("That PIN is not right.", waitFor(hasTestTag("notice"), 30).reads())
        shot("staff-13-wrong-pin")
        for (attempt in 2..5) {
            signIn("not-the-pin-$attempt")
            assertEquals("That PIN is not right.", waitFor(hasTestTag("notice"), 30).reads())
        }
        // The sixth try, even with the right PIN, waits as long as the shop says.
        signIn(pin)
        val wait = waitFor(hasTestTag("staff-wait"), 30).reads()
        val refusal = compose.onNode(hasTestTag("notice")).reads()
        assertTrue(refusal, refusal.startsWith("Too many wrong PINs"))
        assertTrue(wait, wait.startsWith("You can try again at "))
        compose.onNode(hasTestTag("staff-pin")).performTextInput(pin)
        compose.onNode(hasTestTag("staff-sign-in")).assertIsNotEnabled()
        shot("staff-14-too-many")
    }

    // The shop tab and its way into staff mode.
    private fun openStaffMode() {
        waitFor(hasTestTag("tab-shop"), 60).performClick()
        val entry = waitFor(hasTestTag("shop-staff"), 10).performScrollTo()
        shot("staff-01-shop")
        entry.performClick()
    }

    private fun signIn(pin: String) {
        val field = waitFor(hasTestTag("staff-pin"), 30)
        field.performTextInput(pin)
        compose.onNode(hasTestTag("staff-sign-in")).performClick()
        // The answer has come once the PIN field is empty again, or gone.
        waitUntil(30) {
            val nodes = compose.onAllNodes(hasTestTag("staff-pin")).fetchSemanticsNodes()
            nodes.isEmpty() || nodes.first().config.getOrNull(SemanticsProperties.EditableText)?.text.isNullOrEmpty()
        }
    }

    // The desk's code field emptied and the code typed in, then looked up.
    private fun lookUp(code: String) {
        val field = waitFor(hasTestTag("desk-code"), 10).performScrollTo()
        field.performTextClearance()
        field.performTextInput(code)
        compose.onNode(hasTestTag("desk-look-up")).performScrollTo().performClick()
        waitUntil(30) { compose.onAllNodes(busy).fetchSemanticsNodes().isEmpty() }
    }

    private val busy = SemanticsMatcher("the desk at work") { it.config.contains(SemanticsProperties.ProgressBarRangeInfo) }

    // A pack of the promotion on now and a card for 50 euros, bought as the website buys them: the buyer's address confirmed
    // with the emailed code, then each paid on the shop's simulated payment page. With no promotion on, the test shop gets one.
    private fun buyCards(): Pair<String, String> {
        val buyer = "staff.desk.${System.currentTimeMillis() / 1000}@example.com"
        call("POST", "/api/v1/email-verifications", """{"email": "$buyer", "language": "en"}""")
        val code = emailedCode(buyer)
        val token = call("POST", "/api/v1/email-verifications/confirm", """{"email": "$buyer", "code": "$code"}""")["verificationToken"].text!!
        val promotion = promotionOn()
        val item = promotion["items"].first()
        val pack = buy("""{"kind": "pack", "promotionId": "${promotion["id"].text}", "itemSlug": "${item["itemSlug"].text}", "minutes": ${item["options"].first()["minutes"]}}""",
            buyer, token)
        val amount = buy("""{"kind": "amount", "amount": 5000}""", buyer, token)
        return pack to amount
    }

    private fun promotionOn(): JsonElement {
        call("GET", "/api/v1/promotions?language=en")["promotions"].first()?.let { return it }
        signInAsOwner()
        val made = call("POST", "/api/promotions", """{"title": {"en": "Five sessions"}, "itemSlugs": ["example-service-1"], "packSize": 5, "discountPercent": 10}""")
        call("PATCH", "/api/promotions/${made["id"].text}", """{"active": true}""")
        return call("GET", "/api/v1/promotions?language=en")["promotions"].first() ?: throw AssertionError("a promotion is on")
    }

    private fun buy(gift: String, buyer: String, token: String): String {
        val made = call("POST", "/api/v1/gift-cards/purchases", """{"language": "en", "gift": $gift, "buyer": {"name": "Alex Buyer", "email": "$buyer"},
            "recipient": {"name": "Jo Recipient", "email": "jo.recipient@example.com"}, "verificationToken": "$token", "payment": "checkout"}""")
        val purchase = made["purchase"]
        call("POST", "/api/v1/payments/${made["payment"]["id"].text}/simulate", """{"action": "pay"}""")
        repeat(10) {
            val paid = call("GET", "/api/v1/gift-cards/purchases/${purchase["id"].text}?token=${purchase["token"].text}&language=en")
            paid["cards"].first()["code"].text?.let { return it }
            Thread.sleep(1000)
        }
        throw AssertionError("the purchase of $gift brought no card")
    }

    // A member of a new plan, signed up and approved through the owner's routes on the website.
    private fun makeMember(): String {
        signInAsOwner()
        val plan = call("POST", "/api/member-pricing/plans", """{"title": {"en": "Friends", "es": "Amigos", "fr": "Amis", "de": "Freunde"},
            "conditions": {"en": "For friends of the shop."}, "validity": {"amount": 1, "unit": "year"}, "mode": "discount", "discountPercent": 20, "allItems": true}""")
        val id = plan["id"].text
        call("PATCH", "/api/member-pricing/plans/$id", """{"active": true}""")
        val session = call("POST", "/api/member-pricing/sessions", """{"planId": "$id", "language": "en"}""")["sessionId"].text
        call("POST", "/api/member-pricing/sessions/$session", """{"name": "Robin Example", "email": "robin.example@example.com", "language": "en"}""")
        return call("POST", "/api/member-pricing/sessions/$session/approve")["code"].text!!
    }
}
