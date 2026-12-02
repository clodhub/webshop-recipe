package com.clodhub.webshop.app

import android.Manifest
import android.graphics.Color
import android.os.Build
import android.text.format.DateFormat
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.lifecycle.ViewModelProvider
import com.clodhub.androidhost.ShellActivity
import com.clodhub.androidhost.ShellPalette
import com.clodhub.theme.ThemeTokens
import com.clodhub.theme.shellPalette
import kotlinx.coroutines.CompletableDeferred

// The one activity: android-host's shell supplies the window and its palette, taken from the look's shell palette; this
// class keeps the app's state across restarts and asks for notifications when the customer wants reminders.
class MainActivity : ShellActivity() {
    override val palette = ThemeTokens.current.shellPalette().let { ShellPalette(it.primary, it.secondary, it.background, it.surface, it.onPrimary) }
    private lateinit var holder: AppHolder
    private var answer: CompletableDeferred<Boolean>? = null
    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        answer?.complete(granted)
        answer = null
    }
    private val askPermission: suspend () -> Boolean = {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            true
        } else {
            val waiting = CompletableDeferred<Boolean>()
            answer = waiting
            askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
            waiting.await()
        }
    }

    override fun onShellCreated() {
        val bars = if (ThemeTokens.current.shellPalette().dark) SystemBarStyle.dark(Color.TRANSPARENT) else SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        Texts.lookup = ResourceTexts(applicationContext)
        Dates.hour24 = { DateFormat.is24HourFormat(applicationContext) }
        holder = ViewModelProvider(this)[AppHolder::class.java]
        if (holder.model == null) {
            Texts.language = Texts.deviceLanguage(this)
            val reminders = ReminderScheduler(applicationContext)
            holder.reminders = reminders
            holder.model = AppModel.live(applicationContext, reminders)
        }
        holder.reminders?.askPermission = askPermission
    }

    @Composable
    override fun Content() {
        ShopLook { RootScreen(holder.model!!) }
    }

    override fun onDestroy() {
        if (::holder.isInitialized && holder.reminders?.askPermission === askPermission) holder.reminders?.askPermission = null
        super.onDestroy()
    }
}
