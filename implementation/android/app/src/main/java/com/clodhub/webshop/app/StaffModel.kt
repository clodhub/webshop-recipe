package com.clodhub.webshop.app

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.clodhub.wallet.EncryptedFileWalletStorage
import com.clodhub.wallet.MemoryWalletStorage
import com.clodhub.wallet.WalletStorage
import com.clodhub.webshop.api.giftcards.GiftCardState
import com.clodhub.webshop.api.giftcards.GiftCardsHTTP
import com.clodhub.webshop.api.giftcards.Redemption
import com.clodhub.webshop.api.giftcards.RedemptionRequest
import com.clodhub.webshop.api.giftcards.StaffGiftCard
import com.clodhub.webshop.api.memberpricing.MemberPricingHTTP
import com.clodhub.webshop.api.memberpricing.StaffMember
import com.clodhub.webshop.api.openinghours.OpeningHoursHTTP
import com.clodhub.webshop.api.openinghours.ScheduleRequest
import com.clodhub.webshop.api.openinghours.ScheduleSet
import com.clodhub.webshop.api.shop.ScheduleOption
import com.clodhub.webshop.api.staffaccess.ErrorCode
import com.clodhub.webshop.api.staffaccess.SessionRequest
import com.clodhub.webshop.api.staffaccess.StaffAccessHTTP
import com.clodhub.webshop.api.staffaccess.StaffRole
import com.clodhub.webshop.api.staffaccess.StaffSession
import java.io.File
import java.text.DecimalFormatSymbols
import java.time.Duration
import java.time.Instant
import java.util.Currency
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.delay

// Staff mode's secrets on this device, each in its own file through customer-wallet's sealed storage, whose key the Android
// Keystore keeps on this device: the session until it ends, and each role's device mark, which signing out keeps.
class StaffVault(private val place: (String) -> WalletStorage) {
    private val places = ConcurrentHashMap<String, WalletStorage>()

    fun read(name: String): ByteArray? = runCatching { storage(name).load() }.getOrNull()

    fun write(name: String, bytes: ByteArray) {
        runCatching { storage(name).save(bytes) }
    }

    fun remove(name: String) {
        runCatching { storage(name).clear() }
    }

    // A device that never signed in: no session and no marks.
    fun forgetAll() {
        for (name in listOf(SESSION, mark(StaffRole.Staff), mark(StaffRole.Admin))) remove(name)
    }

    private fun storage(name: String): WalletStorage = places.getOrPut(name) { place(name) }

    companion object {
        const val SESSION = "session"

        fun mark(role: StaffRole): String = "device-${role.value}"

        fun device(context: Context): StaffVault =
            StaffVault { EncryptedFileWalletStorage(File(context.filesDir, "staff-$it.sealed"), "com.clodhub.webshop.staff") }

        fun memory(): StaffVault = StaffVault { MemoryWalletStorage() }
    }
}

// Signing staff in with the shop's PIN for their role (POST /staff/sessions). The session's bearer token is kept until it
// ends; the device mark of each answer is sent with the role's next sign-in, so the shop counts this device's wrong PINs on
// their own. Signing out forgets the session and keeps the marks.
class StaffModel(private val client: ShopClient, private val vault: StaffVault, var now: () -> Instant = Instant::now) {
    val desk = DeskModel(client, this)
    val hours = HoursModel(client, this)
    var session by mutableStateOf(vault.read(StaffVault.SESSION)?.let { runCatching { shopJson.decodeFromString(StaffSession.serializer(), it.decodeToString()) }.getOrNull() })
        private set
    var role by mutableStateOf<StaffRole>(StaffRole.Staff)
    var pin by mutableStateOf("")
    var busy by mutableStateOf(false)
    var failure by mutableStateOf<String?>(null)
    // After too many wrong PINs, until when the shop holds this device's sign-ins back (its Retry-After).
    var waitUntil by mutableStateOf<Instant?>(null)
        private set

    init {
        if (session != null && token == null) forget()
    }

    // The session's bearer token, while the session lasts.
    val token: String?
        get() {
            val session = session ?: return null
            return session.token.takeIf { Dates.instant(session.expiresAt)?.isAfter(now()) == true }
        }

    val signedIn: Boolean get() = token != null
    val isAdmin: Boolean get() = signedIn && session?.role == StaffRole.Admin
    val canSignIn: Boolean get() = !busy && pin.isNotEmpty() && waitUntil == null

    suspend fun signIn() {
        if (!canSignIn) return
        busy = true
        failure = null
        val mark = vault.read(StaffVault.mark(role))?.decodeToString()
        try {
            val fetched = client.send(StaffAccessHTTP.Operation.STAFF_SESSION_CREATE.route, SessionRequest(role, pin, client.language, mark), SessionRequest.serializer(),
                StaffSession.serializer())
            vault.write(StaffVault.mark(fetched.value.role), fetched.value.device.toByteArray())
            vault.write(StaffVault.SESSION, fetched.text.toByteArray())
            session = fetched.value
            desk.clear()
            hours.clear()
        } catch (error: Exception) {
            val refusal = ShopError.from(error)
            failure = refusal.message
            val wait = (refusal as? ShopError.Refused)?.retryAfter
            if (refusal.code == ErrorCode.TooManyAttempts.value && wait != null) waitUntil = now().plusSeconds(wait)
        } finally {
            busy = false
            pin = ""
        }
    }

    fun signOut() {
        forget()
        failure = null
    }

    // A staff route's refusal, as its message: UNAUTHORIZED means the shop ended the session, which the app then forgets, and
    // the sign-in shows why.
    fun refused(error: Throwable): String {
        val refusal = ShopError.from(error)
        if ((refusal as? ShopError.Refused)?.status == 401) {
            forget()
            failure = refusal.message
        }
        return refusal.message
    }

    // Waits out the shop's hold, then opens the sign-in again; the sign-in runs it while it shows the wait.
    suspend fun waitOut() {
        val until = waitUntil ?: return
        delay(Duration.between(now(), until).toMillis().coerceAtLeast(0))
        if (waitUntil == until) {
            waitUntil = null
            failure = null
        }
    }

    private fun forget() {
        vault.remove(StaffVault.SESSION)
        session = null
        desk.clear()
        hours.clear()
    }
}

// The desk: a gift card or a member looked up by its typed code, and a card used there, a session of a service card or pack,
// or a typed amount from an amount card, sent in the currency's minor units. What the card has left is the shop's answer. A
// session that has ended is still sent: the shop's refusal says to sign in again.
class DeskModel(private val client: ShopClient, private val staff: StaffModel) {
    enum class Lookup { GIFT_CARD, MEMBER }

    var lookup by mutableStateOf(Lookup.GIFT_CARD)
        private set
    var code by mutableStateOf("")
    var amount by mutableStateOf("")
    var card by mutableStateOf<StaffGiftCard?>(null)
        private set
    var member by mutableStateOf<StaffMember?>(null)
        private set
    // What the last use of the card did.
    var outcome by mutableStateOf<String?>(null)
        private set
    var failure by mutableStateOf<String?>(null)
    var busy by mutableStateOf(false)

    val canLookUp: Boolean get() = !busy && code.isNotBlank()

    // The typed amount in the card's currency's minor units, or null while it is not an amount above zero.
    val typedAmount: Long? get() = card?.balance?.let { TypedMoney.minorUnits(amount, it.currency) }

    fun choose(lookup: Lookup) {
        this.lookup = lookup
        clear(keepCode = true)
    }

    suspend fun lookUp() {
        val code = code.trim()
        val token = staff.session?.token
        if (code.isEmpty() || token == null) return
        busy = true
        clear(keepCode = true)
        try {
            val path = mapOf("code" to code)
            when (lookup) {
                Lookup.GIFT_CARD -> card = client.get(GiftCardsHTTP.Operation.STAFF_GIFT_CARD_GET.route, StaffGiftCard.serializer(), path, bearer = token).value
                Lookup.MEMBER -> member = client.get(MemberPricingHTTP.Operation.STAFF_MEMBER_GET.route, StaffMember.serializer(), path, bearer = token).value
            }
        } catch (error: Exception) {
            failure = staff.refused(error)
        } finally {
            busy = false
        }
    }

    suspend fun useSession() = redeem(null)

    suspend fun takeAmount() {
        redeem(typedAmount ?: return)
    }

    private suspend fun redeem(units: Long?) {
        val card = card ?: return
        val token = staff.session?.token ?: return
        busy = true
        failure = null
        outcome = null
        try {
            val used = client.send(GiftCardsHTTP.Operation.STAFF_GIFT_CARD_REDEEM.route, RedemptionRequest(units, client.language), RedemptionRequest.serializer(),
                Redemption.serializer(), mapOf("code" to card.code), bearer = token).value
            this.card = card.copy(sessionsUsed = used.sessionsUsed, sessionsTotal = used.sessionsTotal, sessionsLeft = used.sessionsLeft,
                balance = used.balance ?: card.balance, status = if (used.fullyRedeemed) GiftCardState.Redeemed else card.status)
            amount = ""
            val taken = used.taken
            val balance = used.balance
            val what = if (taken != null && balance != null) AppText.staffAmountTaken(taken.text, balance.text) else AppText.staffSessionUsed(used.sessionsLeft.toString(), used.sessionsTotal.toString())
            outcome = if (used.fullyRedeemed) "$what ${AppText.staffUsedUp}" else what
        } catch (error: Exception) {
            failure = staff.refused(error)
        } finally {
            busy = false
        }
    }

    fun clear(keepCode: Boolean = false) {
        if (!keepCode) code = ""
        amount = ""
        card = null
        member = null
        outcome = null
        failure = null
    }
}

// For the owner: which of the shop's sets of opening hours is in force (PUT /staff/schedule). The shop is read again after a
// switch, so every screen shows the hours now in force.
class HoursModel(private val client: ShopClient, private val staff: StaffModel) {
    var reload: suspend () -> Unit = {}
    // The hours the owner is asked to confirm.
    var asking by mutableStateOf<ScheduleOption?>(null)
    var switched by mutableStateOf<String?>(null)
        private set
    var failure by mutableStateOf<String?>(null)
    var busy by mutableStateOf(false)

    suspend fun choose(option: ScheduleOption) {
        val token = staff.session?.token ?: return
        busy = true
        failure = null
        switched = null
        try {
            client.send(OpeningHoursHTTP.Operation.SCHEDULE_SET.route, ScheduleRequest(option.id, client.language), ScheduleRequest.serializer(), ScheduleSet.serializer(),
                bearer = token)
            switched = AppText.staffSwitched(option.name ?: option.id)
            reload()
        } catch (error: Exception) {
            failure = staff.refused(error)
        } finally {
            busy = false
        }
    }

    fun clear() {
        asking = null
        switched = null
        failure = null
    }
}

// Money as staff type it at the desk, for the shop in the currency's minor units: digits and one decimal separator, with no
// more decimals than the currency has. The app adds no amounts up and writes none out; the shop's answer does.
object TypedMoney {
    fun fractionDigits(currency: String): Int = runCatching { Currency.getInstance(currency).defaultFractionDigits }.getOrDefault(2).coerceAtLeast(0)

    // The currency's sign, shown before the field.
    fun symbol(currency: String): String = runCatching { Currency.getInstance(currency).getSymbol(Texts.locale) }.getOrDefault(currency)

    // What the empty field shows: a zero with the currency's decimals.
    fun placeholder(currency: String): String {
        val digits = fractionDigits(currency)
        return if (digits > 0) "0$separator${"0".repeat(digits)}" else "0"
    }

    // The device keyboard's decimal separator; a point and a comma are taken as well.
    val separator: Char get() = DecimalFormatSymbols.getInstance(Locale.getDefault()).decimalSeparator

    // What the field keeps of what was typed: digits, then one separator and as many decimals as the currency has.
    fun filtered(typed: String, currency: String): String {
        val digits = fractionDigits(currency)
        val separator = separator
        val whole = StringBuilder()
        var fraction: StringBuilder? = null
        for (char in typed) {
            if (char in '0'..'9') {
                val part = fraction
                if (part != null) {
                    if (part.length < digits) part.append(char)
                } else if (whole.length < 9) {
                    whole.append(char)
                }
            } else if ((char == '.' || char == ',' || char == separator) && fraction == null) {
                fraction = StringBuilder()
            }
        }
        return if (fraction == null || digits == 0) whole.toString() else "$whole$separator$fraction"
    }

    // The typed amount in minor units: "10,5" in euros is 1050 cents. Null when it is not an amount above zero.
    fun minorUnits(typed: String, currency: String): Long? {
        val digits = fractionDigits(currency)
        val parts = typed.trim().split('.', ',', separator)
        if (parts.size > 2 || parts.any { part -> part.any { it !in '0'..'9' } } || parts[0].length > 9 || parts.all { it.isEmpty() }) return null
        if (parts.size == 2 && parts[1].length > digits) return null
        var factor = 1L
        repeat(digits) { factor *= 10 }
        val whole = parts[0].toLongOrNull() ?: 0L
        val fraction = if (parts.size == 2 && digits > 0) parts[1].padEnd(digits, '0').toLong() else 0L
        return (whole * factor + fraction).takeIf { it > 0 }
    }
}
