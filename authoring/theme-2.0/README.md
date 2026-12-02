# Theme 2.0.0 and animated background 1.0.0: contract drafts

Drafts for ClodHub's review of the shared theme class (root `.opencode/knowledge/backlog.md`, "Shared theme class: contract drafting"). Nothing here is published or installed.

| File | What it is |
|---|---|
| `theme.json` | `com.clodhub/theme` 2.0.0, OpenRPC 1.3.2 |
| `theme.tokens.schema.json` | The token file a theme component ships, JSON Schema 2020-12 (`com.clodhub/theme-tokens`) |
| `animated-background.json` | `com.clodhub/animated-background` 1.0.0, OpenRPC 1.3.2 |
| `examples/noir.tokens.json`, `ivory.tokens.json`, `sage.tokens.json` | The web shop's three looks, from site-theme's `themes.ts`, with their fonts and compact type sizes |
| `examples/night.tokens.json`, `contrast-night.tokens.json` | OurPoker's `night` from `theme` and from `theme-high-contrast`, today's game and background colours carried as extras |
| `examples/daylight.tokens.json` | A light OurPoker look with the ten core colours only: the theme derives its optional roles, the consumers their own defaults |
| `examples/recipe-selection.json` | Both recipes' look question, `theme` slot and `theme` job under the current job rules, OurPoker's as its real recipe has them (`classes/prepare_ourpoker_theme_recipe.py`), with checked outcomes |
| `examples/ourpoker-background.json` | An example, not the contract: where OurPoker shows the animated background, the scenes and glyphs it passes, and the settings it runs with |

## 1. Decisions

### 1.1 One look per component

- Each look is its own provider of `com.clodhub/theme` 2.0.0, filling the slot `theme` in both recipes; there is no separate `theme-look` port. A provider ships one look: `theme.tokens.json` and its fonts under `fonts/`, both below the component's folder (`components/<slot>/`). The providers' shared renderer copies are generated from a common source and checked by the class.
- The providers, as `classes/prepare_theme_candidates.py` names them: `theme` (night), `theme-high-contrast` (contrast-night), `theme-daylight`, `theme-noir`, `theme-ivory` and `theme-sage`.
- The `look` answer selects the provider through the `theme` job, whose candidates carry `includedWhen` conditions (`examples/recipe-selection.json`); the question has no effects.
- The class has one setting, `primaryColour` (label grammar, not required), a brand colour written `hex C9A84C`. Each provider declares its default, `none`, in its manifest (`component.json`) and its visual definition (`visual/definition.json`). The web shop's `accentColour` question sets it.
- Proposed `theme-class` 2.0.0: provides `com.clodhub/theme` 2.0.0 with today's module map (web and windows `web/index.ts`, server `server/index.ts`, android `android/src/main/java`, ios, macos and tvos `apple/Sources`); requires nothing; settings `primaryColour` only.
- Proposed `animated-background-class` 1.0.0: provides `com.clodhub/animated-background` 1.0.0 (web, windows, android, ios, macos, tvos); requires `com.clodhub/theme` 2.0.0; settings `style` (slug), `density` and `speed` (integers).

### 1.2 The token file

- The Design Tokens Format Module 2025.10, limited to what every platform reads the same way:
  - every token carries `$type`; groups carry only `$description`;
  - colours use the Color module's object form, sRGB only, with `hex` required and agreeing with `components`, and `alpha` optional: any number from 0 to 1, which every platform uses as one byte, `floor(alpha × 255 + 0.5)` (1.7);
  - aliases appear only in type steps (`"{font.heading}"`, `"{font.body}"`).
- Groups: `colour`, `font`, `type`, `space`, `radius`, `shadow`, `motion`, and `$extensions["com.clodhub.theme"]` with `name`, `scheme` (`dark` or `light`) and `fonts` (the font records).
- Token names are the semantic paths of ClodHub's plan (`papers/library-sourcing-and-population-plan.md`, section 2), `colour` spelt the British way: `colour.text.primary`, `colour.surface.default`, `colour.action.primary`, `colour.status.error`, `space.control.gap`, `type.heading`, `motion.duration.short`.
- The shape is closed except `colour.extra`: an unknown group or role elsewhere is refused, so every consumer can rely on every general path.

### 1.3 Colour roles

General roles. Core roles are required; optional ones get the default in 1.4 when the file leaves them out.

| Path | Kind | Meaning |
|---|---|---|
| `colour.surface.base` | core, opaque | Behind everything: the page, window or screen |
| `colour.surface.default` | core | Panels, cards, bars and sheets on the base |
| `colour.surface.raised` | optional | A step up from a panel: fields, selected rows, chips |
| `colour.text.primary` | core | Body text and headings |
| `colour.text.secondary` | optional | Text one step softer: bar titles, second lines |
| `colour.text.muted` | core | Hints, captions, placeholders, disabled labels; and the boundary that identifies a control: a field's outline, a checkbox, a radio button |
| `colour.action.primary` | core, opaque | Buttons, links, selection, focus, and text drawn in it |
| `colour.action.onPrimary` | core, opaque | Text and icons on the primary colour |
| `colour.action.primaryHover` | optional, opaque | The primary colour under a pointer: a fill under onPrimary, or text |
| `colour.action.primaryPressed` | optional, opaque | The primary colour while pressed: a fill under onPrimary, or text |
| `colour.border.default` | core | Decorative only: dividers and the edges of panels and cards |
| `colour.status.error`, `.success`, `.warning` | core | Errors and refusals; done and confirmed; needs attention |
| `colour.status.info` | optional | Neutral notices |

Extras: `colour.extra.<name>` holds optional named colours for particular consumers. The class keeps no closed list of names: each consumer documents the camel case names it reads. The theme passes extras on and derives none; the defaults belong to the consumers, each reading an extra with `extraColour` and deriving its own default from the core roles when the look leaves it out. The names already tested are kept:

| Extra | Documented by | Default when absent |
|---|---|---|
| `table`, `tableEdge` | table-layout | section 3 |
| `paper`, `paperText`, `paperAccent` | card-graphics | section 3 |
| `backgroundGlyph`, `backgroundGlow`, `backgroundSpeck` | animated-background | 1.13 |

Game colours are not theme roles: a new trade needs no new theme version, and a shop look fills a poker slot as it is.

### 1.4 Derived roles and colour helpers

`resolveTokens` (and Swift and Kotlin `ThemeTokens.resolved`) fills every optional general role the file leaves out, in this order. `Tokens.derived` lists the derived paths; it never holds an extra.

Terms, each computed with 64-bit floating-point numbers in the order written, with no tolerance added:
- B is `colour.surface.base`; S is `colour.surface.default` over B.
- "Over" draws a colour with alpha on an opaque ground, per channel `floor(colour × a + ground × (1 - a) + 0.5)`, `a` the alpha byte (1.7) ÷ 255.
- mix(x, y, t) is per channel `floor(x + (y - x) × t + 0.5)`.
- Lightness is HSL's, by CSS Color 4's sample code as published, `rgbToHsl` and `hslToRgb` (sections 7.1 and 7.2):
  - `adjustLightness(colour, delta)` takes `rgbToHsl` of the channel bytes ÷ 255, a hue of NaN (which the code gives a grey) read as 0; its lightness ÷ 100, plus delta, kept within 0.05 to 0.95, goes × 100 into `hslToRgb` with the same hue and saturation;
  - `withLightness(colour, lightness)` passes lightness × 100 the same way;
  - each channel becomes the byte `floor(v × 255 + 0.5)`.

  Greys take the same path as every other colour: `#282828` lowered by 0.1 gives `#0e0e0e`, its channel 14.5 in exact arithmetic but just below in 64-bit floating point. `checks/fixtures/hsl.json` holds every grey at ±0.1 and ±0.2, and coloured cases whose exact channel is a half.

| Role | Default |
|---|---|
| `surface.raised` | mix(S, `text.primary` over S, 0.08) |
| `text.secondary` | `text.primary`, its alpha included |
| `action.primaryHover` | `action.primary` with its lightness raised by 0.1 on a dark look or lowered by 0.1 on a light one, then limited to 0.05 to 0.95 |
| `action.primaryPressed` | the same with 0.2 |
| `status.info` | `action.primary` |

Every derived colour but `text.secondary` is opaque.

The rule fixes the direction, not the contrast. Whether a derived colour reads depends on the look: on its surfaces; on `onPrimary`, which may be lighter or darker than the primary colour; and on the limit, which gives a primary with lightness above 0.95 a darker hover on a dark look, and one below 0.05 a lighter hover on a light look. So derived colours are checked like written ones, in the readable pairs of 1.6:

- **A look:** when a derived colour fails a pair, the look is refused. `validateTokenFile` names the pair and marks the colour derived, and `resolveTokens` throws `InvalidTokenFile`. The look can then state that colour itself.
- **A primary colour setting:** the setting drops the file's hover and pressed colours, and onPrimary is chosen to read on the primary, hover and pressed colours (1.5). When a pair still fails, such as a derived hover or pressed colour as text on a surface, the setting is refused with `UnreadableTheme`; stating hover and pressed in the file does not help.

No example meets either case; the fixtures of section 4, check 3, do.

The colour helpers consumers use for their own defaults, the same on the web, in Swift and in Kotlin:

| Helper | Gives |
|---|---|
| `extraColour(tokens, name)` | the extra, or nothing when the look has none of that name |
| `colourOver(colour, ground)` | the colour drawn over an opaque ground |
| `colourMix(from, to, amount)` | mix(from, to, amount) |
| `adjustLightness(colour, delta)` | lightness plus delta, kept within 0.05 to 0.95 |
| `withLightness(colour, lightness)` | the colour at that lightness |
| `contrastRatio(foreground, ground)` | the exact contrast ratio (1.6), the foreground drawn over the ground first |
| `moreReadable(first, second, ground)` | whichever reads better on the ground, the first on a tie |

Derived roles in the examples (validation run):

| Look | Derived with the file as written | With core colours only |
|---|---|---|
| noir | none | raised `#2c2c2c`, hover `#d5bb73`, pressed `#e1ce9a` |
| ivory | none | raised `#ededec`, hover `#68432d`, pressed `#452c1d` |
| sage | none | raised `#eceded`, hover `#325139`, pressed `#1f3123` |
| night | raised `#2a2425`, hover `#e8c785`, pressed `#f0dbb0` | the same |
| contrast-night | raised `#272727`, hover `#ffdf3d`, pressed `#ffe770` | the same |
| daylight | raised `#ededec`, hover `#144332`, pressed `#081c15` | the same |

Where derived, secondary is the primary text colour and info the primary colour.

### 1.5 The primary colour setting

- Exactly `none`, the empty value or `{{primaryColour}}` (a value clod has not rendered): no change. Case and spaces count, so `None`, ` none` and `{{ primaryColour }}` are refused like any other value that is not a colour.
- `hex rrggbb` (also `#rrggbb`, `rrggbb`; any case, spaces around allowed): it replaces `colour.action.primary`. The file's hover and pressed colours are dropped and derived from the new colour (1.4), and so is info when the file leaves it out. Then `colour.action.onPrimary`:
  - the look's own stays when it reads at 4.5:1 on the primary, hover and pressed colours;
  - else it becomes black or white, whichever has the higher lowest ratio on the three (white on a tie);
  - when neither reaches 4.5:1 on all three, the setting is refused, the error's pairs being those of that higher one.
- Anything else is refused. So is a colour with which a readable pair of the result falls short, the derived hover and pressed included: the minimum stays 4.5:1, as for all text drawn in the primary colour. The web shop accepts that a low-contrast accent is refused: `hex 2F7F86` on sage, accepted today, now reads at 4.27:1 and is refused.
- Every platform refuses the same values with the same error, code and data, and none falls back to the look's own primary colour:

  | Refused | Error | Data |
  |---|---|---|
  | a value that is not a colour (`hex C9A84`) | `InvalidColour`, code 2 | the value as given |
  | a readable pair falls short | `UnreadableTheme`, code 3 | the failing pairs in `readablePairs` order, ratios rounded down to two decimals |

  | Platform | Call | Refusal |
  |---|---|---|
  | TypeScript | `resolveTokens(file, settings)`, `tokens()`, `parseColourSetting` | throws `ThemeError`, with `name`, `code` and `data` |
  | Swift | `ThemeTokens.resolved(primaryColour:) throws(ThemeError)`, `ThemeColour.setting(_:)` | `ThemeError.invalidColour(value:)` or `.unreadableTheme(pairs:)` |
  | Kotlin | `ThemeTokens.resolved(primaryColour)`, `parseColourSetting` | throws `ThemeException`, whose `error` is the sealed class `ThemeError`: `InvalidColour(value)` or `UnreadableTheme(pairs)` |

  `resolveTokens` also throws `InvalidTokenFile`, code 1, for a file that does not validate, its data `validateTokenFile`'s sentences, each starting `Rule N: ` (1.12). Swift and Kotlin carry the installed look, which its build has validated, so they meet only the two refusals above.
- The build refuses first: every platform's build calls `tokens()` for its host (section 3), so a refused setting stops it. `ThemeTokens.current` resolves the installed setting with `ThemeTokens.resolved`; should it still meet a refused one, Swift stops the program (`try!`) and Kotlin throws `ThemeException`.

### 1.6 Readable text

Contrast ratio as the Web Content Accessibility Guidelines 2 define it, computed with 64-bit floating-point numbers:
- a channel byte's linear value, with `v = byte / 255`: `v / 12.92` when `v ≤ 0.04045`, else `((v + 0.055) / 1.055)` to the power 2.4. The 256 values are in `checks/fixtures/linear.json`, computed once and written with 17 significant digits; the reference and every check take luminance from them, never from a power function;
- luminance: `0.2126 × R + 0.7152 × G + 0.0722 × B`, added left to right, R, G and B the linear values;
- the ratio: `(lighter + 0.05) / (darker + 0.05)`.

`readablePairs` gives the exact ratio, and a pair passes when it is at least the minimum. Only messages and `UnreadableTheme`'s data show it rounded down to two decimals, `floor(r × 100) / 100`, as this document does. A foreground with alpha is drawn over its ground first; the grounds are opaque: the panel over the base, the raised colour over the panel.

| Foreground | Drawn on | Minimum |
|---|---|---|
| `text.primary`, `text.secondary`, `text.muted`, `action.primary`, `action.primaryHover`, `action.primaryPressed` | `surface.base`, `surface.default`, `surface.raised` | 4.5 |
| `action.onPrimary` | `action.primary`, `action.primaryHover`, `action.primaryPressed` | 4.5 |
| `status.error`, `.success`, `.warning`, `.info` | `surface.base`, `surface.default` | 4.5 |

That is 29 pairs, all passing in every example, as written and with core colours only (lowest: ivory's `status.warning` on the base, 4.60). Not checked: `border.default`, which is decorative only (1.3), status colours on raised surfaces, and extras, whose consumers check their own pairs (section 3).

The palette's `outline`, `text.muted` drawn over the panel, is not a pair: rule 8 checks it at 3:1 (1.12).

### 1.7 Units and platforms

| Value | In the file | Web | Apple | Android |
|---|---|---|---|---|
| Colour | sRGB object, `hex` and `alpha` (any number from 0 to 1, 1 when absent) | `#rrggbb` or `#rrggbbaa`, `aa` the alpha byte; byte ÷ 255 where CSS takes an `rgb()` alpha; `-rgb` companions drawn over the base | `ThemeColour` (0 to 1), its alpha byte ÷ 255; `Color(.sRGB, ...)` | `0xAARRGGBB` `Long`, `AA` the alpha byte; `Color(Long)` |
| Length (`space`, `radius`, shadow lengths) | `px` | px | points, 1 px = 1 pt | dp, 1 px = 1 dp |
| Letter spacing | `px` | px | points (`tracking`) | sp |
| Type size | `rem` | rem | 16 pt per rem at the default text size, scaled by Dynamic Type relative to the step's text style (1.8; on Apple TV, display's is title1) | 16 sp per rem |
| Compact type size | `rem`, optional | below 600px wide (`renderCss`) | the compact horizontal size class | windows narrower than 600dp |
| Font weight | 1 to 1000 | `font-weight` | the wght axis value; the nearest `Font.Weight` | `FontWeight(n)`, `FontVariation.weight(n)` |
| Line height | a multiple of the size | unitless `line-height` | `lineSpacing` = size × multiple - the font's own line height | size × multiple, in sp |
| Duration | `ms` or `s`, taken as whole milliseconds on every platform: `floor(value + 0.5)` from `ms`, `floor(value × 1000 + 0.5)` from `s`, with 64-bit floating-point numbers | ms | seconds, the milliseconds ÷ 1000 | milliseconds |
| Easing | `cubicBezier` | `cubic-bezier()` | `Animation.timingCurve(...)` | `CubicBezierEasing(...)` |
| Shadow | shadow objects | `box-shadow` | `.shadow(color:radius:x:y:)`, radius = blur ÷ 2, spread not drawn | `Modifier.dropShadow` with `Shadow(radius = blur, spread, offset, color)` |

**The alpha byte.** Every platform uses a colour's alpha, shadow colours included, as one byte: `floor(alpha × 255 + 0.5)`, computed with 64-bit floating-point numbers. Every platform value and "over" (1.4) come from that byte, never from the written alpha: 0.349 gives 89 (88.995 rounds up), 0.5 gives 128, 0 gives 0 and 1 gives 255.

### 1.8 Type scale

Nine steps, each a `typography` token: family (`{font.heading}` or `{font.body}`), size in rem, weight, letter spacing, line height.

| Step | Meaning | Apple text style (`UIFont.TextStyle`) | site-theme step | OurPoker step |
|---|---|---|---|---|
| `display` | The largest text: a hero line | largeTitle (title1 on Apple TV) | display | display |
| `title` | A page or screen title | title1 | h1 | title |
| `heading` | A section heading | title2 | h2 | (none: 1.25rem) |
| `subheading` | A heading inside a section | title3 | h3 | subtitle |
| `label` | Bar titles, button text, strong amounts | headline | h4 | (none: body size, 600) |
| `bodyLarge` | Lead paragraphs | body | body-lg | (none: 1.0625rem) |
| `body` | Running text | body | body | body |
| `bodySmall` | Second lines, dense lists | subheadline | body-sm | small |
| `caption` | Captions and small print | caption1 | caption | caption |

- Apple TV has no largeTitle: there, display scales with title1 and keeps its own size.
- OurPoker's six sizes become rem (points ÷ 16); the table gives the three steps it lacks. No OurPoker consumer reads the type scale today.
- **Compact sizes:** a step may carry `$extensions["com.clodhub.theme"].compactFontSize`, its size on a narrow window; without it, the regular size applies there too.
  - On the web, `renderCss` switches `--type-<step>-size` to the compact size below 600px.
  - On Apple, `ThemeFonts.font(step, compact:)` and the view modifier `themeFont(_:)` use it in the compact horizontal size class.
  - On Android, `ThemeFonts.style(step)` uses it in windows narrower than 600dp.
- The shop's looks set display 34, title 28, heading 22 and subheading 20 points (2.125, 1.75, 1.375 and 1.25rem), close to the platforms' own (Apple's large title, title, title 2 and title 3). Subheading's is set so it stays below heading's: its regular 24 would otherwise show above heading's 22 on a phone. OurPoker's looks set none.

### 1.9 Spacing, radii, shadows, motion

| Token | Meaning | OurPoker today | Shop looks (added) |
|---|---|---|---|
| `space.inline.gap` | Between an icon and its text | spacing.xs 4 | 4 |
| `space.control.gap` | Between neighbouring controls and list items | spacing.sm 8 | 8 |
| `space.control.padding` | Inside buttons, fields, notices | spacing.md 12 | 12 |
| `space.panel.padding` | Inside panels and cards | spacing.lg 16 | 16 |
| `space.section.gap` | Between sections of a screen | spacing.xl 24 | 24 |

- Radii: `radius.tag` (tags, badges), `radius.control` (buttons, fields, notices), `radius.panel` (panels, cards, dialogs), `radius.pill` (fully rounded ends). From site-theme's sm, md, lg, full and OurPoker's sm, md, lg, pill.
- Shadows: `shadow.raised` (cards and buttons at rest), `shadow.floating` (menus, popovers, bars that stay while the page scrolls), `shadow.overlay` (dialogs and sheets). From site-theme's sm, md, lg. The night and contrast-night looks get noir's dark shadows, since OurPoker's looks had none; daylight gets the light looks' shadows in its own text colour.
- Motion:
  - durations `motion.duration.short` (presses, hovers, switches: 150ms), `.medium` (panels appearing: 250ms) and `.long` (screen changes, dealing or turning a card: 400ms);
  - easings `motion.easing.standard` (0.2, 0, 0, 1), `.enter` (0, 0, 0, 1) and `.exit` (0.3, 0, 1, 1);
  - under reduced motion, `renderCss` sets the durations to 0ms and native consumers skip movement.

### 1.10 Fonts

A font record (`FontRecord`) per packaged family:

- `family`, and `fallbacks`: the names after it in every stack that names it, ending with a generic family.
- `files`, each with:
  - `packaged`: its path in the package;
  - `installed`: below `components/<slot>/`, always `fonts/<folder>/<file>`;
  - `format` (truetype, opentype or woff2) and `sha256`;
  - `postScriptName`, from the file's name table;
  - `style`;
  - `weight`: min and max, the wght axis range when the file has one, else a single weight;
  - `axes`: every axis with its default;
  - `platforms`: Apple and Android load TrueType and OpenType only.
- `licence`: the SPDX identifier, the licence text beside the files (packaged and installed, the installed name ending in `.txt` or `.md`), its copy under `notices/`, its sha256, the copyright line, and the names the licence reserves. A converted or subset file must not carry those names, under the SIL Open Font Licence.
- `source`: repository, revision, path and package URL.

Rules 3 to 5 of 1.12 tie the records to the stacks and the type steps. A packaged family is the first name of its stack, so every platform shows the same family.

| Platform | Where the files go | How the theme loads them | Without a packaged family |
|---|---|---|---|
| Web | the application passes `fontFiles(tokens(), "web")` to web-host as `fonts`; web-host checks each file's and licence's digest and copies the bytes to their destinations, in web and desktop builds. An application without web-host copies the same list below its public folder | `fontFaceRules(tokens())`, which the application passes to web-host as `fontCss`: web-host writes it to `theme-fonts.css` at the build's root and links that from the page head. Without web-host, `fontFaceRules(tokens(), "/")` in the head | the stack, name by name |
| Apple | the application passes `fontFiles(tokens(), "apple")` to apple-host's `renderApple` as `fonts`; on every build apple-host's copy step checks each digest and copies the files and licences into the bundle's `clod-theme-assets/` folder, and Info.plist lists each font file in `UIAppFonts` | the system registers the fonts at launch; the theme registers nothing. `ThemeFonts.font(step)` uses the file's PostScript name and sets the wght axis; `ThemeFonts.missing()` lists any name the system cannot load | the generic family's system design: serif, monospaced, rounded, else default |
| Android | the application passes `fontFiles(tokens(), "android")` to android-host's `renderAndroid` as `fonts`, with `applicationRoot: ".."` when its Gradle project sits in the application's `android/` folder (the default `"."` is a Gradle project at the application root); a Gradle task checks each digest and copies the files and licences into the app's assets, each at its destination | `ThemeFonts.fontFamily(role, assets)`: `Font("fonts/<folder>/<file>", assets, weight, FontVariation.Settings(weight))` | `FontFamily.Serif`, `SansSerif`, `Monospace` or `Cursive` |

`fontFiles(tokens, platform, slot)` gives each host its records, which all three hosts take in the same shape, `{source, destination, digest, licence: {source, destination, digest}}`: an entry per file whose platforms include the platform, in the order of the records, with the family's licence. The sources are the same for every platform: `components/<slot>/` and the installed path, relative to the application root (`components/theme/fonts/inter/Inter-Variable.ttf`). `slot` is the folder below `components/` the component is installed in; the installed component binds it from its own folder, so an application calls `fontFiles(tokens(), platform)`.

| Platform | Files | `destination` |
|---|---|---|
| `web` | any format | `theme-` and the installed path: `theme-fonts/inter/Inter-Variable.ttf` |
| `apple` | TrueType or OpenType | the installed path: `fonts/inter/Inter-Variable.ttf`, in the bundle below `clod-theme-assets/` |
| `android` | TrueType or OpenType | the installed path: `fonts/inter/Inter-Variable.ttf`, in the assets |

`digest` is the sha256, 64 lowercase hexadecimal characters; a licence's destination sits beside its files (`fonts/inter/OFL.txt`, on the web `theme-fonts/inter/OFL.txt`).

`fontFaceRules(tokens, base)` points each rule at `base` and the destination, `base` being `./` unless given, so the addresses resolve from `theme-fonts.css` at the build's root.

Named system families inside a stack (Georgia, Segoe UI, Roboto) are web fallbacks only. The axis matters: the default instances of Cormorant Garamond, Fraunces and Nunito Sans are weights 300, 900 and 200, so a font made from the name alone draws the wrong weight.

### 1.11 Scheme and hosts

`scheme` is `dark` (light text on a dark base) or `light`. Hosts read it with the colours they need; the theme provides the values, the hosts do the rest.

| Host | Reads | Does |
|---|---|---|
| apple-host | `shellAppearance(tokens())` and `fontFiles(tokens(), "apple")` (as `fonts`) at build time; Swift `ThemeTokens.current.shell` at run time | `UIUserInterfaceStyle` Dark or Light and a launch screen background of the base colour in Info.plist; the font files and licences, after checking their digests, in the bundle's `clod-theme-assets/`, the fonts listed in `UIAppFonts`, so the system registers them at launch; `ShellConfiguration` gets the tint, the colour scheme and a window background |
| android-host | `shellAppearance(tokens())`, and `fontFiles(tokens(), "android")` as `fonts` with `applicationRoot`, at build time; Kotlin `ThemeTokens.current.shellPalette()` at run time | a window theme with parent `Theme.Material.NoActionBar` or `Theme.Material.Light.NoActionBar`, `windowBackground` the base, light status icons on dark looks and dark icons on light ones; the font files and licences, after checking their digests, in the assets at their destinations; `toColorScheme()` gives `darkColorScheme` or `lightColorScheme` from all 19 roles |
| web-host 0.13.0 | what the application's `vite.config.ts` passes to `webHostConfig`, the theme's values: `colours` (`colourTable(tokens())`), `scheme` (`shellAppearance(tokens()).scheme`), `fontCss` (`fontFaceRules(tokens())`) and `fonts` (`fontFiles(tokens(), "web")`) | in web builds, the manifest's `theme_color` and `background_color` from the colour names its settings give; in web and desktop builds, `<meta name="color-scheme">`, the font files and licences after checking their digests, and `theme-fonts.css`, linked from the head |

android-host's palette (`shellPalette`, Kotlin `ThemeTokens.shellPalette`). Each colour is drawn with "over" (1.4) on the ground the table gives: the base for `background`, `surface` and `surfaceContainer`; the panel (`surface` as drawn) for every other role; and for each on-colour, its role as drawn.

| Role | From | Drawn over |
|---|---|---|
| `background`, `onBackground` | `surface.base`; `text.primary` | the base; `background` |
| `surface`, `onSurface` | `surface.default`; `text.primary` | the base; `surface` |
| `surfaceContainer` | `surface.default` | the base |
| `primary`, `onPrimary` | `action.primary`; `action.onPrimary` | the panel; `primary` |
| `secondary`, `onSecondary` | `action.primaryHover`; `action.onPrimary` | the panel; `secondary` |
| `primaryContainer`, `onPrimaryContainer` | `surface.raised`; `text.primary` | the panel; `primaryContainer` |
| `surfaceVariant`, `onSurfaceVariant` | `surface.raised`; `text.secondary` | the panel; `surfaceVariant` |
| `surfaceContainerHigh`, `surfaceContainerHighest` | `surface.raised` | the panel |
| `outline`, `outlineVariant` | `text.muted`; `border.default` | the panel |
| `error`, `onError` | `status.error`; black or white, whichever reads better on `error` | the panel; `error` |

`outline` is the boundary that identifies a control and `outlineVariant` the decorative line (1.3). Material's `outline` is `text.muted` drawn over the panel, so its contrast on another surface differs by design; rule 8 checks it at 3:1 on the base, the panel and the raised colour (1.12). Its seven pairs read at 4.5:1 or more in every example, as written and with core colours only. Under a primary colour setting, `onSecondary` reads on `secondary` because onPrimary is chosen on the hover colour too (1.5). web-host's colour names are the general role paths in camel case (`surfaceBase`, `actionPrimary`), since a setting cannot hold dots; extras are not in its table.

### 1.12 Validation

`validateTokenFile` returns a sentence per problem, starting `Rule N: ` with the number of the rule it breaks:

1. The shape (`theme.tokens.schema.json`), including camel case extra names.
2. Each colour's components, shadow colours included, agree with its hex: `|component × 255 - byte| ≤ 0.5` for each channel, computed with 64-bit floating-point numbers. Alpha may be any number from 0 to 1; the platforms use its byte (1.7).
3. Each stack ends with a generic family; a packaged family is the first name of its stack.
4. Each font record's family is in a stack, and its fallbacks are the names after it in every stack that names it. It has a TrueType or OpenType file for Apple and Android and a file for the web. Its files sit in the licence's folder, packaged and installed. A file's weight range is its wght axis's range when it has one, else a single weight.
5. Each type step's weight lies in a file of its family, when that family is packaged.
6. Sizes do not grow from `display` to `subheading`, nor from `bodyLarge` to `caption`, regular or compact; no compact size exceeds its regular size.
7. A dark look's base has a lower luminance than its primary text drawn over it; a light look's has a higher one.
8. Every readable pair of the resolved tokens passes (1.6), and the palette's `outline` (1.11), `text.muted` drawn over the panel, reads at 3:1 or more on `surface.base`, `surface.default` and `surface.raised`, each drawn as the pairs' grounds are. A pair's sentences read `Rule 8: <foreground> on <ground>: <ratio> below 4.5`, a derived colour marked `(derived)`; the look can state that colour itself (1.4). The outline's read `Rule 8: shellPalette.outline on <surface>: <ratio> below 3`, a derived surface marked the same way. Each ratio is rounded down to two decimals. A primary colour setting changes neither `text.muted` nor the surfaces, so the outline needs no check under it.

### 1.13 Animated background

- **Relation:** it requires `com.clodhub/theme` 2.0.0 and takes the resolved `Tokens`; the theme carries nothing of the background.
- **Colours:** the look's extras, else defaults from the core roles. There are no colour settings: the look answer chooses the component, and the look carries its colours.

  | Colour | Extra | Default |
  |---|---|---|
  | Fill | none | `colour.surface.base` |
  | Glyphs | `backgroundGlyph` | `colour.action.primary` |
  | Glow | `backgroundGlow` | `colour.action.primary` with its lightness raised by 0.1 on a dark look or lowered by 0.1 on a light one (`adjustLightness`) |
  | Specks | `backgroundSpeck` | `colour.text.primary` |
  | Vignette | none | black at 0.75 on a dark look, the text colour at 0.15 on a light one |

  The converted OurPoker looks carry today's colours as extras (night: `#e0b35a`, `#ffa03c`, `#ffdc96`), so OurPoker's look does not change.
- **Settings** (integers, since clod settings carry no fractions):

  | Setting | Values | Today's `BackgroundStyle` |
  |---|---|---|
  | `style` | `rising` (glow below, specks rise), `settling` (glow above, specks fall) | `glowFromTop`, `speckUp` |
  | `density` | 0 to 150: round(0.8 × d) specks (at most 120), glyph opacity 0.2 + 0.003 × d | `specks`, `suitAlpha` |
  | `speed` | 1 to 200 percent | `speed` |

  A recipe may set them. OurPoker's sets none, so every look runs with the defaults, `rising`, 100 and 100, which draw today's night (`examples/ourpoker-background.json`).
- **Scene** (from the application): the picture behind, the figure picture, the anchor, the front figures and the glyphs (up to eight characters).
- **Placement:** the application chooses where to show the background, with which scene, and whether its figures show. OurPoker's choices are an example, in `examples/ourpoker-background.json`.
- **Stopping:** it pauses while a rule holds and runs again when none does; its clock counts running time only, so the drift goes on from where it stopped.

  | Platform | Stops when |
  |---|---|
  | Web | `stop()`; the page is hidden (`visibilitychange`, `pagehide`); the canvas is off screen (an `IntersectionObserver`) or out of the document; `prefers-reduced-motion: reduce`, followed when it changes |
  | Apple | `running: false`; the scene phase is not active; the view disappears; Reduce Motion (`accessibilityReduceMotion`) |
  | Android | `running = false`; the lifecycle is below STARTED; it leaves the composition; `ValueAnimator.areAnimatorsEnabled()` is false (animator duration scale 0), read again each time the lifecycle resumes |

- **Still frame, never a blank one:** while not running it shows the fill, picture, glyphs, specks, glow, vignette and figures at the clock's current time (0 before its first run). It redraws at once after a resize, a theme, scene or figures change, or a picture that finishes loading.
- **Reduced motion:** the still frame; theme and scene changes swap at once.
- **Fades:** otherwise a theme or scene change fades over `motion.duration.long` with `motion.easing.standard`.

### 1.14 Web

The web module's views of the tokens; `theme.json` gives each in full, and `checks/fixtures/web.json` holds the cases.

- `cssVariables(tokens)`: a variable per token, named by its path in kebab case (`--colour-action-on-primary`, `--type-body-large-size`), and for each colour `--colour-<path>-rgb`, its channels drawn over the base.
  - `--font-heading` and `--font-body` are CSS font stacks: every name in double quotes except generic families and keywords that start with a hyphen, such as `-apple-system`. night's body: `-apple-system, system-ui, "Segoe UI", "Roboto", sans-serif`.
  - Durations are whole milliseconds (1.7): `--motion-duration-short: 150ms`.
- `applyTokens(tokens, element)` sets `color-scheme` and every variable of `cssVariables` on the element, and removes the variables it set there before that these tokens do not set, so a look's extras never outlive it. The element's `style` offers `setProperty` and `removeProperty` (`StyleTarget`).
- `tailwindPreset()` has a font size per type step, named by the step in kebab case: `text-display`, `text-title`, `text-heading`, `text-subheading`, `text-label`, `text-body-large`, `text-body`, `text-body-small`, `text-caption`.

## 2. Mapping from today's classes

### 2.1 theme-class 1.1.0 (`com.clodhub/theme` 1.0.0)

| 1.0.0 | 2.0.0 |
|---|---|
| `ThemeFile` (`format`, `default`, `themes`) | one look per component: `TokenFile` |
| `name` | `$extensions["com.clodhub.theme"].name` |
| (none) | `scheme` (OurPoker's looks are `dark`) |
| `colour.background`, `.surface`, `.edge` | `colour.surface.base`, `colour.surface.default`, `colour.border.default` |
| `colour.primary`, `.onPrimary` | `colour.action.primary`, `colour.action.onPrimary` |
| `colour.text`, `.muted` | `colour.text.primary`, `colour.text.muted` |
| `colour.danger`, `.good`, `.warning` | `colour.status.error`, `.success`, `.warning` |
| `colour.table`, `.tableEdge` | extras `colour.extra.table`, `colour.extra.tableEdge` (table-layout's) |
| `colour.paper`, `.paperAccent`; card ink was `onPrimary` | extras `colour.extra.paper`, `colour.extra.paperAccent`, and `colour.extra.paperText` for the ink (card-graphics') |
| `spacing.xs`, `sm`, `md`, `lg`, `xl` | `space.inline.gap`, `space.control.gap`, `space.control.padding`, `space.panel.padding`, `space.section.gap` |
| `radii.sm`, `md`, `lg`, `pill` | `radius.tag`, `radius.control`, `radius.panel`, `radius.pill` |
| `type.family` (CSS text) | `font.heading` and `font.body` (lists) |
| `type.caption`, `small`, `body`, `subtitle`, `title`, `display` (points) | `type.caption`, `bodySmall`, `body`, `subheading`, `title`, `display` (rem) |
| `background.tint`, `glow`, `speckColour` | extras `colour.extra.backgroundGlyph`, `backgroundGlow`, `backgroundSpeck` (animated-background's) |
| `background.glowFromTop`, `speckUp`, `suitAlpha`, `specks`, `speed` | the background's `style`, `density`, `speed` settings |
| `background.glyphs` | `Scene.glyphs`, passed by the application |
| settings `themeName` | gone: the look answer selects the component |
| settings `primaryColour` | `primaryColour` |
| settings `tableColour` | gone: no question or configuration sets it |

| 1.0.0 method | 2.0.0 |
|---|---|
| `validateTokens` | `validateTokenFile` |
| `resolveTheme`, Swift `ThemeSet.named(_:).resolved(...)`, Kotlin `ThemeSet.named(...).resolved(...)` | `resolveTokens`; the installed look is `tokens()`, Swift and Kotlin `ThemeTokens.current` |
| `themeNames` | gone |
| `colourTable` | `colourTable` (general roles, camel case paths) |
| `accentColour`, Swift `ThemeSet.accent` | `shellAppearance(...).tint`, Swift `ThemeTokens.shell` |
| `shellPalette`, Kotlin `ThemeSet.palette()` | `shellPalette`, Kotlin `ThemeTokens.shellPalette()`, 19 roles and `dark` |
| `cssVariables`, `renderCss`, `applyTheme` | `cssVariables`, `renderCss`, `applyTokens` |
| `renderSwift`, `renderKotlin`, `buildAll` | gone from the interface: a provider's own build step |
| `isColour`, `parseColour` | gone; Swift `ThemeColour(hex:)` stays |
| `parseColourSetting` | `parseColourSetting`; Swift `ThemeColour.setting` |
| Kotlin `composeColours()` | gone: `Color(tokens.colour.action.primary)` |
| (none) | `extraColour`, `colourOver`, `colourMix`, `adjustLightness`, `withLightness`, `contrastRatio`, `moreReadable` on all three platforms |
| `makeParticles` to `Background.stop`, Swift `ThemeBackgroundView`, Kotlin `ThemeBackground` | `com.clodhub/animated-background` |

CSS: `--<role>` becomes `--colour-<path>` (`--primary` to `--colour-action-primary`, `--on-primary` to `--colour-action-on-primary`, `--edge` to `--colour-border-default`); the game colours become extras (`--table-edge` to `--colour-extra-table-edge`, `--paper-accent` to `--colour-extra-paper-accent`); `--space-xs` to `--space-inline-gap` and so on; `--radius-sm`, `-md`, `-lg`, `-pill` to `--radius-tag`, `-control`, `-panel`, `-pill`; `--font-family` to `--font-heading` and `--font-body`; `--font-<size>` to `--type-<step>-size`; `--glow` and `--tint` gone.

### 2.2 site-theme-class 1.0.0 (`com.clodhub/site-theme` 1.0.0)

| 1.0.0 | 2.0.0 |
|---|---|
| `ThemeFile`, `SiteTheme.name`, `scheme` | one look per component; `$extensions["com.clodhub.theme"].name`, `.scheme` |
| `colour.background`, `surface`, `raised` | `colour.surface.base`, `.default`, `.raised` |
| `colour.text`, `textSoft`, `muted` | `colour.text.primary`, `.secondary`, `.muted` |
| `colour.accent`, `onAccent` | `colour.action.primary`, `.onPrimary` |
| `colour.accentLight`, `accentDark` | `colour.action.primaryHover`, `.primaryPressed`; ivory's and sage's hover and noir's pressed take new, readable values (section 3) |
| `colour.border` | `colour.border.default` |
| `colour.borderAccent` | `colour.action.primary` (equal in every look) |
| `colour.success`, `error`, `warning`, `info` | `colour.status.success`, `.error`, `.warning`, `.info` |
| `font.heading`, `font.body` | `font.heading`, `font.body` |
| `radius.sm`, `md`, `lg`, `full` | `radius.tag`, `control`, `panel`, `pill` |
| `shadow.sm`, `md`, `lg` (CSS text) | `shadow.raised`, `floating`, `overlay` (shadow objects) |
| `scale.display`, `h1`, `h2`, `h3`, `h4`, `body-lg`, `body`, `body-sm`, `caption` | `type.display`, `title`, `heading`, `subheading`, `label`, `bodyLarge`, `body`, `bodySmall`, `caption` |
| `ScaleStep.size`, `lineHeight`, `weight` (text), `family` | `fontSize` (rem), `lineHeight`, `fontWeight` (numbers), `fontFamily` alias |
| (none) | compact sizes for display, title, heading, subheading; `space`, `motion` |
| `FontFamily` (`family`, `files`, `licence`), `FONT_SOURCE` | `FontRecord` (`family`, `files`, `fallbacks`, `licence`, `source`) |
| `FontFile` (`path`, `weight` "400 900", `style`, `digest`) | `FontFile` (`packaged`, `installed`, `format`, `sha256`, `postScriptName`, `style`, `weight`, `axes`, `platforms`) |
| settings `themeName` | gone: the look answer selects the component |
| settings `accentColour` | `primaryColour`; an accent must now read at 4.5:1, not 3 |

| 1.0.0 method | 2.0.0 |
|---|---|
| `themeNames` | gone |
| `resolveTheme`, `settingsFrom`, `installedSettings` | `resolveTokens`, `installedSettings`, `tokens()` |
| `parseColour` | `parseColourSetting` |
| `validateTheme` | `validateTokenFile` |
| `cssVariables`, `renderCss`, `tailwindPreset` | the same names, new variables |
| `themeFonts`, `fontFamilies` | `fontFiles`, `fontFaceRules`, `tokens().fonts` |

CSS and Tailwind: `--colour-<name>` becomes `--colour-<path>` and Tailwind's `shop-<name>` becomes the path below `colour`:

| site-theme | 2.0.0 |
|---|---|
| `shop-background`, `shop-surface`, `shop-raised` | `surface-base`, `surface-default`, `surface-raised` |
| `shop-text`, `shop-text-soft`, `shop-muted` | `text-primary`, `text-secondary`, `text-muted` |
| `shop-accent`, `shop-on-accent`, `shop-accent-light`, `shop-accent-dark`, `shop-border-accent` | `action-primary`, `action-on-primary`, `action-primary-hover`, `action-primary-pressed`, `action-primary` |
| `shop-border` | `border-default`; `text-muted` where it outlines a control (1.3) |
| `shop-success`, `shop-error`, `shop-warning`, `shop-info` | `status-success`, `status-error`, `status-warning`, `status-info` |
| `--font-heading-loaded`, `--font-body-loaded` | gone: the theme's `@font-face` rules name the families |
| `--colour-scheme` | `--scheme`, and `color-scheme` on `:root` |
| `rounded-sm` to `rounded-full`, `shadow-sm` to `shadow-lg`, `font-heading`, `font-body` | unchanged names, read from the new variables |

So `bg-shop-accent` becomes `bg-action-primary` and `text-shop-text-soft` becomes `text-text-secondary`.

## 3. What each consumer changes

**apple-host** (requires theme 2.0.0)
- `ShellConfiguration` gains a window background. The application passes `ThemeTokens.current.shell`'s tint, colour scheme and background, the same code for every look.
- `renderApple` takes `shellAppearance(tokens())` from the application, as web-host takes the colour table today, and writes `UIUserInterfaceStyle` and a launch screen background colour from it.
- Fonts, as apple-host already does locally: `renderApple` takes `fontFiles(tokens(), "apple")` as `fonts`. A build step checks each digest and copies the files and licences into the bundle's `clod-theme-assets/`, and both Info.plist files list the fonts in `UIAppFonts`, so the system registers them at launch.

**android-host** (requires theme 2.0.0)
- `ShellPalette` gains the 19 roles and `dark`, and `toColorScheme()` chooses `darkColorScheme` or `lightColorScheme`.
- `ShellActivity` sets the system bar icons by scheme.
- `renderAndroid` takes `shellAppearance(tokens())` and writes the window theme and `windowBackground` from it, so a light app no longer opens on a dark window.
- Fonts, as android-host already does locally: `renderAndroid` takes `fontFiles(tokens(), "android")` as `fonts`, its sources relative to the application root as on the other platforms, and `applicationRoot`, the application root seen from the Gradle project: `".."` when the Gradle project sits in the application's `android/` folder, `"."` (the default) when it is the application root. A Gradle task checks each digest and copies the files and licences into the app's assets at their destinations (`fonts/<folder>/<file>`).

**web-host** (0.13.0, requiring theme 2.0.0)
- The colour names become `surfaceBase`, `actionPrimary` and the other camel case paths; OurPoker's `themeColour` and `backgroundColour` configuration becomes `actionPrimary` and `surfaceBase`.
- The 0.13.0 candidate's `webHostConfig` already takes `scheme`, `fontCss` and `fonts`. The application passes the theme's values, and web-host checks the font files and licences against their digests, copies them, and writes `theme-fonts.css` and the `color-scheme` meta tag, in web and desktop builds. Every application's `vite.config.ts` reads the same, whatever the look: `webHostConfig({ mode, root, settings, colours: colourTable(tokens()), scheme: shellAppearance(tokens()).scheme, fontCss: fontFaceRules(tokens()), fonts: fontFiles(tokens(), "web") })`.

**OurPoker's theme providers**
- `theme` keeps one look, night, and `theme-high-contrast` one, contrast-night; `theme-daylight` is new (1.1). Today's lounge looks have no provider.
- Each ships its `theme.tokens.json`, with today's game and background colours as extras. It also ships the web and server modules, and public Swift and Kotlin (package `com.clodhub.theme`): the derivation, the `primaryColour` override and the colour helpers.
- `themes.json`, `ThemeSet`, `build-tokens.ts` and the background code leave them.
- A new `animated-background` component takes `background.ts`, `BackgroundMath`, `ThemeBackgroundView` and `ThemeBackground`, and adds the extras, the stopping and the reduced-motion behaviour of 1.13.

**OurPoker's theme consumers**
- controls, table-layout, card-graphics and chip-graphics require theme 2.0.0; guided-tour reads it through controls' `controlsTheme`, so it changes with controls' interface (`controlsTheme` takes `Tokens`, and `THEME_VARIABLES` lists the new variables).
  - `ThemeSet.named(nil)` becomes `ThemeTokens.current`, with the field names of 2.1.
  - Kotlin `composeColours()` becomes `Color(...)`.
  - CSS `var(--primary)` becomes `var(--colour-action-primary)`, and so on.
- table-layout documents `table` and `tableEdge`, and derives them with the theme's helpers when the look leaves them out:
  - `table`: withLightness(`colour.action.primary`, 0.2);
  - `tableEdge`: `colour.action.primary`.
- card-graphics documents `paper`, `paperText` and `paperAccent` and inks card faces with `paperText`, never `onPrimary`. Its defaults, with T `colour.text.primary` over the base and S the panel over the base:
  - `paper`: T on a dark look, S on a light one;
  - `paperText`: the base on a dark look, T on a light one;
  - `paperAccent`: the first of colourMix(`colour.status.error` over the paper, `paperText`, k / 10), k from 0 to 10, that reads on the paper at 4.5:1.

  Its web code sets its own CSS variables from them, since CSS cannot compute them.
- Their readable pairs are their own checks: `paperText` and `paperAccent` on `paper` at 4.5:1, and `paper` on `table` at 3:1 with table-layout's `table`. They run for every look the recipe offers and for each such look with no extras. They pass in all six examples both ways (lowest: contrast-night without extras, `paperAccent` at 4.63).

  | Look | Without extras: table, edge, paper, ink, accent |
  |---|---|
  | noir | `#4e4018`, `#c9a84c`, `#ffffff`, `#0a0a0a`, `#b15252` |
  | ivory | `#472e1f`, `#8c5a3c`, `#ffffff`, `#1c1917`, `#b91c1c` |
  | sage | `#273f2c`, `#46704f`, `#ffffff`, `#17241c`, `#b42318` |
  | daylight | `#174f3a`, `#1f6b4f`, `#ffffff`, `#1f1a14`, `#b3261e` |
- The recipe's application:
  - `ThemeSet.named(look)`, `AppSettings.LOOK` and `look.theme` become `ThemeTokens.current` and `tokens()`;
  - `Palette.surface` (a fixed colour) becomes `colour.surface.default`, and `Palette.cardFace` and `cardRed` read card-graphics' colours;
  - `colourScheme: .dark` in `OurPokerApp` and the fixed `0xFF9FB3C8` secondary in `MainActivity` come from the theme;
  - `vite.config.ts` passes the theme's values to `webHostConfig`, as above; `apple/generate-project.ts` passes `fonts: fontFiles(tokens(), "apple")` to `renderApple`, and `android/generate-project.ts` passes `fonts: fontFiles(tokens(), "android")` and `applicationRoot: ".."` to `renderAndroid`, its Gradle project being `android/`. OurPoker's looks package no fonts, so the lists are empty until a look with fonts fills the slot;
  - `Background` and `PokerBackground` become `AnimatedBackground` and `AnimatedBackgroundView`, on the screens and with the scenes and glyphs of `examples/ourpoker-background.json`;
  - places that draw a fixed white on the base read `colour.text.primary`, so a light look works.
- `recipe.json`: the `theme` slot of class 2.0.0 and its `theme` job; an `animated-background` slot that no question sets; the look question offering the six looks of 1.1, with no effects; a separate `cardBack` question, stripes or plain, setting `card-graphics.backStyle` and `application.cardBack`; and web-host's colour names. `examples/recipe-selection.json` gives the questions and the job as `classes/prepare_ourpoker_theme_recipe.py` builds them. `INSTRUCTIONS.md`'s `--substitute theme=theme-high-contrast@0.7.0` names the version of `theme-high-contrast` that provides theme 2.0.0.

**The web shop**
- site-theme becomes theme-noir, theme-ivory and theme-sage; each ships its token file (the examples), its two families' files under `fonts/` and their notices. The slot `site-theme` becomes `theme`, filled by the `theme` job; `accentColour` sets `theme.primaryColour`.
- Storefront:
  - `features/theme.ts` uses `tokens()` and `renderCss`, whose narrow-window block gives phones the compact sizes.
  - Fonts are the shop's decision: `features/fonts.ts` (next/font with every look's file paths written out) goes. In its place, the storefront's build copies each `fontFiles(tokens(), "web")` entry and its licence from the source to `public/` and the destination, checking the digest as web-host does, and the layout puts `fontFaceRules(tokens(), "/")` in the head. No line names a look.
  - `tailwind.config.ts` takes `tailwindPreset` from `components/theme/web/index.ts`; class names change by the table in 2.2, the outlines of the form's fields taking `border-text-muted`; `globals.css` reads `--colour-surface-base` and the other new variables.
- Apps:
  - `generate-project.ts` (Apple and Android) stops writing `ShopTheme.swift` and `ShopTheme.kt`; the Android launcher icon reads `colourTable(tokens())`.
  - The shop uses no Apple or Android host, so its generators deliver the fonts as the hosts do, in place of their own font copies: each digest checked, then `fontFiles(tokens(), "apple")` copied into the bundle's `clod-theme-assets/` and listed in `UIAppFonts`, and `fontFiles(tokens(), "android")` copied into the assets at their destinations, the sources read from the application root, `..` from the Gradle project in `android/`, as android-host does with `applicationRoot: ".."`.
  - `Look.swift` and `Look.kt` read `ThemeTokens.current`, `themeFont` and `ThemeFonts.style`, so phones get the compact sizes; `ShopFonts.register()` goes.
  - `MainActivity` takes `shellPalette()` and the bar style from the scheme; `ShopApp` takes `shell`.
- Readability:
  - three written values that did not read under the new pairs take the 2.0.0 derivation's:
    - ivory's hover `#b5825f` (3.10:1 as link text) becomes `#68432d` (8.08:1);
    - sage's hover `#6f9878` (2.99:1) becomes `#325139` (8.12:1);
    - noir's pressed `#9a7b2f` (4.34:1 on panels, 3.58:1 on raised areas) becomes `#e1ce9a` (11.18:1 and 9.22:1).
  - the schedule's active badge draws `status.success` on a raised surface, which reads at 4.23:1 on ivory and 4.24:1 on sage; it moves to a panel or the base.

## 4. Class checks for 2.0.0

**theme-class 2.0.0** (the class ships the reference resolver, helpers and fixtures; these drafts' fixtures are in `checks/fixtures/`, section 5):
1. `tokenFile()` validates against `theme.tokens.schema.json` (Ajv 2020, strict) and `validateTokenFile(tokenFile())` is empty.
2. Fonts, at byte level:
   - each file is in the package with its sha256 and has a TrueType, OpenType or WOFF2 header;
   - its PostScript name, family, weight range and axes equal its name and fvar tables (or its weight class for a static file);
   - the licence text and its notice copy match their sha256 and copyright line.
3. Resolution: `resolveTokens` equals the reference for:
   - the file;
   - the file with core colours only;
   - the primary colour fixtures: dark looks accept `hex D4A843`, light looks accept `hex 1D4ED8`.

   `colour.extra` holds exactly the file's extras, and `derived` never names one. The refusal fixtures give the reference's error, code and data:
   - `hex C9A84`, which is not a colour, and `none` written otherwise (`None`, ` none`, `{{ primaryColour }}`): `InvalidColour`;
   - `hex 1D2B53` on dark looks and `hex F5E6C8` on light ones: `UnreadableTheme`;
   - a file without `colour.text.primary`: `InvalidTokenFile`, its sentences starting `Rule 1: `;
   - the outline fixture look, ClodHub's counterexample: `InvalidTokenFile` with `Rule 8: shellPalette.outline on surface.raised: 2.99 below 3`;
   - derived colours, on two dark fixture looks:
     - black: surfaces `#000000`, primary `#757575`, onPrimary `#ffffff`. Refused for its derived hover and pressed (`InvalidTokenFile`, two `Rule 8: ` sentences), valid once it states both as `#757575`. On it, the setting `hex 767676` is accepted with onPrimary `#000000`: the look's white does not read on the derived hover and pressed, and black reads on all three;
     - grey: surfaces `#767676`, white text, primary, hover and pressed `#000000`. Valid, but the setting `hex 000000` is refused (`UnreadableTheme`): the hover and pressed derived from it fail as text on the surfaces.
4. Readable text: `readablePairs` gives the exact ratios of `fixtures/readable-pairs.json`; the 29 pairs of 1.6 pass for each of those resolutions, and the palette's seven pairs reach 4.5.
5. Colour helpers: `extraColour`, `colourOver`, `colourMix`, `adjustLightness`, `withLightness`, `contrastRatio` and `moreReadable` equal the reference for fixtures in TypeScript, Swift and Kotlin, `adjustLightness` and `withLightness` for every case of `fixtures/hsl.json`, and luminance reads `fixtures/linear.json` on all three. So does the alpha byte (1.7), the same on all three: alpha 0.349 gives 89, 0.5 gives 128, 0 gives 0 and 1 gives 255, as the web's `aa`, Swift's alpha (byte ÷ 255) and Kotlin's `AA`.
6. Host views:
   - `colourTable` has 15 opaque entries;
   - `shellAppearance.scheme` and `shellPalette.dark` follow the scheme;
   - `shellPalette` equals `fixtures/palette.json`, whose translucent look shows each ground of 1.11;
   - every value equals the reference.
7. Web:
   - `applyTokens` sets exactly `cssVariables`, and removes the variables an earlier look set that these tokens do not;
   - the font stacks, the Tailwind font sizes and the durations equal `fixtures/web.json` (1.14);
   - `renderCss` holds them, the narrow-window block with each compact size and the reduced-motion block;
   - with each setting refused in check 3 as the installed setting, `tokens()` throws its error, so the web build stops;
   - `webHostConfig` given the theme's `scheme`, `fontCss` and `fonts` emits every web file, its licence and `theme-fonts.css` in web and desktop builds;
   - `fontFaceRules` names every web file with its format and weight range, and each address, resolved from `theme-fonts.css` at the build's root, is that file's destination;
   - every Tailwind preset value reads a variable `cssVariables` sets.
8. Apple values (swiftc on macOS, as today's `apple.mjs`):
   - `ThemeTokens.current` and `ThemeTokens.resolved(primaryColour:)` equal TypeScript's, colour by colour, for the accepted fixtures of check 3, `hex 767676` on the black fixture look among them;
   - the settings refused in check 3 (`hex C9A84`, the scheme's refused colour, and `hex 000000` on the grey fixture look) throw the same `ThemeError` with the same data from `ThemeTokens.resolved(primaryColour:)`, and `hex C9A84` from `ThemeColour.setting`;
   - with the fixture fonts registered by the test, as `UIAppFonts` registers them in an app, `ThemeFonts.missing()` is empty, and it names a font left unregistered;
   - `ThemeFonts.font` carries each step's weight on the wght axis (read back with `CTFontCopyVariation`) and the compact size when compact.
9. Kotlin values (kotlinc on the JVM): the same comparisons, the same refused settings throwing `ThemeException` with the same error and data from `ThemeTokens.resolved` and `hex C9A84` from `parseColourSetting`, `shellPalette()` equal to TypeScript's, and `textStyle` with compact sizes.
10. Platform scope:
    - headless Chrome loads every web file through `fontFaceRules` (`document.fonts.check`) and reads the compact sizes in a narrow viewport;
    - an app built with apple-host and an example's fonts finds them all at launch (`ThemeFonts.missing()` is empty);
    - an Android instrumented test loads every Android file from the assets, at `fonts/<folder>/<file>`, at each step's weight.
11. Hosts: each example's records pass all three hosts' own checks, run on copies of their code:
    - `fontFiles(tokens, "web")`: web-host's `fontAssets`;
    - `fontFiles(tokens, "apple")`: apple-host's `renderApple`, whose two Info.plist files list exactly the fonts in `UIAppFonts`, and its copy step into a bundle;
    - `fontFiles(tokens, "android")`: android-host's `renderFontAssets` with `applicationRoot` `"."` and `".."`, and the Gradle check it writes, run with `kotlinc` from a Gradle project at the application root and in its `android/` folder.

    apple-host and android-host refuse the web records.

**The consumers' checks** (section 3): card-graphics' and table-layout's three pairs, and animated-background's colours, equal to the extras when the look has them and to the defaults otherwise. They run for every look the recipe offers and for each with no extras.

**animated-background-class 1.0.0:**
1. `backgroundStyle` for settings fixtures (both styles; density 0, 50, 100, 150; speed 1, 100, 200).
2. `backgroundColours` for the theme examples, with and without their extras.
3. Placement: glyph and speck frames equal the TypeScript fixtures in Swift and Kotlin, as today's `tests/fixtures/background.json`.
4. Web behaviour in headless Chrome:
   - `state()` follows `stop()`, a hidden page, a canvas scrolled away, a canvas removed and emulated reduced motion;
   - no frame is requested while stopped;
   - after a stop, a resize, `setTokens` or `setScene`, the canvas holds pixels other than the fill colour.
5. Apple and Android (platform scope): with Reduce Motion or an animator duration scale of 0, two screenshots a second apart are equal and differ from a plain fill.

**The swap test, in both recipes.** A theme-token swap needs no page translation, so after a swap no file of the application changes outside the theme slot.
1. Pairs to swap:
   - OurPoker: `night` and `daylight` (its own dark and light looks), and `night` and `ivory` (a shop look in OurPoker, which has no extras);
   - the web shop: `noir` and `ivory`, and `ivory` and `night` (a poker look in the shop).
2. Install with the pair's dark look and build every client the recipe builds: OurPoker web, Apple and Android; the shop web and its apps.
3. Design again with `--substitute theme=<light look>` and update the installed application in place.
4. Comparing the application's files with the first install shows changes only below `components/theme/` and in clod's own records. The same builds pass with no code change, and no recipe-specific step generates theme code (the shop's `ShopTheme` files are gone).
5. Readable text: `readablePairs(tokens())` and the consumers' pairs all pass. Screenshots of the first screens in both looks (home, a list, a form, the table) go to review, on a phone and on a wide window.
6. Hosts follow the look:
   - the web manifest's `theme_color` and `background_color` equal the colour table entries its settings name;
   - `<meta name="color-scheme">` names the scheme;
   - Info.plist's `UIUserInterfaceStyle` and Android's window theme and `windowBackground` match it;
   - the Android `MaterialTheme.colorScheme` is the light or dark one.
7. Fonts:
   - the web build serves every web file at the address its rule names, and `document.fonts.check` finds the first family of each stack;
   - the Apple bundle holds every Apple file under `clod-theme-assets/fonts/`, both Info.plist files list them in `UIAppFonts`, and `ThemeFonts.missing()` is empty;
   - the APK's assets hold every Android file under `fonts/`;
   - a look without packaged fonts uses the generic family on each platform.

## 5. How these drafts were checked

The checks are in `checks/`. From the workspace root, `node recipes/webshop/authoring/theme-2.0/checks/run.mjs` runs them all and prints a line per script with the results below; `--verbose` adds the details. It exits with 1 when a check fails.

- **Needs:** Node 26, Python 3.12 and the Ajv in `tools/standards/node_modules`; `kotlinc` for the Gradle check, which is skipped with a message when `kotlinc` is missing. Nothing to install.
- **State:** each run works in a temporary folder of its own, removed at the end. The hosts' code is copied there from `components/`; the run writes nothing in the workspace.

| Script | What it checks | Result |
|---|---|---|
| `check-schema.mjs` | the examples and test looks against `theme.tokens.schema.json` (Ajv 2020, strict); the malformed files of `fixtures/malformed.json`, each with `Rule 1: ` sentences; the three documents with `tools/standards/validate-interface.mjs`; every `$ref` and method name of `theme.json` and `animated-background.json`; `theme.json`'s `TokenFile` against the schema; every resolved example, with and without its optional colours, against `theme.json`'s `Tokens` | 6 examples valid; 21 of 21 malformed files refused; 3 documents valid; `TokenFile` and its 27 parts equal the schema |
| `check-rules.mjs` | rules 2 to 8 of 1.12, block by block: no problems in the examples and the valid test looks, and each case of `fixtures/rule-cases.json` breaks exactly the rules it names, each sentence starting `Rule N: ` | 23 of 23 rule cases |
| `check-contrast.mjs` | the theme's 29 readable pairs (1.6) and the consumers' 3 (section 3), every example as written and with core colours only; the palette's 7 pairs; the colour table; the derived roles | lowest 4.60 (ivory's `status.warning` on the base) and 4.63 (contrast-night without extras, `paperAccent`) |
| `check-refusals.mjs` | the primary colour fixtures of `fixtures/refusals.json`, over the examples and the test looks of `fixtures/looks/`, against the reference: each outcome's colours, or its error's name, code and data (for `InvalidTokenFile`, the rules its sentences name) | 17 settings and 26 resolutions: 9 accepted, 17 refused |
| `check-alpha.mjs` | the byte fixtures of `fixtures/alpha-bytes.json` (1.7); every alpha in the examples, resolved to its byte and drawn over the base with byte ÷ 255 | 4 fixtures; 21 alphas |
| `check-font-files.mjs` | the font files and licences against site-theme's: sha256, header, family, PostScript name, weights and axes (read by `fontinfo.py`), copyright line and notice | 7 font files, 6 licences |
| `check-sources.mjs` | the examples' values against today's sources: site-theme's `themes.ts` and the two OurPoker providers' `themes.json`, apart from the changes the README states; `examples/recipe-selection.json` against ClodHub's: OurPoker's questions and `theme` job as `classes/prepare_ourpoker_theme_recipe.py` builds them, every provider's version as `classes/proof/theme-package-candidates.json` gives it, and the suitability of `components/theme` | 33 values in each shop look, 33 in each OurPoker look |
| `check-background.mjs` | the background's colours (1.13) for every example; `examples/ourpoker-background.json` against `animated-background.json`, its settings the defaults OurPoker's recipe in `recipe-selection.json` leaves, drawing today's night; no OurPoker screen or look in `animated-background.json` | 6 scenes |
| `check-colours.mjs` | `fixtures/linear.json` against its formula and its 17 significant digits; `adjustLightness` and `withLightness` against `fixtures/hsl.json`; `readablePairs` against `fixtures/readable-pairs.json`, exact ratios; `shellPalette` against `fixtures/palette.json`, the translucent test look's `error`, `outline` (`text.muted`), `outlineVariant` (`border.default`) and `onSurface` drawn over the panel | 256 values; 1024 grey results and 33 half cases, 17 halves rounded down; 203 ratios; 9 palettes |
| `check-web.mjs` | 1.14 against `fixtures/web.json`: the font stacks, also as `cssVariables` gives them; the Tailwind font sizes; durations in `s` and in fractions of `ms` as whole milliseconds; `applyTokens` after another look; `fontFiles` with a slot | 7 font stacks; 16 variables removed |
| `check-hosts.mjs` | every example's font records through the three hosts' own code: web-host's `fontAssets` and `webHostConfig` in web and desktop builds; apple-host's `renderApple`, its `UIAppFonts` and its copy step into a bundle; android-host's `renderFontAssets` with `applicationRoot` `"."` and `".."`, and the Gradle check it writes, compiled with `kotlinc` under clod's gradle lock | 7 font files and 6 licences for each host; the Gradle check passes 6 cases and refuses 1 changed digest |
| `selection.py` | `examples/recipe-selection.json`'s outcomes through clod's `World`, `select` and `settings`, the fit check left out (the class is a draft) | 5 of 5 outcomes |
| `check-readme.mjs` | this README's statements, read from its text: the providers and the default of 1.1 against `classes/prepare_theme_candidates.py`, the tables of 1.3, 1.4, 1.6, 1.8, 1.9, 1.11, section 3 and this section, and the rules, ratios, counts and values quoted; then no long dashes or abbreviations in any draft | 161 statements |

The checks share a reference implementation:
- `reference.mjs`: resolution, the colour helpers, the readable pairs, the rules of 1.12 and the host views;
- `web.mjs`: `cssVariables`, `applyTokens`, the font stacks and the Tailwind font sizes;
- `consumers.mjs`: the consumers' defaults and pairs;
- `font-records.mjs`: `fontFiles` and `fontFaceRules`;
- `sources.mjs`: today's sources, read only.

`make-fixtures.mjs` writes the fixtures and the outcomes the reference gives them, `linear.json` first, since the reference reads it; the run only reads them.

Details the checks confirm:
- The schemes' refused colours fail 9 pairs on the shop looks and 11 on the others.
- The black test look is refused for its derived hover (3.23:1 under onPrimary) and pressed (2.37:1), and accepted with both stated. On it, `hex 767676` is accepted with onPrimary `#000000`: the look's white reads at 4.54, 3.19 and 2.35 on the primary, hover and pressed colours, black at 4.62, 6.57 and 8.93.
- The grey test look is valid. On it, `hex 000000` keeps the look's white onPrimary (12.63:1 or more) and is refused for its derived hover (3.83:1 as text on the surfaces) and pressed (2.78:1).
- The outline test look, ClodHub's counterexample (`classes/proof/theme-outline-valid-counterexample.tokens.json`), passes all 29 pairs, but its `text.muted` `#6f0801ae` drawn over the panel `#def627` gives the outline `#92540d`, which reads 2.99:1 on raised areas (`#05cad9`), so rule 8 refuses it.
- The translucent test look, night with `text.primary` and `status.error` at alpha 0.8, shows the palette's grounds: its `error` is `#d1595a` drawn over the panel, where the base would give `#d05859`.
