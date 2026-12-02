#!/usr/bin/env python3.12
"""Lay out the shop's Apple app as an installed application has it, to build and test it on this Mac until the recipe
installs the app with clod.

Usage: python3.12 -B recipes/webshop/authoring/assemble_apple.py [--out DIR] [--set NAME.SETTING=VALUE ...] [--without payments]

DIR (default webshop-apps/apple-app) gets what implementation/apple/generate-project.ts reads, where an installation puts it:
components/<name>/ for apple-host, the app's components, site-theme and translations (their installed files, templates
rendered from the component's defaults, then LOCAL below, then --set), components/payments/ for the payments slot's
stripe-payments (--without payments leaves it out, as for a shop without the slot), the storefront's apple/ folder, the app's texts
(messages/<language>/app.json), the API fixtures (tests/fixtures/api/v1/) and the application settings (src/config.ts and
src/settings.ts, rendered; application.siteAddress is the shop the app talks to). Then, in DIR/apple:
`node generate-project.ts`, `xcodegen generate`, `xcodebuild`.
"""
import argparse
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from assemble_local import APPLICATION_SETTINGS, APPS, COMPONENTS, RECIPE, read, render  # noqa: E402

# Each component's slot is its name here.
APP_COMPONENTS = ["apple-host", "booking-calendar", "booking-reminders", "customer-wallet", "device-calendar", "site-theme", "translations"]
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
    parser.add_argument("--set", action="append", default=[], help="NAME.SETTING=VALUE, NAME a component or application")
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
    slots = {name: name for name in APP_COMPONENTS}
    slots.update({slot: name for slot, name in SLOT_COMPONENTS.items() if slot not in arguments.without})
    for slot, name in slots.items():
        manifest = read(COMPONENTS / name / "component.json")
        settings = {item["id"]: item["default"] for item in manifest["collect"] if "default" in item}
        settings.update(values.get(name, {}))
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
    print(f"assembled {out}: {', '.join(f'{name} as {slot}' if slot != name else name for slot, name in slots.items())}; the app talks to {application['siteAddress']}")
    print(f"next: cd {out / 'apple'} && node generate-project.ts && xcodegen generate")


if __name__ == "__main__":
    main()
