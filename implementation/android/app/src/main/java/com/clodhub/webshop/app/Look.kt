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
import androidx.compose.ui.graphics.toArgb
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

// The theme's colours, corners and type scale over Material's, so Material's own parts (fields, the tab bar, dialogs) wear them.
@Composable
fun ShopLook(content: @Composable () -> Unit) {
    val c = ShopTheme.Colour
    val scheme = if (ShopTheme.DARK) {
        darkColorScheme(primary = c.accent, onPrimary = c.onAccent, primaryContainer = c.raised, onPrimaryContainer = c.text, secondary = c.accentLight,
            background = c.background, onBackground = c.text, surface = c.surface, onSurface = c.text, surfaceVariant = c.raised, onSurfaceVariant = c.textSoft,
            surfaceContainer = c.surface, surfaceContainerHigh = c.raised, surfaceContainerHighest = c.raised, outline = c.border, outlineVariant = c.border,
            error = c.error, onError = c.background)
    } else {
        lightColorScheme(primary = c.accent, onPrimary = c.onAccent, primaryContainer = c.raised, onPrimaryContainer = c.text, secondary = c.accentDark,
            background = c.background, onBackground = c.text, surface = c.surface, onSurface = c.text, surfaceVariant = c.raised, onSurfaceVariant = c.textSoft,
            surfaceContainer = c.surface, surfaceContainerHigh = c.raised, surfaceContainerHighest = c.raised, outline = c.border, outlineVariant = c.border,
            error = c.error, onError = c.surface)
    }
    val s = ShopTheme.Scale
    val typography = Typography(
        displayLarge = s.display.style(), displayMedium = s.display.style(), displaySmall = s.display.style(),
        headlineLarge = s.h1.style(), headlineMedium = s.h1.style(), headlineSmall = s.h2.style(),
        titleLarge = s.h3.style(), titleMedium = s.h4.style(), titleSmall = s.bodyLarge.style().copy(fontWeight = FontWeight.SemiBold),
        bodyLarge = s.body.style(), bodyMedium = s.body.style(), bodySmall = s.bodySmall.style(),
        labelLarge = s.body.style().copy(fontWeight = FontWeight.SemiBold), labelMedium = s.bodySmall.style(), labelSmall = s.caption.style(),
    )
    val r = ShopTheme.Radius
    val shapes = Shapes(extraSmall = RoundedCornerShape(r.sm), small = RoundedCornerShape(r.sm), medium = RoundedCornerShape(r.md),
        large = RoundedCornerShape(r.lg), extraLarge = RoundedCornerShape(r.lg))
    MaterialTheme(colorScheme = scheme, typography = typography, shapes = shapes) {
        CompositionLocalProvider(LocalContentColor provides c.text) { content() }
    }
}

// A step of the theme's type scale in its family; sizes are in sp, so the system's font size applies.
fun ShopTheme.Step.style(): TextStyle = TextStyle(
    fontFamily = if (family == ShopTheme.Family.HEADING) ShopTheme.headingFont else ShopTheme.bodyFont,
    fontWeight = weight, fontSize = size, lineHeight = lineHeight,
)

// 0xAARRGGBB, as android-host's ShellPalette takes colours.
fun Color.argb(): Long = toArgb().toLong() and 0xFFFFFFFFL

@Composable
fun Heading(text: String, modifier: Modifier = Modifier, step: ShopTheme.Step = ShopTheme.Scale.h3, colour: Color = ShopTheme.Colour.textSoft) {
    Text(text, modifier.semantics { heading() }, color = colour, style = step.style())
}

@Composable
fun BodyText(text: String, modifier: Modifier = Modifier, colour: Color = ShopTheme.Colour.text) {
    Text(text, modifier, color = colour, style = ShopTheme.Scale.body.style())
}

@Composable
fun MutedText(text: String, modifier: Modifier = Modifier, colour: Color = ShopTheme.Colour.muted) {
    Text(text, modifier, color = colour, style = ShopTheme.Scale.bodySmall.style())
}

// A screen: its bar with the title, an optional way back and actions, over a scrolling column no wider than reads well on a
// tablet.
@Composable
fun Screen(title: String, onBack: (() -> Unit)? = null, actions: @Composable RowScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().background(ShopTheme.Colour.background)) {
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
    Column(Modifier.fillMaxWidth().background(ShopTheme.Colour.surface).statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().defaultMinSize(minHeight = 56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("back")) {
                    Icon(painterResource(R.drawable.ic_back), contentDescription = AppText.commonBack, tint = ShopTheme.Colour.accent)
                }
            } else {
                Spacer(Modifier.width(12.dp))
            }
            Text(title, Modifier.weight(1f).then(if (title.isEmpty()) Modifier else Modifier.semantics { heading() }), color = ShopTheme.Colour.textSoft,
                style = ShopTheme.Scale.h4.style(), maxLines = 1, overflow = TextOverflow.Ellipsis)
            actions()
        }
        HorizontalDivider(color = ShopTheme.Colour.border)
    }
}

@Composable
fun BarAction(text: String, tag: String, enabled: Boolean = true, onClick: () -> Unit) {
    TextButton(onClick = onClick, enabled = enabled, modifier = Modifier.testTag(tag)) {
        Text(text, color = ShopTheme.Colour.accent, style = ShopTheme.Scale.body.style())
    }
}

@Composable
fun ShopCard(modifier: Modifier = Modifier, onClick: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(ShopTheme.Radius.lg)
    Column(
        modifier.fillMaxWidth().clip(shape).background(ShopTheme.Colour.surface).border(1.dp, ShopTheme.Colour.border, shape)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

@Composable
fun PrimaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(ShopTheme.Radius.md)
    Box(
        modifier.fillMaxWidth().defaultMinSize(minHeight = 50.dp).clip(shape).background(ShopTheme.Colour.accent.copy(alpha = if (enabled) 1f else 0.45f))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = ShopTheme.Colour.onAccent, style = ShopTheme.Scale.h4.style(), textAlign = TextAlign.Center)
    }
}

@Composable
fun SecondaryButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, icon: Int? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(ShopTheme.Radius.md)
    Row(
        modifier.fillMaxWidth().defaultMinSize(minHeight = 48.dp).clip(shape).border(1.dp, ShopTheme.Colour.borderAccent.copy(alpha = if (enabled) 1f else 0.45f), shape)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(painterResource(icon), contentDescription = null, tint = ShopTheme.Colour.accent, modifier = Modifier.size(20.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, color = ShopTheme.Colour.accent.copy(alpha = if (enabled) 1f else 0.45f), style = ShopTheme.Scale.body.style(), textAlign = TextAlign.Center)
    }
}

// A label and its amount, the amount as the shop wrote it, read as one.
@Composable
fun AmountRow(label: String, amount: String, strong: Boolean = false, modifier: Modifier = Modifier) {
    val step = if (strong) ShopTheme.Scale.h4 else ShopTheme.Scale.body
    Row(modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f), color = ShopTheme.Colour.text, style = step.style())
        Spacer(Modifier.width(12.dp))
        Text(amount, color = ShopTheme.Colour.accent, style = step.style())
    }
}

// A state as a label: its name in the shop's language, in a capsule of the state's colour.
@Composable
fun StatusLabel(text: String, modifier: Modifier = Modifier, tone: Color = ShopTheme.Colour.muted) {
    val shape = RoundedCornerShape(percent = 50)
    Text(
        text,
        modifier.clip(shape).background(tone.copy(alpha = 0.2f)).border(1.dp, tone.copy(alpha = 0.7f), shape).padding(horizontal = 10.dp, vertical = 3.dp),
        color = ShopTheme.Colour.text, style = ShopTheme.Scale.bodySmall.style(),
    )
}

@Composable
fun Notice(text: String, tone: Color = ShopTheme.Colour.error) {
    val shape = RoundedCornerShape(ShopTheme.Radius.md)
    Text(
        text,
        Modifier.fillMaxWidth().clip(shape).background(tone.copy(alpha = 0.18f)).border(1.dp, tone.copy(alpha = 0.6f), shape).padding(12.dp).testTag("notice"),
        color = ShopTheme.Colour.text, style = ShopTheme.Scale.bodySmall.style(),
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
        textStyle = ShopTheme.Scale.body.style(), shape = RoundedCornerShape(ShopTheme.Radius.md), colors = fieldColours(),
    )
}

@Composable
fun fieldColours() = ShopTheme.Colour.let { c ->
    OutlinedTextFieldDefaults.colors(focusedTextColor = c.text, unfocusedTextColor = c.text, focusedContainerColor = c.raised, unfocusedContainerColor = c.raised,
        focusedBorderColor = c.accent, unfocusedBorderColor = c.border, focusedLabelColor = c.accent, unfocusedLabelColor = c.muted, cursorColor = c.accent,
        focusedPrefixColor = c.muted, unfocusedPrefixColor = c.muted, focusedPlaceholderColor = c.muted, unfocusedPlaceholderColor = c.muted)
}

// What a screen shows while its answer is on the way, or when it failed.
@Composable
fun LoadingView(modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().defaultMinSize(minHeight = 160.dp).semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center) {
        CircularProgressIndicator(color = ShopTheme.Colour.accent)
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
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = ShopTheme.Colour.accent, modifier = Modifier.size(28.dp)) }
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
