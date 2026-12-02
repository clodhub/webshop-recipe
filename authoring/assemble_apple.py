#!/usr/bin/env python3.12
"""Lay out the shop's Apple app as an installed application has it, to build and test it on this Mac until the recipe
installs the app with clod.

Usage: python3.12 -B recipes/webshop/authoring/assemble_apple.py [--out DIR] [--use SLOT=COMPONENT] [--set NAME.SETTING=VALUE ...]
                                                                [--without payments]

DIR (default webshop-apps/apple-app) gets what implementation/apple/generate-project.ts reads, where an installation puts
it: components/<slot>/ for apple-host, the app's components, the look and translations, and components/payments/ for the
payments slot's stripe-payments (their installed files, templates rendered from the component's defaults, then LOCAL below,
then --set; the look is theme-noir in the slot theme unless --use names another; --without payments leaves the payments slot
out, as for a shop without it), the storefront's apple/ folder, the app's texts (messages/<language>/app.json), the API
fixtures (tests/fixtures/api/v1/) and the application settings (src/config.ts and src/settings.ts, rendered;
application.siteAddress is the shop the app talks to). Then, in DIR/apple: `node generate-project.ts`, `xcodegen generate`,
`xcodebuild`.
"""
import argparse
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from assemble_local import APPLICATION_SETTINGS, APPS, COMPONENTS, RECIPE, read, render  # noqa: E402
from make_recipe import SLOTS  # noqa: E402

# Each slot and its component: the component's name, but for the look.
APP_COMPONENTS = {"apple-host": "apple-host", "booking-calendar": "booking-calendar", "booking-reminders": "booking-reminders",
                  "customer-wallet": "customer-wallet", "device-calendar": "device-calendar", "theme": SLOTS["theme"], "translations": "translations"}
# The recipe's other slots the app's project reads, and their components: with the payments slot, the app pays in Stripe's
# payment sheet.
SLOT_COMPONENTS = {"payments": "stripe-payments"}
# The settings an installation takes from the owner's answers, for the local build.
LOCAL = {
    "apple-host": {"bundleIdentifier": "com.example.shop", "displayName": "Example Shop", "scheme": "Shop", "targets": "web ios macos"},
    "application": {"siteAddress": "http://localhost:3150"},
}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=APPS / "apple-app")
    parser.add_argument("--use", action="append", default=[], help="SLOT=COMPONENT: another component of components/ in a slot")
    parser.add_argument("--set", action="append", default=[], help="NAME.SETTING=VALUE, NAME a slot or application")
    parser.add_argument("--without", action="append", default=[], choices=sorted(SLOT_COMPONENTS), help="a slot to leave out")
    arguments = parser.parse_args()
    values = {name: dict(settings) for name, settings in LOCAL.items()}
    for item in arguments.set:
        target, value = item.split("=", 1)
        name, setting = target.rsplit(".", 1)
        values.setdefault(name, {})[setting] = value

    out = arguments.out.resolve()
    if out.exists():
        shutil.rmtree(out)
    slots = dict(APP_COMPONENTS)
    for item in arguments.use:
        slot, name = item.split("=", 1)
        if slot not in slots:
            raise SystemExit(f"unknown slot {slot}")
        slots[slot] = name
    slots.update({slot: name for slot, name in SLOT_COMPONENTS.items() if slot not in arguments.without})
    for slot, name in slots.items():
        manifest = read(COMPONENTS / name / "component.json")
        settings = {item["id"]: item["default"] for item in manifest["collect"] if "default" in item}
        settings.update(values.get(slot, {}))
        prefix = f"components/{name}/"
        for artefact in manifest["artefacts"]:
            if not artefact["destination"].startswith(prefix):
                raise SystemExit(f"{name}: artefact outside {prefix}: {artefact['destination']}")
            destination = out / "components" / slot / artefact["destination"][len(prefix):]
            destination.parent.mkdir(parents=True, exist_ok=True)
            source = COMPONENTS / name / artefact["source"]
            if artefact["template"]:
                destination.write_text(render(source.read_text(encoding="utf-8"), settings, f"{name}:{artefact['source']}"), encoding="utf-8")
            else:
                shutil.copyfile(source, destination)

    implementation = RECIPE / "implementation"
    shutil.copytree(implementation / "apple", out / "apple", ignore=shutil.ignore_patterns(".DS_Store", "build"))
    for language in sorted(path.name for path in (implementation / "messages").iterdir() if (path / "app.json").is_file()):
        (out / "messages" / language).mkdir(parents=True)
        shutil.copyfile(implementation / "messages" / language / "app.json", out / "messages" / language / "app.json")
    shutil.copytree(implementation / "tests/fixtures/api/v1", out / "tests/fixtures/api/v1")
    (out / "src").mkdir()
    shutil.copyfile(implementation / "src/config.ts", out / "src/config.ts")
    application = {**APPLICATION_SETTINGS, **values.get("application", {})}
    template = (implementation / "src/settings.ts").read_text(encoding="utf-8")
    (out / "src/settings.ts").write_text(render(template, application, "application:src/settings.ts"), encoding="utf-8")
    installed = ", ".join(f"{slot} ({name})" if slot != name else slot for slot, name in slots.items())
    print(f"assembled {out}: {installed}; the app talks to {application['siteAddress']}")
    print(f"next: cd {out / 'apple'} && node generate-project.ts && xcodegen generate")


if __name__ == "__main__":
    main()
