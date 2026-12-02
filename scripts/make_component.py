#!/usr/bin/env python3.12
"""Write the web shop recipe's own component from what is on disk: component.json, the required interface copies and the
visual definition and example. Then ClodHub's classes/generate.py, with the recipe in library.json, bundles the slots'
classes and writes the package foundations, PROVENANCE.md, notices/, authoring/foundations.json and recipe.json's class
references.

Usage (from anywhere): python3.12 -B scripts/make_component.py [--render] [--check]

The storefront (implementation/) installs at the application root, except its example content (implementation/content/)
and images (implementation/public/images/), which install under examples/content/ and examples/public/images/ for the agent
to copy into content/ and public/images/; each file that imports optional components carries
`component` with their slots, and its stand-in (stand-ins/, same path) carries `withoutComponent` with the same slots.
--check packs the package with clod into a temporary store. Nothing here runs the recipe.
"""
import argparse
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = ROOT.parent.parent
CLASSES = WORKSPACE / "classes"
CLOD = Path(os.environ.get("CLOD_CHECKOUT") or WORKSPACE / "clod")
for path in (CLOD, ROOT / "authoring"):
    sys.path.insert(0, str(path))
from clod import model  # noqa: E402
from clod.application_storage import MANIFEST_FORMAT as STORAGE_FORMAT  # noqa: E402
from make_recipe import CLASS_OF, INCLUDED_WHEN, SLOTS, VERSION  # noqa: E402
from assemble_local import ONLY_WITH, STAND_INS, installed_path  # noqa: E402

NAME = f"{model.PACKAGE_PREFIX}{model.DEFAULT_NAMESPACE}/webshop-recipe"
# The fields ClodHub's classes/generate.py keeps in authoring/foundations.json; the images are this script's.
FOUNDATIONS = ROOT / "authoring" / "foundations.json"
FOUNDATION_FIELDS = ("platforms", "toolchains", "classes", "implements", "upstream", "compatibility", "maintenance", "release",
                     "vulnerabilityWaivers")
TITLE = "Web Shop"
SOURCE_REVISION = "219d7dc979278f850fe0efd83c5e11eee26c3217"
TOOLS = {"node": "26.5"}
TEMP = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode")
NOT_PACKAGED_TOP = {".git", ".gitattributes", ".gitignore", ".opencode", "authoring", "scripts", "proof", "upstream", "library.json", "component.json", "AGENTS.md"}
SKIPPED = {".DS_Store", "__pycache__", "node_modules", ".next", "generated", "tsconfig.tsbuildinfo", "next-env.d.ts"}
TEMPLATES = {"implementation/src/settings.ts"}
# The end-to-end test of a feature is installed with the feature; one with no slots, always (it skips what the shop leaves out).
E2E = {"implementation/tests/booking.e2e.test.ts": ["reservations"], "implementation/tests/gift-cards.e2e.test.ts": ["gift-cards"],
       "implementation/tests/promotions.e2e.test.ts": ["promotions"], "implementation/tests/member-pricing.e2e.test.ts": ["member-pricing"],
       "implementation/tests/files.e2e.test.ts": ["files"], "implementation/tests/icons.e2e.test.ts": ["icons"],
       "implementation/tests/forms.e2e.test.ts": ["forms"],
       "implementation/tests/api.e2e.test.ts": [], "implementation/tests/site.e2e.test.ts": [], "implementation/tests/access.e2e.test.ts": []}
# The interface type each slot's class provides is com.clodhub/<slot>, except the two classes reused from OurPoker and the
# slots named apart from their class (make_recipe.CLASS_OF).
SEGMENT = {"fair-shuffle": "random-source", "translations": "language", **CLASS_OF}

# The application's settings, written into src/settings.ts at install.
COLLECT = [
    {"id": "siteAddress", "type": "string", "grammar": "address", "required": True, "secret": False, "default": "http://localhost:3000"},
    {"id": "defaultLanguage", "type": "string", "grammar": "slug", "required": True, "secret": False, "default": "en"},
    {"id": "booking", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": True},
    {"id": "homeVisits", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": False},
    {"id": "giftCards", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": True},
    {"id": "promotions", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": True},
    {"id": "memberPricing", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": False},
    {"id": "live", "type": "boolean", "grammar": "boolean", "required": True, "secret": False, "default": False},
]
IMAGE_CAPTIONS = ROOT / "images" / "captions.json"
# The folders the shop's documented commands create whole, which hold no installed file. clod leaves them out of its snapshots,
# approvals and verification copies, and an update moves them into the new version (clod/FOUNDATIONS.md, "Declared folders and
# seed files"). A declaration can be added later but never removed, renamed or narrowed. The apps' generated sources and
# apple/Shop.xcodeproj stay unmanaged files, which verification records and updates copy.
MUTABLE_DIRECTORIES = [
    {"destination": ".netlify", "purpose": "build"},           # netlify sites:create and netlify deploy
    {"destination": ".next", "purpose": "build"},              # next build
    {"destination": ".vercel", "purpose": "build"},            # vercel link
    {"destination": "android/.gradle", "purpose": "build"},    # ./gradlew
    {"destination": "android/.kotlin", "purpose": "build"},
    {"destination": "android/app/build", "purpose": "build"},
    {"destination": "android/build", "purpose": "build"},
    {"destination": "apple/build", "purpose": "build"},        # generate-project.ts's work folder
    {"destination": "data", "purpose": "runtime"},             # the records file and the shop's files (src/features/files.ts)
    {"destination": "node_modules", "purpose": "build"},       # npm ci
    {"destination": "public/theme-fonts", "purpose": "build"}, # npm run content: scripts/theme-fonts.ts writes it whole
    {"destination": "src/generated", "purpose": "build"},      # npm run content
]


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def dump(path, value):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    if Path(path).name == "component.json":
        Path(path).write_bytes(model.canonical(value))
    else:
        Path(path).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def listed_files():
    out = {}
    for path in sorted(ROOT.rglob("*")):
        relative = path.relative_to(ROOT)
        if relative.parts[0] in NOT_PACKAGED_TOP or any(part in SKIPPED for part in relative.parts) or not path.is_file():
            continue
        if path.is_symlink():
            raise SystemExit(f"symbolic link: {relative}")
        out[relative.as_posix()] = bool(path.stat().st_mode & 0o111)
    return out


def class_document(slot):
    folder = CLASSES / f"{CLASS_OF.get(slot, slot)}-class"
    descriptor = read(folder / "class.json")
    port = descriptor["provides"][0]
    return descriptor, port, folder / Path(port["path"]).name


def requirements():
    out = []
    for slot in SLOTS:
        descriptor, port, document = class_document(slot)
        segment = port["type"].rsplit("/", 1)[1]
        assert segment == SEGMENT.get(slot, slot), f"{slot}: class provides {port['type']}"
        target = ROOT / "interfaces" / f"required-{segment}.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(document.read_bytes())
        entry = {"id": segment, "type": port["type"], "version": port["version"], "path": f"interfaces/required-{segment}.json"}
        if slot in INCLUDED_WHEN:
            entry["optional"] = True
        out.append(entry)
    return out


def artefacts(files):
    unmapped = [path for path in files if path.startswith("implementation/tests/") and path.endswith(".e2e.test.ts") and path not in E2E]
    if unmapped:
        raise SystemExit(f"{', '.join(unmapped)}: add the slots each needs to E2E")
    out = []
    for source, executable in files.items():
        if source.startswith("implementation/"):
            destination = installed_path(source[len("implementation/"):])
            item = {"source": source, "destination": destination, "template": source in TEMPLATES, "executable": executable}
            needs = STAND_INS.get(destination) or ONLY_WITH.get(destination) or E2E.get(source)
            if needs:
                item["component"] = needs if len(needs) > 1 else needs[0]
            out.append(item)
        elif source.startswith("stand-ins/"):
            destination = source[len("stand-ins/"):]
            if destination not in STAND_INS:
                raise SystemExit(f"{source}: no entry in STAND_INS (authoring/assemble_local.py)")
            if f"implementation/{destination}" not in files:
                raise SystemExit(f"{source}: stands in for a file that does not exist")
            needs = STAND_INS[destination]
            out.append({"source": source, "destination": destination, "template": False, "executable": executable,
                        "withoutComponent": needs if len(needs) > 1 else needs[0]})
    for destination in STAND_INS:
        if f"implementation/{destination}" in files and f"stand-ins/{destination}" not in files:
            raise SystemExit(f"stand-ins/{destination} is missing")
    for destination in ONLY_WITH:
        if f"implementation/{destination}" not in files:
            raise SystemExit(f"ONLY_WITH names implementation/{destination}, which does not exist")
    return sorted(out, key=lambda item: (item["destination"], item["source"]))


def images():
    captions = read(IMAGE_CAPTIONS) if IMAGE_CAPTIONS.is_file() else {}
    out = []
    for name, entry in captions.items():
        path = ROOT / "images" / name
        data = path.read_bytes()[:24]
        if data[:8] != b"\x89PNG\r\n\x1a\n":
            raise SystemExit(f"images/{name} is not a PNG")
        width, height = struct.unpack(">II", data[16:24])
        out.append({"path": f"images/{name}", "caption": entry["caption"], "platform": entry.get("platform", "web"), "width": width, "height": height})
    return out


def visual(manifest):
    ports = [{"id": r["id"], "name": r["id"].replace("-", " ").capitalize(), "direction": "input", "kind": "interface", "type": r["type"],
              "version": r["version"], "required": not r.get("optional", False), "cardinality": "one"} for r in manifest["requires"]]
    settings = [{"id": s["id"], "name": s["id"], "type": "number" if s["type"] == "integer" else s["type"], "required": s["required"],
                 "secret": s["secret"], **({"default": s["default"]} if "default" in s else {})} for s in manifest["collect"]]
    definition = {"id": model.package_id(NAME), "name": TITLE, "kind": "application", "status": "example", "revision": VERSION,
                  "ports": ports, "settings": settings}
    rest = [{"id": r["id"], "name": r["id"].replace("-", " ").capitalize(), "direction": "output", "kind": "interface", "type": r["type"],
             "version": r["version"]} for r in manifest["requires"]]
    example = {"schemaVersion": 1, "id": "webshop-recipe-connected", "title": "Web Shop application-specific component: connected",
               "status": "example", "view": "application",
               "definitions": [definition, {"id": "rest", "name": "The recipe's components", "kind": "application", "status": "example",
                                            "revision": "0.1.0", "ports": rest, "settings": []}],
               "instances": [{"id": "application", "name": TITLE, "definition": definition["id"], "configuration": {}},
                             {"id": "rest", "name": "Components", "definition": "rest", "configuration": {}}],
               "connections": [{"source": {"instance": "rest", "port": r["id"]}, "target": {"instance": "application", "port": r["id"]}}
                               for r in manifest["requires"]]}
    dump(ROOT / "visual/definition.json", definition)
    dump(ROOT / "visual/examples/connected.json", example)


def render():
    generator = CLOD / "clod" / "diagram" / "generate.py"
    env = {"PATH": "/opt/homebrew/bin" + os.pathsep + os.defpath, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONPATH": str(CLOD),
           "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "HOME": os.environ.get("HOME", "/")}
    out = ROOT / "visual/output"
    out.mkdir(parents=True, exist_ok=True)
    result = subprocess.run([sys.executable, "-B", str(generator), str(ROOT / "visual/examples/connected.json"), "--output-prefix", str(out / "connected")],
                            env=env, capture_output=True, text=True, timeout=180)
    if result.returncode:
        raise SystemExit("diagram generator failed: " + (result.stderr.strip() or result.stdout.strip()))
    (out / "description.md").write_text(
        f"# {TITLE}\n\nThe web shop's application-specific component at version {VERSION} with the components of the recipe beside it: "
        "every arrow runs from a component's provided interface to the storefront's requirement of the same type. Requirements "
        "drawn as not required are those of features a shop can leave out.\n", encoding="utf-8")


def manifest_for(files, requires, foundations):
    built = artefacts(files)
    return {
        "format": STORAGE_FORMAT, "kind": "recipe", "mutableDirectories": MUTABLE_DIRECTORIES,
        "identity": {"name": NAME, "version": VERSION, "sourceRevision": SOURCE_REVISION, "sourceTreeDigest": "0" * 64, "licence": "Apache-2.0"},
        "facilities": [{"id": "application", "description": "The web shop's own component: its pages, routes, emails, texts, example content, stand-ins and end-to-end tests"}],
        "documents": {"contract": "CONTRACT.md", "interfaces": sorted(f for f in files if f.startswith("interfaces/")) + ["suitability.json"],
                      "examples": sorted(f for f in files if f.startswith("examples/")), "licenceNotice": "LICENCE"},
        "collect": COLLECT,
        "files": [{"path": path, "executable": executable} for path, executable in sorted(files.items())],
        "artefacts": built, "dependencies": [], "provides": [], "requires": requires,
        "visual": {"definition": "visual/definition.json", "examples": ["visual/examples/connected.json"],
                   "outputs": ["visual/output/connected.svg", "visual/output/connected.png"], "descriptions": ["visual/output/description.md"]},
        "capabilities": {"hosts": [], "secrets": [], "writes": sorted({item["destination"] for item in built})},
        "infrastructure": {"accounts": [], "costStatus": "unmeasured",
                           "deployedReason": "Deploys nothing itself: hosting, records, payments, email and calendars are chosen through the components the recipe selects."},
        "verification": [{"id": "portable", "root": "package", "argv": ["node", "--test", "tests/portable.test.ts"], "cwd": ".", "prepare": [],
                          "tools": dict(TOOLS), "fixtures": ["tests/portable.test.ts"], "locks": ["tools.lock.json"], "network": False,
                          "timeoutSeconds": 120, "expectedExit": 0, "scope": "required-local", "requirements": []}],
        "upgrade": {"migration": "files-only"},
        **foundations,
    }


def generate():
    """ClodHub's classes/generate.py from the workspace root with our list: it bundles the slots' classes here and writes the
    foundations, PROVENANCE.md, notices/, authoring/foundations.json and recipe.json's class references."""
    listing = ROOT / "library.json"
    if ROOT.name not in read(listing)["recipes"]:
        raise SystemExit(f"{listing} does not list the recipe, so classes/generate.py would not bundle its classes")
    env = {**os.environ, "PYTHONPATH": str(CLOD), "CLOD_CHECKOUT": str(CLOD), "PYTHONDONTWRITEBYTECODE": "1",
           "CLOD_LIBRARY": str(listing), "CLOD_UPSTREAM_CACHE": str(ROOT / "upstream")}
    result = subprocess.run([sys.executable, "-B", str(CLASSES / "generate.py")], cwd=WORKSPACE, env=env, capture_output=True, text=True)
    if result.returncode:
        raise SystemExit("classes/generate.py failed: " + (result.stderr.strip() or result.stdout.strip())[-3000:])
    print(result.stdout.strip())


def check():
    store = Path(tempfile.mkdtemp(prefix="webshop-pack-", dir=TEMP)) / "store"
    env = {**os.environ, "PYTHONPATH": str(CLOD), "PYTHONDONTWRITEBYTECODE": "1"}
    result = subprocess.run([sys.executable, "-B", "-m", "clod", "pack", str(ROOT), "--store", str(store)], env=env, capture_output=True, text=True)
    print(result.stdout.strip().splitlines()[-1] if result.stdout.strip() else result.stderr.strip()[-2000:])
    return result.returncode == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--render", action="store_true")
    parser.add_argument("--check", action="store_true")
    arguments = parser.parse_args()
    dump(ROOT / "tools.lock.json", {"format": 1, "dependencies": [], "tools": TOOLS})
    requires = requirements()
    foundations = {**{key: value for key, value in read(FOUNDATIONS).items() if key in FOUNDATION_FIELDS}, "images": images()}
    manifest = manifest_for(listed_files(), requires, foundations)
    visual(manifest)
    if arguments.render:
        render()
    dump(ROOT / "component.json", manifest_for(listed_files(), requires, foundations))
    generate()
    final = read(ROOT / "component.json")
    conditional = [item for item in final["artefacts"] if "component" in item or "withoutComponent" in item]
    print(f"component.json: {len(final['files'])} files, {len(final['artefacts'])} artefacts ({len(conditional)} conditional), "
          f"{len(final['requires'])} requirements, {len(final['classes'])} classes, {len(final['upstream'])} upstream packages, "
          f"platforms {', '.join(final['platforms'])}")
    if arguments.check and not check():
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
