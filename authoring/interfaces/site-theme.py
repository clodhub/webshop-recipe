#!/usr/bin/env python3
"""Writes classes/site-theme-class/site-theme.json."""
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from openrpc import ANY, TEXT, document, method, param, ref, write  # noqa: E402

CLASS = HERE.parents[3] / "classes" / "site-theme-class"
WEB = ("web",)
COLOURS = ["background", "surface", "raised", "accent", "accentLight", "accentDark", "onAccent", "text", "textSoft", "muted", "border", "borderAccent",
           "success", "error", "warning", "info"]
SCALE = ["display", "h1", "h2", "h3", "h4", "body-lg", "body", "body-sm", "caption"]
HEX = {"type": "string", "pattern": "^#[0-9a-fA-F]{6}$"}
LENGTH = {"type": "string", "pattern": "^(0|[0-9]+(\\.[0-9]+)?(px|rem|em|%))$"}
SHADOW = {"type": "string", "pattern": "^(none|[0-9A-Za-z.,()#% -]{1,200})$"}
FONTS = {"type": "array", "items": {"type": "string", "pattern": "^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$"}, "minItems": 1, "maxItems": 8,
         "description": "Font families in order of preference; the last is a generic family such as serif or sans-serif."}
SLUG = {"type": "string", "pattern": "^[a-z][a-z0-9-]{0,63}$"}

schemas = {
    "SiteTheme": {"type": "object", "properties": {
        "name": SLUG, "scheme": {"enum": ["dark", "light"]},
        "colour": {"type": "object", "properties": {name: HEX for name in COLOURS}, "required": COLOURS, "additionalProperties": False,
                   "description": "text, textSoft and muted read on background (and muted on surface) at a contrast of at least 4.5, "
                                  "onAccent on accent at 4.5, accent on background at 3."},
        "font": {"type": "object", "properties": {"heading": FONTS, "body": FONTS}, "required": ["heading", "body"], "additionalProperties": False},
        "radius": {"type": "object", "properties": {name: LENGTH for name in ("sm", "md", "lg", "full")}, "required": ["sm", "md", "lg", "full"],
                   "additionalProperties": False},
        "shadow": {"type": "object", "properties": {name: SHADOW for name in ("sm", "md", "lg")}, "required": ["sm", "md", "lg"], "additionalProperties": False},
        "scale": {"type": "object", "properties": {name: ref("ScaleStep") for name in SCALE}, "required": SCALE, "additionalProperties": False}},
        "required": ["name", "scheme", "colour", "font", "radius", "shadow", "scale"], "additionalProperties": False},
    "ScaleStep": {"type": "object", "properties": {
        "size": LENGTH, "lineHeight": {"type": "string", "pattern": "^[0-9]+(\\.[0-9]+)?$"}, "weight": {"type": "string", "pattern": "^[1-9]00$"},
        "family": {"enum": ["heading", "body"]}}, "required": ["size", "lineHeight", "weight", "family"], "additionalProperties": False},
    "ThemeFile": {"type": "object", "properties": {"format": {"const": 1}, "default": SLUG, "themes": {"type": "array", "items": ref("SiteTheme"), "minItems": 1}},
                  "required": ["format", "default", "themes"], "additionalProperties": False,
                  "description": "Themes by name; the entry module exports the built-in ones as `themes`, with noir, ivory and sage."},
    "ResolveOptions": {"type": "object", "properties": {
        "themeName": {"oneOf": [SLUG, {"type": "null"}], "description": "The theme; the file's default when absent."},
        "accentColour": {"oneOf": [TEXT, {"type": "null"}], "description": "A colour (hex rrggbb or #rrggbb) that replaces the accent; null or none keeps the theme's."}},
        "additionalProperties": False},
    "FontFile": {"type": "object", "properties": {
        "path": {"type": "string", "pattern": "^fonts/[a-z0-9-]+/[A-Za-z0-9._-]+\\.(ttf|otf|woff2)$",
                 "description": "The file, relative to the component's web folder (installed at components/<slot>/web/)."},
        "weight": {"type": "string", "pattern": "^[1-9]00( [1-9]?[0-9]00)?$", "description": "A weight, or the range of a variable font, such as 100 900."},
        "style": {"const": "normal"},
        "digest": {"type": "string", "pattern": "^[0-9a-f]{64}$", "description": "The SHA-256 of the file's bytes."}},
        "required": ["path", "weight", "style", "digest"], "additionalProperties": False},
    "FontFamily": {"type": "object", "properties": {
        "family": {"type": "string", "description": "The family name a theme's font stack gives."},
        "files": {"type": "array", "items": ref("FontFile"), "minItems": 1},
        "licence": {"type": "string", "description": "The family's licence file beside its fonts, relative to the web folder."}},
        "required": ["family", "files", "licence"], "additionalProperties": False,
        "description": "A font family bundled with the component; the entry module exports every one as `fontFamilies`, by family name."},
    "SiteThemeSettings": {"type": "object", "properties": {
        "themeName": {**SLUG, "default": "noir"},
        "accentColour": {"oneOf": [HEX, {"type": "null"}], "default": None,
                         "description": "The setting is written hex rrggbb (such as hex C9A84C) or none; settingsFrom gives #rrggbb or null."}},
        "required": ["themeName", "accentColour"], "additionalProperties": False},
    "RawSettings": {"type": "object", "additionalProperties": True,
                    "description": "Settings as values or as the text clod renders into the settings template; a missing value, or one "
                                   "still in its {{name}} form, takes the default."},
    "TailwindPreset": {"type": "object", "properties": {"theme": {"type": "object", "properties": {"extend": {"type": "object", "properties": {
        "colors": {"type": "object", "properties": {"shop": {"type": "object", "additionalProperties": TEXT,
                                                             "description": "background surface raised accent accent-light accent-dark on-accent text "
                                                                            "text-soft muted border border-accent success error warning info, each "
                                                                            "rgb(var(--colour-<name>-rgb) / <alpha-value>)."}}},
        "fontFamily": {"type": "object", "description": "heading and body: var(--font-heading) and var(--font-body)."},
        "borderRadius": {"type": "object", "description": "sm md lg full: var(--radius-<name>)."},
        "boxShadow": {"type": "object", "description": "sm md lg: var(--shadow-<name>)."}}}}}}, "required": ["theme"],
        "description": "A Tailwind CSS 3 preset (presets: [tailwindPreset()]) whose values are the theme's CSS variables."},
}

errors = {
    "InvalidSettings": (-32060, "RangeError: themeName is not one of the built-in themes, or accentColour is neither none nor hex rrggbb"),
    "InvalidColour": (-32061, "RangeError: the text is not a colour of the form hex rrggbb or #rrggbb"),
    "UnknownTheme": (-32062, "RangeError: no theme of that name in the file"),
    "UnreadableTheme": (-32063, "RangeError: the theme, with its accent replaced, has a problem validateTheme reports, such as an accent "
                                "that does not read on the background"),
}

methods = [
    method("themeNames", "The names of a file's themes, in order.", [param("file", ref("ThemeFile"))], {"type": "array", "items": SLUG}, tags=WEB,
           result_name="names"),
    method("resolveTheme", "A copy of the named theme (the file's default when none is named). An accent colour replaces the accent; the "
           "light and dark accents become the same hue and saturation 0.15 lighter and darker, the accent border follows it, and the text "
           "on it stays the theme's when its contrast is at least 4.5, else becomes black or white, whichever reads better.",
           [param("file", ref("ThemeFile")), param("options", ref("ResolveOptions"), required=False)], ref("SiteTheme"),
           ("UnknownTheme", "InvalidColour", "UnreadableTheme"), tags=WEB, result_name="theme"),
    method("parseColour", "A colour as #rrggbb in lower case, from hex rrggbb (the form a setting holds), #rrggbb or rrggbb.",
           [param("text", TEXT)], HEX, ("InvalidColour",), tags=WEB, result_name="colour"),
    method("cssVariables", "The theme as CSS custom properties: --colour-scheme; --colour-<name> for each colour in kebab case "
           "(--colour-accent-light ...) with its --colour-<name>-rgb companion of three numbers; --font-heading and --font-body as "
           "var(--font-heading-loaded, <stack>) and var(--font-body-loaded, <stack>); --radius-sm, -md, -lg, -full; --shadow-sm, -md, -lg.",
           [param("theme", ref("SiteTheme"))], {"type": "object", "additionalProperties": TEXT}, tags=WEB, result_name="variables"),
    method("renderCss", "A stylesheet that applies the theme: :root with color-scheme and every variable of cssVariables.",
           [param("theme", ref("SiteTheme"))], TEXT, ("UnreadableTheme",), tags=WEB, result_name="css"),
    method("tailwindPreset", "The Tailwind CSS 3 preset whose shop colours, heading and body fonts, corners and shadows read the variables, so "
           "one build serves every theme: bg-shop-background, text-shop-accent, border-shop-border/50, font-heading, rounded-md, shadow-lg.",
           [], ref("TailwindPreset"), tags=WEB, result_name="preset"),
    method("validateTheme", "The problems with a theme, as sentences; empty when it can be used. Checks every value's form, that each font "
           "stack ends with a generic family, the contrast of text on its backgrounds, and that a dark theme's background is darker than its "
           "text and a light theme's lighter.",
           [param("theme", ANY)], {"type": "array", "items": TEXT}, tags=WEB, result_name="problems"),
    method("themeFonts", "The bundled files of the theme's first heading font and first body font, copied, for the application to load "
           "from its own server (next/font/local on the website, registered at run time in the apps); null for a font the component does not "
           "bundle, which then falls back along its stack. Every built-in theme's two fonts are bundled.",
           [param("theme", ref("SiteTheme"))],
           {"type": "object", "properties": {"heading": {"oneOf": [ref("FontFamily"), {"type": "null"}]}, "body": {"oneOf": [ref("FontFamily"), {"type": "null"}]}},
            "required": ["heading", "body"], "additionalProperties": False}, tags=WEB, result_name="fonts"),
    method("settingsFrom", "Converts and checks the settings; unset and unrendered values take the defaults (DEFAULT_SETTINGS), themeName "
           "names one of the built-in themes, and an accent of none is null.", [param("raw", ref("RawSettings"))], ref("SiteThemeSettings"),
           ("InvalidSettings", "InvalidColour"), tags=WEB,
           result_name="settings"),
    method("installedSettings", "The settings clod rendered at install, converted by settingsFrom.", [], ref("SiteThemeSettings"),
           ("InvalidSettings", "InvalidColour"), tags=WEB, result_name="settings"),
]

doc = document("com.clodhub/site-theme", "A shop's look: colours, fonts, corners, shadows and type scale as named themes (noir, ivory, sage), "
               "rendered to CSS custom properties that a Tailwind CSS preset reads, so one build of the shop serves every theme and accent "
               "colour, and the font files of the themes, bundled under the web folder's fonts/ with their licences, so no build downloads "
               "fonts. The entry module also exports `themes`, the built-in ThemeFile, `fontFamilies`, the bundled FontFamily of each family "
               "name, and `FONT_SOURCE`, where the files were taken from. Web only.",
               {"web": "web/index.ts"}, methods, schemas, errors)
write(doc, CLASS / "site-theme.json")
print("wrote", CLASS / "site-theme.json")
