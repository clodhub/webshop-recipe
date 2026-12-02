#!/usr/bin/env python3.12
"""Put together a runnable copy of the shop from the storefront sources and the shared components, for local checks.

Usage: python3.12 -B recipes/webshop/authoring/assemble_local.py [--out DIR] [--use SLOT=COMPONENT ...] [--without SLOT ...]
                                                                [--set SLOT.SETTING=VALUE ...] [--node-modules DIR]

It does what an install does with the files, without packing, signing or review: every artefact of the component in each
slot goes to components/<slot>/, templates are rendered from the settings (component defaults, then --set), the
storefront's files go to the application root, the example content to examples/content/ and its images to
examples/public/images/, and the stand-in of each left-out feature replaces its adapter. Then it copies examples/content/
into content/ and examples/public/images/ into public/images/, as the installing agent does. Our
components are the folders of the workspace's components/ that library.json lists; a slot's component the list does not
name (fair-shuffle, translations, the icon sets and the file stores) is ClodHub's folder there, read only. A slot whose
component is not built yet is left out.
The test shops live in /private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps/: the shared app/
(the default DIR) keeps the one node_modules between runs (run `npm install` there once), and each builder's own copy
app-<name>/ links it with --node-modules webshop-apps/app/node_modules.
Then, in DIR: `npm run typecheck`, `npm run build`, `npm start -- --port PORT` (`next start --hostname localhost`: on macOS it
listens on ::1 alone), and open http://localhost:PORT.
"""
import argparse
import json
import re
import shutil
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent
WORKSPACE = RECIPE.parent.parent
COMPONENTS = WORKSPACE / "components"
APPS = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps")
sys.path.insert(0, str(HERE))
from make_recipe import ALTERNATIVES, SLOTS  # noqa: E402

TOKEN = re.compile(r"\{\{([A-Za-z][A-Za-z0-9_.-]*)\}\}")
# Each storefront file that imports optional components, with those slots: the file is installed when every one is in the
# design, its stand-in (stand-ins/<same path>) when any is left out. Kept in step with scripts/make_component.py.
STAND_INS = {
    "src/features/booking.ts": ["reservations", "calendar", "appointment-slots", "booking-policy", "basket"],
    "src/features/booking-web.ts": ["booking-policy", "basket"],
    "src/features/calendar.ts": ["calendar"],
    "src/features/home-visits.ts": ["home-visits"],
    "src/features/home-visits-web.ts": ["home-visits"],
    "src/features/gift-cards.ts": ["gift-cards"],
    "src/features/email-verification.ts": ["email-verification"],
    "src/features/codes.ts": ["voucher-codes", "fair-shuffle"],
    "src/features/promotions.ts": ["promotions"],
    "src/features/member-pricing.ts": ["member-pricing"],
    "src/features/member-pricing-web.ts": ["member-pricing"],
    "src/features/mail.ts": ["mail"],
    "src/features/payments.ts": ["payments"],
    "src/features/icons.ts": ["icons"],
    "src/features/files.ts": ["files"],
    "src/features/forms.ts": ["forms"],
}
# Files installed only with every slot listed, with no stand-in: routes that do not exist without the feature.
ONLY_WITH = {
    "src/app/[locale]/simulated-checkout/page.tsx": ["payments"],
    "src/app/api/payments/simulate/route.ts": ["payments"],
    "src/app/api/payments/webhook/route.ts": ["payments"],
}
# The recipe owns the example content and its images and installs them under examples/; content/ and public/images/ are the
# shop's own copies.
CONTENT, EXAMPLE_CONTENT = "content/", "examples/content/"
IMAGES, EXAMPLE_IMAGES = "public/images/", "examples/public/images/"
SKIPPED = {"node_modules", ".next", ".DS_Store", "generated", "tsconfig.tsbuildinfo", "next-env.d.ts"}
APPLICATION_SETTINGS = {"siteAddress": "http://localhost:3000", "defaultLanguage": "en", "booking": True, "homeVisits": False,
                        "giftCards": True, "promotions": True, "memberPricing": False, "live": False}


def installed_path(relative):
    """Where a storefront file (its path under implementation/) is installed in the application."""
    for own, example in ((CONTENT, EXAMPLE_CONTENT), (IMAGES, EXAMPLE_IMAGES)):
        if relative.startswith(own):
            return example + relative[len(own):]
    return relative


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def render(text, values, where):
    def value(match):
        name = match[1]
        if name not in values:
            raise SystemExit(f"{where}: no value for {{{{{name}}}}}")
        item = values[name]
        return str(item).lower() if isinstance(item, bool) else str(item)
    return TOKEN.sub(value, text)


def copy_tree(source, target):
    for path in sorted(source.rglob("*")):
        relative = path.relative_to(source)
        if any(part in SKIPPED for part in relative.parts) or not path.is_file():
            continue
        destination = target / installed_path(relative.as_posix())
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=APPS / "app")
    parser.add_argument("--use", action="append", default=[], help="SLOT=COMPONENT: a component of library.json, the slot's own or one of its job candidates")
    parser.add_argument("--without", action="append", default=[], help="SLOT: leave a slot out")
    parser.add_argument("--set", action="append", default=[], help="SLOT.SETTING=VALUE or application.SETTING=VALUE")
    parser.add_argument("--node-modules", type=Path, help="link node_modules to this installed folder")
    arguments = parser.parse_args()
    out = arguments.out.resolve()
    listed = set(read(RECIPE / "library.json")["components"])

    slots = dict(SLOTS)
    for item in arguments.use:
        slot, name = item.split("=", 1)
        if slot not in slots:
            raise SystemExit(f"unknown slot {slot}")
        if name not in listed and name not in ALTERNATIVES.get(slot, []) and name != SLOTS[slot]:
            raise SystemExit(f"{name} is not in library.json nor a candidate for {slot}")
        slots[slot] = name
    overrides = {}
    for item in arguments.set:
        target, value = item.split("=", 1)
        instance, setting = target.rsplit(".", 1)
        overrides.setdefault(instance, {})[setting] = True if value == "true" else False if value == "false" else value

    out.mkdir(parents=True, exist_ok=True)
    for entry in out.iterdir():
        if entry.name != "node_modules":
            shutil.rmtree(entry) if entry.is_dir() and not entry.is_symlink() else entry.unlink()
    if arguments.node_modules:
        link = out / "node_modules"
        if link.is_symlink() or link.is_file():
            link.unlink()
        elif link.is_dir():
            raise SystemExit(f"{link} is an installed folder; remove it to link {arguments.node_modules}")
        link.symlink_to(arguments.node_modules.resolve(), target_is_directory=True)

    included, missing, shared = [], [], []
    for slot, name in slots.items():
        manifest_path = COMPONENTS / name / "component.json"
        if slot in arguments.without:
            continue
        if not manifest_path.is_file():
            missing.append(f"{slot} ({name})")
            continue
        manifest = read(manifest_path)
        if name not in listed:
            shared.append(f"{name} {manifest['identity']['version']}")
        values = {item["id"]: item["default"] for item in manifest["collect"] if "default" in item}
        unknown = set(overrides.get(slot, {})) - {item["id"] for item in manifest["collect"]}
        if unknown:
            raise SystemExit(f"{slot}: {name} has no setting {sorted(unknown)}")
        values.update(overrides.get(slot, {}))
        prefix = f"components/{name}/"
        for artefact in manifest["artefacts"]:
            if not artefact["destination"].startswith(prefix):
                raise SystemExit(f"{name}: artefact outside {prefix}: {artefact['destination']}")
            destination = out / "components" / slot / artefact["destination"][len(prefix):]
            destination.parent.mkdir(parents=True, exist_ok=True)
            source = COMPONENTS / name / artefact["source"]
            if artefact["template"]:
                destination.write_text(render(source.read_text(encoding="utf-8"), values, f"{name}:{artefact['source']}"), encoding="utf-8")
            else:
                shutil.copyfile(source, destination)
        included.append(slot)

    copy_tree(RECIPE / "implementation", out)
    shutil.copytree(out / EXAMPLE_CONTENT, out / CONTENT)
    shutil.copytree(out / EXAMPLE_IMAGES, out / IMAGES)
    stood_in = []
    for path, needs in STAND_INS.items():
        if all(slot in included for slot in needs):
            continue
        stand_in = RECIPE / "stand-ins" / path
        if stand_in.is_file():
            (out / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(stand_in, out / path)
            stood_in.append(path)
        elif (out / path).is_file():
            raise SystemExit(f"{path} needs {', '.join(needs)}, and stand-ins/{path} is missing")
    left_out = [path for path, needs in ONLY_WITH.items() if not all(slot in included for slot in needs)]
    for path in left_out:
        (out / path).unlink()
    application = {**APPLICATION_SETTINGS, **overrides.get("application", {})}
    settings_file = out / "src/settings.ts"
    settings_file.write_text(render(settings_file.read_text(encoding="utf-8"), application, "application:src/settings.ts"), encoding="utf-8")

    print(f"assembled {out}: {len(included)} slots ({', '.join(included)})")
    if shared:
        print("from ClodHub's folders, not in library.json: " + ", ".join(shared))
    if missing:
        raise SystemExit("no component.json for: " + ", ".join(missing))
    if stood_in:
        print("stand-ins: " + ", ".join(stood_in))
    if left_out:
        print("left out with their feature: " + ", ".join(left_out))
    if not (out / "node_modules").is_dir():
        print(f"next: (cd {out} && npm install)")


if __name__ == "__main__":
    main()
