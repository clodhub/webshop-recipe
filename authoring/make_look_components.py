#!/usr/bin/env python3.12
"""Assemble the web shop's look components, theme-noir, theme-ivory and theme-sage, from ClodHub's staged theme 2.0 provider
trees and the package files kept under authoring/look-components/, so the switch to theme-class 2.0.0 rebuilds them exactly.

Usage: python3.12 -B recipes/webshop/authoring/make_look_components.py --staged DIR [--out DIR] [--render] [LOOK ...]

DIR holds the --output folder of ClodHub's classes/stage_theme_providers.py as themes/ (themes/<provider>/implementation). LOOK is
noir, ivory or sage (all three by default), or night, OurPoker's dark look, packaged only for the swap test. For each look,
OUT/theme-<look>/ (default: the workspace's components/) gets:
  implementation/        the staged tree as it is: theme.tokens.json and its schema, the web and server modules, the Apple and
                         Android sources (ThemeInstalled rendered from the tokens) and the look's fonts with their licences
  notices/fonts/         each family's licence, at the notice path its font record names
  authoring/spec.json    the package's authored fields; the fields classes/generate.py writes are kept from an existing spec
  authoring/bundled-sources.json   site-theme's font records (look-components/bundled-sources.json) for the look's families
  authoring/render_images.mjs, tests/, examples/, LICENCE, .gitignore (look-components/gitignore)   from look-components/
  images/                look-components/<look>/images/, the images render_images.mjs made
  NOTICE, SOURCE.md, AGENTS.md, tools.lock.json
Every other file the build writes (component.json, CONTRACT.md, INSTRUCTIONS.md, interfaces/, classes/, visual/,
PROVENANCE.md) is left as it is. --render then runs each package's render_images.mjs and keeps its images in look-components.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent
WORKSPACE = RECIPE.parent.parent
FILES = HERE / "look-components"
SOURCE_REVISION = "219d7dc979278f850fe0efd83c5e11eee26c3217"
FONTS_COMMIT = "5026800714d07231937d92eb4cceabf06e05d74e"
VERSION = "0.1.0"
# The fields classes/generate.py writes into a spec, which a new component's spec must not have (images aside).
GENERATED = {"supportedPlatforms", "toolchains", "classes", "implements", "upstream", "compatibility", "maintenance", "release",
             "vulnerabilityWaivers", "modules", "templates", "platforms", "licence", "licenceFile", "noticeFile"}
TEMPLATES = ["implementation/android/src/main/java/com/clodhub/theme/ThemeInstalled.kt", "implementation/apple/Sources/ThemeInstalled.swift",
             "implementation/web/settings.ts"]

LOOKS = {
    "noir": {"provider": "theme-noir", "words": "gold on black", "shop": True,
             "scenario": "A shop keeps noir and its pages show gold on black, with Playfair Display headings and Inter text."},
    "ivory": {"provider": "theme-ivory", "words": "warm paper with a deep brown accent", "shop": True,
              "scenario": "A florist picks ivory, then the accent `hex 2F6B4F`: buttons, links and borders turn green with white text on the buttons."},
    "sage": {"provider": "theme-sage", "words": "pale green with a deep sage accent", "shop": True,
             "scenario": "A practice picks sage for a calm, light site with Fraunces headings and Nunito Sans text."},
    "night": {"provider": "theme", "words": "OurPoker's dark felt green with gold, with no packaged fonts", "shop": False,
              "scenario": "The web shop's swap test installs it in place of a shop look: the shop builds and reads with no code change."},
}
CHANGES = {
    "noir": "the pressed colour is `#e1ce9a`, the 2.0.0 derivation's, in place of site-theme's `#9a7b2f`, which read at 4.34:1 on panels",
    "ivory": "the hover colour is `#68432d`, the 2.0.0 derivation's, in place of site-theme's `#b5825f`, which read at 3.10:1 as link text",
    "sage": "the hover colour is `#325139`, the 2.0.0 derivation's, in place of site-theme's `#6f9878`, which read at 2.99:1",
}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def dump(value):
    return json.dumps(value, indent=2, ensure_ascii=False) + "\n"


def copy(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)


def spec_for(look, tokens):
    data = LOOKS[look]
    extension = tokens["$extensions"]["com.clodhub.theme"]
    families = [record["family"] for record in extension["fonts"]]
    fonts = " and ".join(families) if families else "no packaged fonts"
    stacks = f"headings in {tokens['font']['heading']['$value'][0]}, text in {tokens['font']['body']['$value'][0]}"
    name = f"theme-{look}"
    images = [
        {"caption": f"The {look} look on a shop's home page: header, service cards, buttons with their hover colour, and status labels",
         "height": 800, "path": f"images/{look}-storefront.png", "platform": "web", "width": 1280},
        {"caption": f"The {look} look's colours, type scale, corners, shadows, and its primary, hover and pressed buttons",
         "height": 740, "path": f"images/{look}-palette.png", "platform": "web", "width": 1280},
    ]
    return {
        "name": name, "version": VERSION, "sourceRevision": SOURCE_REVISION,
        "title": f"Theme {look}",
        "description": f"The {look} look ({data['words']}, {extension['scheme']}) as one theme 2.0.0 component: its token file, {fonts}, "
                       "and the theme runtime on the web, the server, Apple and Android.",
        "facilities": [{"id": "theme", "description": f"The {look} look's colours, type scale, spacing, corners, shadows, motion and fonts, "
                                                      "an optional primary colour, CSS variables and a Tailwind CSS preset, and Swift and Kotlin values"}],
        "provides": [{"id": "theme", "type": "com.clodhub/theme", "version": "2.0.0", "path": "interfaces/theme.json"}],
        "requires": [],
        "collect": [{"id": "primaryColour", "type": "string", "grammar": "label", "required": False, "secret": False, "default": "none"}],
        "dependencies": [],
        "tools": {"node": "26.5"},
        "suites": [{"id": "web", "argv": ["node", "--test", "tests/web.test.ts"]}],
        "text": {
            "purpose": f"An application needs one look on every platform it builds. This component is the {look} look: {data['words']}, a {extension['scheme']} "
                       f"scheme, {stacks}. `theme.tokens.json` holds its colours, type scale, spacing, corners, shadows, motion and font records; "
                       "`tokens()` resolves it with the `primaryColour` setting, deriving the optional roles the file leaves out and checking that every "
                       "readable pair reads at 4.5:1. The web module gives the CSS variables, the stylesheet with compact sizes and reduced motion, a "
                       "Tailwind CSS preset, the font records for each host and the `@font-face` rules; the Swift and Kotlin sources give the same values "
                       "through `ThemeTokens.current`.",
            "userInputs": "`primaryColour` replaces the look's primary colour, written `hex` and six hexadecimal digits (`hex C9A84C`), or `none` to keep the "
                          "look's own. The hover and pressed colours are then derived from it, and the setting is refused when any readable pair falls "
                          "below 4.5:1, so the build stops on every platform.",
            "integration": "The application reads the slot it installs the look in (`theme`): `tailwind.config.ts` takes `presets: [tailwindPreset()]`, "
                           "the root layout puts `renderCss(tokens())` and `fontFaceRules(tokens(), \"/\")` in the head, and its build copies each "
                           "`fontFiles(tokens(), \"web\")` file and licence to its destination below the public folder, checking the digest. Apple and "
                           "Android projects compile `apple/Sources` and `android/src/main/java` and take `fontFiles(tokens(), \"apple\")` and "
                           "`fontFiles(tokens(), \"android\")` into the bundle and the assets.",
            "infrastructure": f"No service or account. The fonts ({fonts}) are bundled, taken unchanged from Google's fonts repository; a page fetches "
                              "them from the application's own server, and each stack falls back to fonts every system has.",
            "verification": "`tests/web.test.ts` checks that the token file validates and the installed look resolves from it, every readable pair, the "
                            "settings templates, the primary colour setting taken and refused, the font records against the packaged files, licences and "
                            "notices with their SHA-256 on every platform, the web views and the example images. theme-class's own suites check the "
                            "runtime against its reference on the web and in Swift.",
            "scenarios": data["scenario"],
            "updates": "Patch updates replace the files only; nothing is stored. Swapping the look replaces this folder and nothing else: the "
                       "application builds the new look with no code change.",
        },
        "agentInstructions": f"Select this component for the theme slot when the look answer is {look}; the look question selects the component, and "
                             "`primaryColour` takes the accent answer as `hex rrggbb`, or `none`. Before installing, check an accent with "
                             "`resolveTokens(tokenFile(), { primaryColour })`: `UnreadableTheme` names the pairs that fail, and the owner is asked for "
                             "another colour. Connect the provided `theme` to the application.",
        "developerInstructions": "Use only the theme's colour names in pages (`bg-surface-default`, `text-text-muted`, `bg-action-primary` ...), never "
                                 "fixed colours, so another look reaches every page. To see the look: `node authoring/render_images.mjs` renders the "
                                 "example scenes into `images/` with headless Chrome. The package is assembled by the web shop recipe's "
                                 "`authoring/make_look_components.py` from ClodHub's staged provider tree; change it there, not here.",
        "suitability": {"format": 1, "jobs": ["look"], "profiles": [{"id": "any", "load": {}, "cost": "none", "regions": ["any"], "compliance": []}],
                        "notes": "A library: its values are computed in the application's own build and screens, with no provider."},
        "infrastructure": {"accounts": [], "deployedReason": "No deployed service: the look is a token file, its fonts and the code that reads them."},
        "modules": {"web": "web/index.ts", "server": "server/index.ts", "apple": "apple/Sources", "android": "android/src/main/java"},
        "platforms": ["android", "apple", "server", "web"],
        "helperFolders": ["fonts"],
        "templates": TEMPLATES,
        "implements": [{"name": "pkg:clod/com.clodhub/theme-class"}],
        "images": images,
        "licence": "Apache-2.0", "licenceFile": "LICENCE", "noticeFile": "NOTICE",
    }


def source_text(look, tokens):
    extension = tokens["$extensions"]["com.clodhub.theme"]
    lines = ["# Source mapping", ""]
    if LOOKS[look]["shop"]:
        lines += [f"The web shop's {look} look, one of the three named themes site-theme 0.2.0 (`clodhub/site-theme`) carried, as one look per "
                  "component under theme-class 2.0.0. site-theme's own SOURCE.md records where its themes came from.", "",
                  f"- `implementation/theme.tokens.json` <- `authoring/theme-2.0/examples/{look}.tokens.json` of `clodhub/webshop-recipe`, written from "
                  f"site-theme's `implementation/web/themes.ts`; {CHANGES[look]}."]
    else:
        lines += [f"OurPoker's {look} look, packaged for the web shop's swap test only.", "",
                  f"- `implementation/theme.tokens.json` <- `authoring/theme-2.0/examples/{look}.tokens.json` of `clodhub/webshop-recipe`."]
    lines += [
        "- `implementation/theme.tokens.schema.json` <- `authoring/theme-2.0/theme.tokens.schema.json` of `clodhub/webshop-recipe`.",
        "- `implementation/web/runtime.ts` <- ClodHub's `classes/theme_runtime.ts`, the common source of every look's runtime, unchanged.",
        "- `implementation/web/index.ts`, `settings.ts`, `package.json` and `implementation/server/` <- written by ClodHub's "
        "`classes/stage_theme_providers.py`.",
        "- `implementation/apple/Sources/` and `implementation/android/src/main/java/com/clodhub/theme/` <- ClodHub's `classes/theme_native/`, "
        "unchanged; `ThemeInstalled.swift` and `ThemeInstalled.kt` rendered from the token file by `classes/render_theme_native.py`.",
    ]
    if extension["fonts"]:
        lines.append(f"- `implementation/fonts/` and `notices/fonts/` <- site-theme 0.2.0's font files, taken unchanged from Google's fonts repository "
                     f"(https://github.com/google/fonts) at commit `{FONTS_COMMIT}`:")
        for record in extension["fonts"]:
            for entry in [*record["files"], record["licence"]]:
                lines.append(f"  - `{entry['packaged']}`, SHA-256 `{entry['sha256']}`;")
            lines.append(f"  - `{record['licence']['notice']}`, the same licence.")
    lines += [
        "- `authoring/bundled-sources.json` <- site-theme's record of the same font files, at their paths here.",
        "- `tests/`, `examples/`, `authoring/render_images.mjs` and `images/`: new; kept in the web shop recipe under `authoring/look-components/` "
        "and assembled with the rest by its `authoring/make_look_components.py`.",
        "",
    ]
    return "\n".join(lines)


def bundled_sources(tokens):
    families = {record["family"] for record in tokens["$extensions"]["com.clodhub.theme"]["fonts"]}
    out = []
    for entry in read(FILES / "bundled-sources.json"):
        if entry["name"] not in families:
            continue
        entry = json.loads(json.dumps(entry))
        for item in entry["delivery"]["files"]:
            item["path"] = item["path"].replace("implementation/web/fonts/", "implementation/fonts/", 1)
        out.append(entry)
    if {entry["name"] for entry in out} != families:
        raise SystemExit(f"look-components/bundled-sources.json lacks {sorted(families - {entry['name'] for entry in out})}")
    return out


def assemble(look, staged, out):
    provider = LOOKS[look]["provider"]
    tree = staged / "themes" / provider / "implementation"
    if not (tree / "theme.tokens.json").is_file():
        raise SystemExit(f"{tree}: no staged theme.tokens.json")
    tokens = read(tree / "theme.tokens.json")
    if tokens["$extensions"]["com.clodhub.theme"]["name"] != look:
        raise SystemExit(f"{tree}: the token file is not the {look} look")
    package = out / f"theme-{look}"
    package.mkdir(parents=True, exist_ok=True)
    for folder in ("implementation", "notices", "tests", "examples", "images"):
        shutil.rmtree(package / folder, ignore_errors=True)
    shutil.copytree(tree, package / "implementation")
    for record in tokens["$extensions"]["com.clodhub.theme"]["fonts"]:
        licence = package / record["licence"]["packaged"]
        if hashlib.sha256(licence.read_bytes()).hexdigest() != record["licence"]["sha256"]:
            raise SystemExit(f"{licence}: not the licence its record names")
        copy(licence, package / record["licence"]["notice"])
    for relative in ("LICENCE", "tests/web.test.ts", "examples/consumer.ts", "examples/images.ts", "authoring/render_images.mjs"):
        copy(FILES / relative, package / relative)
    copy(FILES / "gitignore", package / ".gitignore")
    for image in sorted((FILES / look / "images").glob("*.png")) if (FILES / look / "images").is_dir() else []:
        copy(image, package / "images" / image.name)
    spec_path = package / "authoring" / "spec.json"
    authored = spec_for(look, tokens)
    if spec_path.is_file():
        existing = read(spec_path)
        authored.update({key: existing[key] for key in GENERATED if key in existing})
    write(spec_path, dump(authored))
    write(package / "authoring" / "bundled-sources.json", dump(bundled_sources(tokens)))
    write(package / "NOTICE", "Copyright Level N Ltd 2026\nSource provenance is recorded in SOURCE.md.\n")
    write(package / "SOURCE.md", source_text(look, tokens))
    write(package / "AGENTS.md", f"# theme-{look}\n\nRepository: `clodhub/theme-{look}`. Assembled by the web shop recipe's "
                                 "`authoring/make_look_components.py` from ClodHub's staged theme 2.0 provider tree: change it there.\n"
                                 "Licence: Apache-2.0 (`LICENCE`, `NOTICE`).\n")
    write(package / "tools.lock.json", dump({"format": 1, "dependencies": [], "tools": {"node": "26.5"}}))
    return package


def render(look, package):
    subprocess.run(["node", "authoring/render_images.mjs"], cwd=package, check=True)
    target = FILES / look / "images"
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    for image in sorted((package / "images").glob("*.png")):
        shutil.copyfile(image, target / image.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("looks", nargs="*")
    parser.add_argument("--staged", type=Path, required=True, help="the --output folder of classes/stage_theme_providers.py's run")
    parser.add_argument("--out", type=Path, default=WORKSPACE / "components")
    parser.add_argument("--render", action="store_true", help="render each package's images and keep them in look-components/<look>/images/")
    arguments = parser.parse_args()
    looks = arguments.looks or [look for look, data in LOOKS.items() if data["shop"]]
    unknown = [look for look in looks if look not in LOOKS]
    if unknown:
        parser.error(f"unknown looks: {', '.join(unknown)}")
    staged = arguments.staged.resolve()
    for look in looks:
        package = assemble(look, staged, arguments.out.resolve())
        if arguments.render:
            render(look, package)
        print(f"{package}: theme-{look} {VERSION}")


if __name__ == "__main__":
    main()
