#!/usr/bin/env python3.12
"""Lay out the shop's Android app as an installed application has it, to build and test it on this Mac until the recipe
installs the app with clod.

Usage: python3.12 -B recipes/webshop/authoring/assemble_android.py [--out DIR] [--use SLOT=COMPONENT] [--set NAME.SETTING=VALUE ...]
                                                                  [--without payments]
       python3.12 -B recipes/webshop/authoring/assemble_android.py --save-locks [--out DIR]

DIR (default webshop-apps/android-app) gets what implementation/android/generate-project.ts reads, where an installation
puts it: components/<slot>/ for android-host, the app's components, the look and translations, and components/payments/ for
the payments slot's stripe-payments (their installed files, templates rendered from the component's defaults, then LOCAL
below, then --set; the look is theme-noir in the slot theme unless --use names another; --without payments leaves the
payments slot out, as for a shop without it), the storefront's android/ folder, the app's texts (messages/<language>/app.json),
the API fixtures (tests/fixtures/api/v1/) and the application settings (src/config.ts and src/settings.ts, rendered;
application.siteAddress is the shop the app talks to). Then, in DIR/android: `node generate-project.ts`,
`./gradlew assembleDebug`.

--save-locks copies the dependency locks of DIR/android into implementation/android/dependency-locks/payments/ (or
no-payments/ when DIR has no payments slot) with their digest inventory, after, in DIR/android: `./gradlew --write-locks
--write-verification-metadata sha256 help buildEnvironment :app:buildEnvironment :app:dependencies assembleDebug
assembleDebugAndroidTest testDebugUnitTest` and `./gradlew --write-verification-metadata sha256 assembleRelease
bundleRelease`. Gradle records the checksums of the files this computer downloaded, so the build tools made per operating
system (aapt2's Linux and Windows builds) take android-host's checksums for the same versions.
"""
import argparse
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from assemble_local import APPLICATION_SETTINGS, APPS, COMPONENTS, RECIPE, read, render  # noqa: E402
from make_recipe import SLOTS  # noqa: E402

# Each slot and its component: the component's name, but for the look.
APP_COMPONENTS = {"android-host": "android-host", "booking-calendar": "booking-calendar", "booking-reminders": "booking-reminders",
                  "customer-wallet": "customer-wallet", "device-calendar": "device-calendar", "theme": SLOTS["theme"], "translations": "translations"}
# The recipe's slots the app is built for, and the component in each.
SLOT_COMPONENTS = {"payments": "stripe-payments"}
# The settings an installation takes from the owner's answers, for the local build. The emulator reaches this Mac's
# localhost as 10.0.2.2.
LOCAL = {
    "android-host": {"packageId": "com.example.shop", "applicationName": "Example Shop"},
    "application": {"siteAddress": "http://10.0.2.2:3277"},
}
LOCKS = RECIPE / "implementation" / "android" / "dependency-locks"
LOCK_PATHS = ["buildscript-gradle.lockfile", "app/buildscript-gradle.lockfile", "app/gradle.lockfile", "gradle/verification-metadata.xml"]
HOST_CHECKSUMS = COMPONENTS / "android-host" / "implementation" / "android" / "dependencies" / "gradle" / "verification-metadata.xml"
COMPONENT = re.compile(r'(?m)^( *)<component group="([^"]+)" name="([^"]+)" version="([^"]+)">\n(.*?)\n\1</component>', re.S)
ARTIFACT = re.compile(r'(?m)^( *)<artifact name="([^"]+)">\n.*?\n\1</artifact>', re.S)


def with_host_artifacts(text):
    """The verification metadata with, for each version android-host also pins, the artifacts only android-host has."""
    host = {match.group(2, 3, 4): {item.group(2): item.group(0) for item in ARTIFACT.finditer(match.group(5))}
            for match in COMPONENT.finditer(HOST_CHECKSUMS.read_text(encoding="utf-8"))}

    def merged(match):
        artifacts = {**host.get(match.group(2, 3, 4), {}), **{item.group(2): item.group(0) for item in ARTIFACT.finditer(match.group(5))}}
        head = match.group(0).split("\n", 1)[0]
        return "\n".join([head, *(artifacts[name] for name in sorted(artifacts)), f"{match.group(1)}</component>"])

    return COMPONENT.sub(merged, text)


def save_locks(out):
    locks = LOCKS / ("payments" if (out / "components" / "payments").is_dir() else "no-payments")
    inventory = []
    for path in LOCK_PATHS:
        data = (out / "android" / path).read_bytes()
        if path.endswith("verification-metadata.xml"):
            data = with_host_artifacts(data.decode("utf-8")).encode("utf-8")
        target = locks / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        inventory.append({"path": path, "digest": hashlib.sha256(data).hexdigest()})
    (locks / "inventory.json").write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")
    print(f"saved {len(inventory)} lock files from {out / 'android'} to {locks}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=APPS / "android-app")
    parser.add_argument("--use", action="append", default=[], help="SLOT=COMPONENT: another component of components/ in a slot")
    parser.add_argument("--set", action="append", default=[], help="NAME.SETTING=VALUE, NAME a slot or application")
    parser.add_argument("--save-locks", action="store_true", help="copy DIR/android's dependency locks into the recipe")
    parser.add_argument("--without", action="append", default=[], choices=sorted(SLOT_COMPONENTS), help="SLOT: leave the slot's component out")
    arguments = parser.parse_args()
    out = arguments.out.resolve()
    if arguments.save_locks:
        save_locks(out)
        return
    values = {name: dict(settings) for name, settings in LOCAL.items()}
    for item in arguments.set:
        target, value = item.split("=", 1)
        name, setting = target.rsplit(".", 1)
        values.setdefault(name, {})[setting] = value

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
            if artefact["executable"]:
                destination.chmod(0o755)

    implementation = RECIPE / "implementation"
    shutil.copytree(implementation / "android", out / "android", ignore=shutil.ignore_patterns(".DS_Store", "build", ".gradle"))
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
    print(f"next: cd {out / 'android'} && node generate-project.ts && ./gradlew assembleDebug")


if __name__ == "__main__":
    main()
