package com.clodhub.webshop.app

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Shapes
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.clodhub.theme.ThemeFonts
import com.clodhub.theme.ThemeTokens
import com.clodhub.theme.ThemeTypeStepName
import com.clodhub.theme.shellPalette

// The installed look's colour roles (theme 2.0.0, ThemeTokens.current with the primary colour setting applied), by the names
// web-host gives them.
val Color.Companion.surfaceBase: Color get() = Color(ThemeTokens.current.colour.surface.base)
val Color.Companion.surfaceDefault: Color get() = Color(ThemeTokens.current.colour.surface.default)
val Color.Companion.surfaceRaised: Color get() = Color(ThemeTokens.current.colour.surface.raised)
val Color.Companion.textPrimary: Color get() = Color(ThemeTokens.current.colour.text.primary)
val Color.Companion.textSecondary: Color get() = Color(ThemeTokens.current.colour.text.secondary)
val Color.Companion.textMuted: Color get() = Color(ThemeTokens.current.colour.text.muted)
val Color.Companion.actionPrimary: Color get() = Color(ThemeTokens.current.colour.action.primary)
val Color.Companion.actionOnPrimary: Color get() = Color(ThemeTokens.current.colour.action.onPrimary)
val Color.Companion.actionPrimaryHover: Color get() = Color(ThemeTokens.current.colour.action.primaryHover)
val Color.Companion.actionPrimaryPressed: Color get() = Color(ThemeTokens.current.colour.action.primaryPressed)
val Color.Companion.borderDefault: Color get() = Color(ThemeTokens.current.colour.border.default)
val Color.Companion.statusError: Color get() = Color(ThemeTokens.current.colour.status.error)
val Color.Companion.statusSuccess: Color get() = Color(ThemeTokens.current.colour.status.success)
val Color.Companion.statusWarning: Color get() = Color(ThemeTokens.current.colour.status.warning)
val Color.Companion.statusInfo: Color get() = Color(ThemeTokens.current.colour.status.info)

// The look's colours, corners and type scale over Material's, so Material's own parts (fields, the tab bar, dialogs) wear them:
// the colour scheme is the look's shell palette, each role drawn on its ground.
@Composable
fun ShopLook(content: @Composable () -> Unit) {
    val p = ThemeTokens.current.shellPalette()
    val scheme = (if (p.dark) darkColorScheme() else lightColorScheme()).copy(
        primary = Color(p.primary), onPrimary = Color(p.onPrimary), primaryContainer = Color(p.primaryContainer),
        onPrimaryContainer = Color(p.onPrimaryContainer), secondary = Color(p.secondary), onSecondary = Color(p.onSecondary),
        background = Color(p.background), onBackground = Color(p.onBackground), surface = Color(p.surface), onSurface = Color(p.onSurface),
        surfaceVariant = Color(p.surfaceVariant), onSurfaceVariant = Color(p.onSurfaceVariant), surfaceContainer = Color(p.surfaceContainer),
        surfaceContainerHigh = Color(p.surfaceContainerHigh), surfaceContainerHighest = Color(p.surfaceContainerHighest),
        outline = Color(p.outline), outlineVariant = Color(p.outlineVariant), error = Color(p.error), onError = Color(p.onError),
    )
    val typography = Typography(
        displayLarge = ThemeTypeStepName.display.style(), displayMedium = ThemeTypeStepName.display.style(),
        displaySmall = ThemeTypeStepName.display.style(), headlineLarge = ThemeTypeStepName.title.style(),
        headlineMedium = ThemeTypeStepName.title.style(), headlineSmall = ThemeTypeStepName.heading.style(),
        titleLarge = ThemeTypeStepName.subheading.style(), titleMedium = ThemeTypeStepName.label.style(),
        titleSmall = ThemeTypeStepName.bodyLarge.style().copy(fontWeight = FontWeight.SemiBold), bodyLarge = ThemeTypeStepName.body.style(),
        bodyMedium = ThemeTypeStepName.body.style(), bodySmall = ThemeTypeStepName.bodySmall.style(),
        labelLarge = ThemeTypeStepName.body.style().copy(fontWeight = FontWeight.SemiBold), labelMedium = ThemeTypeStepName.bodySmall.style(),
        labelSmall = ThemeTypeStepName.caption.style(),
    )
    val r = ThemeTokens.current.radius
    val shapes = Shapes(extraSmall = RoundedCornerShape(r.tag.dp), small = RoundedCornerShape(r.tag.dp), medium = RoundedCornerShape(r.control.dp),
        large = RoundedCornerShape(r.panel.dp), extraLarge = RoundedCornerShape(r.panel.dp))
    MaterialTheme(colorScheme = scheme, typography = typography, shapes = shapes) {
        CompositionLocalProvider(LocalContentColor provides Color.textPrimary) { content() }
    }
}

// A step of the look's type scale in its family, with the compact size on a narrow window; sizes are in sp, so the system's
// font size applies.
@Composable
fun ThemeTypeStepName.style(): TextStyle = ThemeFonts.style(this)

@Composable
fun Heading(text: String, modifier: Modifier = Modifier, step: ThemeTypeStepName = ThemeTypeStepName.subheading, colour: Color = Color.textSecondary) {
    Text(text, modifier.semantics { heading() }, color = colour, style = step.style())
}

@Composable
fun BodyText(text: String, modifier: Modifier = Modifier, colour: Color = Color.textPrimary) {
    Text(text, modifier, color = colour, style = ThemeTypeStepName.body.style())
}

@Composable
fun MutedText(text: String, modifier: Modifier = Modifier, colour: Color = Color.textMuted) {
    Text(text, modifier, color = colour, style = ThemeTypeStepName.bodySmall.style())
}

// A screen: its bar with the title, an optional way back and actions, over a scrolling column no wider than reads well on a
// tablet.
@Composable
fun Screen(title: String, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(Color.surfaceBase)) {
        TopBar(title, onBack, actions)
        Box(Modifier.weight(1f).fillMaxWidth().imePadding(), contentAlignment = Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max = 680.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                content = content,
            )
        }
    }
}

@Composable
fun TopBar(title: String, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Column(Modifier.fillMaxWidth().background(Color.surfaceDefault).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("back")) {
                    Icon(painterResource(R.drawable.ic_back), contentDescription = AppText.commonBack, tint = Color.actionPrimary)
                }
            } else {
                Spacer(Modifier.width(12.dp))
            }
            Text(title, Modifier.weight(1f).then(if (title.isEmpty()) Modifier else Modifier.semantics { heading() }), color = Color.textSecondary,
                style = ThemeTypeStepName.label.style(), maxLines = 1, overflow = TextOverflow.Ellipsis)
            actions()
        }
        HorizontalDivider(color = Color.borderDefault)
    }
}

@Composable
fun BarAction(text: String, tag: String, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = enabled, modifier = Modifier.testTag(tag)) {
        Text(text, color = Color.actionPrimary, style = ThemeTypeStepName.body.style())
    }
}

@Composable
fun ShopCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(ThemeTokens.current.radius.panel.dp)
    Column(
        modifier.fillMaxWidth().clip(shape).background(Color.surfaceDefault).border(1.dp, Color.borderDefault, shape)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(ThemeTokens.current.radius.control.dp)
    Box(
        modifier.fillMaxWidth().defaultMinSize(minHeight = 50.dp).clip(shape).background(Color.actionPrimary.copy(alpha = if (enabled) 1f else 0.45f))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = Color.actionOnPrimary, style = ThemeTypeStepName.label.style(), textAlign = TextAlign.Center)
    }
}

@Composable
fun SecondaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, icon: Int? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(ThemeTokens.current.radius.control.dp)
    Row(
        modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).clip(shape).border(1.dp, Color.actionPrimary.copy(alpha = if (enabled) 1f else 0.45f), shape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(painterResource(icon), contentDescription = null, tint = Color.actionPrimary, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, color = Color.actionPrimary.copy(alpha = if (enabled) 1f else 0.45f), style = ThemeTypeStepName.body.style(), textAlign = TextAlign.Center)
    }
}

// A label and its amount, the amount as the shop wrote it, read as one.
@Composable
fun AmountRow(label: String, amount: String, strong: Boolean = false, modifier: Modifier = Modifier) {
    val step = if (strong) ThemeTypeStepName.label else ThemeTypeStepName.body
    Row(modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), color = Color.textPrimary, style = step.style())
        Spacer(Modifier.width(12.dp))
        Text(amount, color = Color.actionPrimary, style = step.style())
    }
}

// A state as a label: its name in the shop's language, in a capsule of the state's colour.
@Composable
fun StatusLabel(text: String, modifier: Modifier = Modifier, tone: Color = Color.textMuted) {
    val shape = RoundedCornerShape(percent = 50)
    Text(
        text,
        modifier.clip(shape).background(tone.copy(alpha = 0.2f)).border(1.dp, tone.copy(alpha = 0.7f), shape).padding(horizontal = 10.dp, vertical = 3.dp),
        color = Color.textPrimary, style = ThemeTypeStepName.bodySmall.style(),
    )
}

@Composable
fun Notice(text: String, tone: Color = Color.statusError) {
    val shape = RoundedCornerShape(ThemeTokens.current.radius.control.dp)
    Text(
        text,
        Modifier.fillMaxWidth().clip(shape).background(tone.copy(alpha = 0.18f)).border(1.dp, tone.copy(alpha = 0.6f), shape).padding(12.dp).testTag("notice"),
        color = Color.textPrimary, style = ThemeTypeStepName.bodySmall.style(),
    )
}

enum class FieldKind { NAME, PHONE, EMAIL, CODE, REFERENCE, SECRET, PLAIN }

// A labelled text field in the theme's colours; TalkBack reads its label. With onSubmit, the keyboard's action key sends what
// was typed.
@Composable
fun ShopField(label: String, value: String, onValueChange: (String) -> Unit, tag: String, kind: FieldKind = FieldKind.PLAIN, modifier: Modifier = Modifier,
              onSubmit: (() -> Unit)? = null) {
    val keyboard = when (kind) {
        FieldKind.NAME -> KeyboardOptions(capitalization = KeyboardCapitalization.Words, imeAction = ImeAction.Next)
        FieldKind.PHONE -> KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Next)
        FieldKind.EMAIL -> KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false, imeAction = ImeAction.Next)
        FieldKind.CODE -> KeyboardOptions(keyboardType = KeyboardType.Ascii, capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false, imeAction = ImeAction.Done)
        FieldKind.REFERENCE -> KeyboardOptions(keyboardType = KeyboardType.Ascii, capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false, imeAction = ImeAction.Search)
        FieldKind.SECRET -> KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Go)
        FieldKind.PLAIN -> KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)
    }
    OutlinedTextField(
        value = value, onValueChange = onValueChange, modifier = modifier.fillMaxWidth().testTag(tag),
        label = { Text(label) }, singleLine = kind != FieldKind.PLAIN, maxLines = if (kind == FieldKind.PLAIN) 4 else 1,
        keyboardOptions = keyboard, keyboardActions = onSubmit?.let { submit -> KeyboardActions(onAny = { submit() }) } ?: KeyboardActions.Default,
        visualTransformation = if (kind == FieldKind.SECRET) PasswordVisualTransformation() else VisualTransformation.None,
        textStyle = ThemeTypeStepName.body.style(), shape = RoundedCornerShape(ThemeTokens.current.radius.control.dp), colors = fieldColours(),
    )
}

@Composable
fun fieldColours() = OutlinedTextFieldDefaults.colors(focusedTextColor = Color.textPrimary, unfocusedTextColor = Color.textPrimary,
    focusedContainerColor = Color.surfaceRaised, unfocusedContainerColor = Color.surfaceRaised, focusedBorderColor = Color.actionPrimary,
    unfocusedBorderColor = Color.borderDefault, focusedLabelColor = Color.actionPrimary, unfocusedLabelColor = Color.textMuted,
    cursorColor = Color.actionPrimary, focusedPrefixColor = Color.textMuted, unfocusedPrefixColor = Color.textMuted,
    focusedPlaceholderColor = Color.textMuted, unfocusedPlaceholderColor = Color.textMuted)

// What a screen shows while its answer is on the way, or when it failed.
@Composable
fun LoadingView(modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().defaultMinSize(minHeight = 160.dp).semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center) {
        CircularProgressIndicator(color = Color.actionPrimary)
        Spacer(Modifier.size(8.dp))
        MutedText(AppText.commonLoading)
    }
}

@Composable
fun FailureView(message: String, retry: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Notice(message)
        SecondaryButton(AppText.commonRetry, Modifier.testTag("retry"), onClick = retry)
    }
}

@Composable
fun Busy() {
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Color.actionPrimary, modifier = Modifier.size(28.dp)) }
}

// Opens an address outside the app: web pages in the default browser, mail, phone and maps in their apps. False when no app
// takes it.
fun openOutside(context: Context, address: String, browsable: Boolean = true): Boolean {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (browsable) intent.addCategory(Intent.CATEGORY_BROWSABLE)
    return try {
        context.startActivity(intent)
        true
    } catch (ignored: ActivityNotFoundException) {
        false
    }
}
