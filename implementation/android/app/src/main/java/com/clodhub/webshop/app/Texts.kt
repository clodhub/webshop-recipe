package com.clodhub.webshop.app

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.clodhub.androidhost.resolveLanguage
import com.clodhub.bookingcalendar.spokenDate
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.chrono.IsoChronology
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.format.FormatStyle
import java.time.temporal.WeekFields
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

// The app's texts in the shop's language: that language's strings.xml, its placeholders filled by position (AppText, generated
// with the strings, passes them in the order the English text has them).
object Texts {
    // The language the shop answers in, once GET /shop has answered; the shop's texts and the app's then agree. A screen that
    // shows a text is drawn again when it changes.
    var language by mutableStateOf("en")

    // A string resource in a language: the app's resources, or the unit tests' reading of the generated strings.xml.
    @Volatile
    var lookup: (language: String, id: Int) -> String = { _, _ -> "" }

    fun text(id: Int, vararg values: String): String {
        val template = lookup(language, id)
        return if (values.isEmpty()) template.replace("%%", "%") else String.format(Locale.ROOT, template, *values)
    }

    // The shop's language with the device's region, for dates and weekday names.
    val locale: Locale
        get() = runCatching { Locale.Builder().setLanguage(language).setRegion(Locale.getDefault().country).build() }.getOrElse { Locale.forLanguageTag(language) }

    // The language to ask the shop for before it has said which it speaks: the app's (the device's, or the one chosen for
    // this app in the system's settings) when the app has it, else English.
    fun deviceLanguage(context: Context): String =
        resolveLanguage(context.resources.configuration.locales[0].toLanguageTag(), AppText.languages, "en")
}

// The app's own resources in each language asked for.
class ResourceTexts(private val context: Context) : (String, Int) -> String {
    private val resources = ConcurrentHashMap<String, Resources>()

    override fun invoke(language: String, id: Int): String = resources.getOrPut(language) {
        val configuration = Configuration(context.resources.configuration)
        configuration.setLocale(Locale.forLanguageTag(language))
        context.createConfigurationContext(configuration).resources
    }.getString(id)
}

// Dates and times as the shop's API gives them: days YYYY-MM-DD and times HH:MM on the shop's clock, instants in UTC.
object Dates {
    // Whether the device shows times on a 24-hour clock: its own setting (the activity reads DateFormat.is24HourFormat), whatever
    // the shop's language. Every time the app shows follows it.
    @Volatile
    var hour24: () -> Boolean = { true }

    private val formatters = ConcurrentHashMap<String, DateTimeFormatter>()
    private val patternParts = Regex("'(?:[^']|'')*'|([A-Za-z])\\1*|[^A-Za-z']+")

    fun instant(text: String?): Instant? = text?.let { runCatching { Instant.parse(it) }.getOrNull() }

    // A day in full, as booking-calendar reads it to TalkBack: "Monday, 1 March 2027".
    fun day(date: String): String = if (date.length == 10) runCatching { spokenDate(date, Texts.locale) }.getOrDefault(date) else date

    // A time HH:MM on the shop's clock, as the device shows times: 14:30, or 2:30 PM.
    fun time(text: String, hour24: Boolean = this.hour24()): String {
        val time = runCatching { LocalTime.parse(text) }.getOrNull() ?: return text
        return formatter(date = false, time = true, hour24).format(time)
    }

    // An instant on the shop's clock: its date and time, or its date only.
    fun moment(instant: Instant, timeZone: String, time: Boolean = true, hour24: Boolean = this.hour24()): String =
        formatter(date = true, time, hour24).withZone(zone(timeZone)).format(instant)

    // An instant's time on this device's clock.
    fun clock(instant: Instant, hour24: Boolean = this.hour24()): String =
        formatter(date = false, time = true, hour24).withZone(ZoneId.systemDefault()).format(instant)

    // Today on the shop's clock, YYYY-MM-DD.
    fun today(timeZone: String, now: Instant = Instant.now()): String = now.atZone(zone(timeZone)).toLocalDate().toString()

    // The first weekday of the device's region, 0 Sunday to 6 Saturday, as booking-calendar numbers them.
    val firstWeekday: Int
        get() = WeekFields.of(Locale.getDefault()).firstDayOfWeek.value % 7

    private fun zone(timeZone: String): ZoneId = runCatching { ZoneId.of(timeZone) }.getOrDefault(ZoneId.systemDefault())

    // The shop's language writes the date and the time; the device's setting chooses the clock.
    private fun formatter(date: Boolean, time: Boolean, hour24: Boolean): DateTimeFormatter {
        val locale = Texts.locale
        return formatters.getOrPut("$locale $date $time $hour24") {
            val pattern = DateTimeFormatterBuilder.getLocalizedDateTimePattern(if (date) FormatStyle.LONG else null, if (time) FormatStyle.SHORT else null,
                IsoChronology.INSTANCE, locale)
            DateTimeFormatter.ofPattern(if (time) onClock(pattern, hour24) else pattern, locale)
        }
    }

    // A pattern's hours on the clock asked: 00 to 23 with no day period, or 1 to 12 with the period after the time. Quoted text
    // is kept as it is.
    private fun onClock(pattern: String, hour24: Boolean): String {
        val parts = patternParts.findAll(pattern).map { it.value }.toMutableList()
        if (parts.any { it[0] == 'h' || it[0] == 'K' } != hour24) return pattern
        if (!hour24) {
            val last = parts.indexOfLast { it[0] == 'm' || it[0] == 's' }
            for (index in parts.indices) if (parts[index][0] == 'H' || parts[index][0] == 'k') parts[index] = "h"
            if (last >= 0) parts.add(last + 1, "\u00A0a")
            return parts.joinToString("")
        }
        val kept = mutableListOf<String>()
        var dropSpace = false
        for (part in parts) {
            when (part[0]) {
                'h', 'K' -> kept += "HH"
                // The day period goes, with the space beside it.
                'a', 'b', 'B' -> {
                    if (kept.lastOrNull()?.isBlank() == true) kept.removeAt(kept.lastIndex) else dropSpace = true
                    continue
                }
                else -> if (!(dropSpace && part.isBlank())) kept += part
            }
            dropSpace = false
        }
        return kept.joinToString("")
    }
}
