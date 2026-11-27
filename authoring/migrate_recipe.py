#!/usr/bin/env python3.12
"""Move the web shop recipe's own files onto ClodHub's renamed round (clod a2deca8, library-tools 9e71b60, classes bb5ea8d).

Usage: python3.12 -B recipes/webshop/authoring/migrate_recipe.py --target DIR [--dry-run]

DIR is the recipe folder: recipes/webshop, or a copy of it inside a workspace laid out like the shared one. The script
applies exact edits (the text a file is expected to hold, and what replaces it), then the renaming rules: clod for aepm,
com.clodhub/<x> for ae/<x>, pkg:clod/com.clodhub/<name> for the package name clodhub/<name> (the GitHub repository
`clodhub/<name>` stays), %40 for an npm scope in a package URL. It moves the scripts from drafts/ to the workspace's
components/, classes/ and clod/; writes recipe.json in format 3; lists the recipe in library.json; and makes
authoring/foundations.json from component.json for scripts/make_component.py, which then runs ClodHub's
classes/generate.py and `clod pack`. Generated files (component.json, classes/, interfaces/, visual/, notices/,
PROVENANCE.md, page/diagram*, authoring/designs/) are left to the regeneration.

A spot it cannot edit mechanically is left as it is and listed with its file and line: an expected text that is missing,
an old name no rule covers, a document a person rewrites, a decision. The exit status is then 2. Running it again
changes nothing more.
"""
import argparse
import json
import os
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True

RULES = (
    (re.compile(r"\b([Aa])n aepm\b"), r"\1 clod"),
    (re.compile(r"aepm"), "clod"),
    (re.compile(r"Aepm"), "Clod"),
    (re.compile(r"AEPM"), "CLOD"),
    (re.compile(r"\b([Aa])n ae/(?=[a-z])"), r"\1 com.clodhub/"),
    (re.compile(r"(?<![\w./@:-])ae/(?=[a-z])"), "com.clodhub/"),
    (re.compile(r"(?<![\w./@:-])(?<!Repository: `)clodhub/(?=[a-z{])"), "pkg:clod/com.clodhub/"),
    (re.compile(r"pkg:npm/@"), "pkg:npm/%40"),
)
# Files the rules rename; the scripts that imported aepm's SCOPE also get PREFIX for it.
RENAMED = ["scripts/make_component.py", "authoring/make_recipe.py", "authoring/try_install.py", "authoring/try_install_test.py",
           "authoring/draw_default_design.py", "authoring/assemble_local.py", "authoring/take_screenshots.py", "authoring/openrpc.py",
           "authoring/instructions/install.md", "INSTRUCTIONS.md", "CONTRACT.md", "AGENTS.md", ".opencode/knowledge/00-index.md",
           ".opencode/knowledge/workflow.md", "implementation/src/settings.ts"]
INTERFACE_SCRIPTS = "authoring/interfaces"
SCOPE_TO_PREFIX = {"authoring/make_recipe.py", "authoring/try_install.py"}
# Written by the regeneration (make_component.py, generate.py, make_recipe.py, draw_default_design.py), so not edited here.
GENERATED = ("component.json", "recipe.json", "classes/", "interfaces/", "visual/", "notices/", "PROVENANCE.md", "page/diagram",
             "authoring/designs/", "authoring/foundations.json", "examples/answers/", "tools.lock.json")
# The tools of the move name the old round on purpose; generated and local folders are not the recipe's own text.
NOT_SCANNED = {"authoring/move_to_shared.py", "authoring/migrate_recipe.py", "authoring/shared_guard.py", "authoring/build_shared.py"}
SKIPPED_FOLDERS = {".git", "node_modules", ".next", "__pycache__", "drafts", "upstream", "proof"}
# Documents a person rewrites (design, briefs, findings): every old name in them is listed, none is edited.
PERSON_DOCUMENTS = {"authoring/DESIGN.md", "authoring/BUILDER-BRIEF.md", "authoring/STOREFRONT-BRIEF.md", "authoring/FINDINGS.md"}
# Old names kept on purpose: drafts/ is left out of the package and the suite while the folder exists.
KEPT = [("scripts/make_component.py", '"drafts", "proof"'), ("tests/portable.test.ts", "scripts|drafts|proof"), (".gitignore", "/drafts/")]
DECISIONS = [
    ("authoring/build_components.py", "", "replaced by build_shared.py: delete it"),
    ("authoring/assemble_local.py", "drafts", "the test shop and its node_modules are in drafts/app until a place outside drafts/ is chosen"),
    ("authoring/take_screenshots.py", "drafts", "the screenshot shop is assembled in drafts/app-images until a place outside drafts/ is chosen"),
    (".opencode/knowledge/00-index.md", "drafts/", "drafts/ is described as the test shop's folder until a place outside drafts/ is chosen"),
    (".opencode/knowledge/workflow.md", "drafts/", "the runnable shop's folders are in drafts/ until a place outside drafts/ is chosen"),
    ("authoring/try_install.py", "folders = sorted(p for p in components.iterdir()",
     "packs every folder of --components; the workspace's components/ also holds ClodHub's 40: pack our list's components and "
     "fetch fair-shuffle and translations from clodhub.com instead"),
]
OLD_NAMES = {
    "aepm": re.compile(r"(?i)aepm"),
    "ae/<x>": re.compile(r"(?<![\w./@:-])ae/[a-z]"),
    "ae.<x> (Kotlin)": re.compile(r"(?<![\w./@:-])ae\.[a-z]\w*\."),
    "clodhub/<name>": re.compile(r"(?<![\w./@:-])(?<!Repository: `)clodhub/[a-z{]"),
    "clodhub.<name>": re.compile(r"(?<![\w./@:-])clodhub\.(?!com\b)[a-z]"),
    "SCOPE": re.compile(r"\bSCOPE\b"),
    "drafts": re.compile(r"drafts"),
    "name split": re.compile(r"""(?<!r)split\(["']/["'](?:, ?1)?\)\[1\]"""),
}

GENERATE_FUNCTION = '''def generate():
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
'''

EDITS = {
    "scripts/make_component.py": [
        ('"""Write the web shop recipe\'s own component from what is on disk: component.json, the required interface copies, the\n'
         'visual definition and example, the bundled classes and the package foundations.\n',
         '"""Write the web shop recipe\'s own component from what is on disk: component.json, the required interface copies and the\n'
         'visual definition and example. Then ClodHub\'s classes/generate.py, with the recipe in library.json, bundles the slots\'\n'
         'classes and writes the package foundations, PROVENANCE.md, notices/, authoring/foundations.json and recipe.json\'s class\n'
         'references.\n'),
        ('DRAFTS = Path(os.environ.get("WEBSHOP_WORKSPACE") or ROOT / "drafts")\n'
         'CLASSES = DRAFTS / "classes"\n'
         'AEPM = DRAFTS / "aepm"\n'
         'os.environ["AEPM_CHECKOUT"] = str(AEPM)\n'
         'for path in (AEPM, CLASSES, ROOT / "authoring"):\n'
         '    sys.path.insert(0, str(path))\n'
         'from aepm import model  # noqa: E402\n'
         'import generate  # noqa: E402  (the drafts copy of classes/generate.py: class_bundle, bundle_into)\n'
         'from provenance import TOOLCHAINS, provenance_document, styles, upstream  # noqa: E402\n'
         'from make_recipe import INCLUDED_WHEN, SLOTS, VERSION  # noqa: E402\n'
         'from assemble_local import ONLY_WITH, STAND_INS  # noqa: E402\n'
         '\n'
         'NAME = f"{model.SCOPE}/webshop-recipe"\n',
         'WORKSPACE = ROOT.parent.parent\n'
         'CLASSES = WORKSPACE / "classes"\n'
         'CLOD = Path(os.environ.get("CLOD_CHECKOUT") or WORKSPACE / "clod")\n'
         'for path in (CLOD, ROOT / "authoring"):\n'
         '    sys.path.insert(0, str(path))\n'
         'from clod import model  # noqa: E402\n'
         'from make_recipe import INCLUDED_WHEN, SLOTS, VERSION  # noqa: E402\n'
         'from assemble_local import ONLY_WITH, STAND_INS  # noqa: E402\n'
         '\n'
         'NAME = f"{model.PACKAGE_PREFIX}{model.DEFAULT_NAMESPACE}/webshop-recipe"\n'
         '# The fields ClodHub\'s classes/generate.py keeps in authoring/foundations.json; the images are this script\'s.\n'
         'FOUNDATIONS = ROOT / "authoring" / "foundations.json"\n'
         'FOUNDATION_FIELDS = ("platforms", "toolchains", "classes", "implements", "upstream", "compatibility", "maintenance", "release",\n'
         '                     "vulnerabilityWaivers")\n'),
        ("# The interface type each slot's class provides is ae/<slot>, except the two classes reused from OurPoker.",
         "# The interface type each slot's class provides is com.clodhub/<slot>, except the two classes reused from OurPoker."),
        ('definition = {"id": f"{model.SCOPE}.webshop-recipe", "name": TITLE,',
         'definition = {"id": model.package_id(NAME), "name": TITLE,'),
        ("def manifest_for(files, requires, bundles, foundations):", "def manifest_for(files, requires, foundations):"),
        ('        "format": 3, "kind": "recipe",', '        "format": model.MANIFEST_FORMAT, "kind": "recipe",'),
        ('        "classes": bundles, "implements": [], **foundations,', '        **foundations,'),
        ("def check():\n", GENERATE_FUNCTION),
        ('    requires = requirements()\n'
         '    bundles = [generate.class_bundle(CLASSES / f"{slot}-class") for slot in SLOTS]\n'
         '    generate.bundle_into(ROOT, bundles)\n'
         '    remote = subprocess.check_output(["git", "-C", str(ROOT), "remote", "get-url", "origin"], text=True).strip().removesuffix(".git")\n'
         '    foundations = {"platforms": ["server", "web"], "toolchains": {"server": TOOLCHAINS["server"], "web": TOOLCHAINS["web"]},\n'
         '                   "upstream": [], "compatibility": {}, "release": dict(generate.RELEASE), "images": images(), "vulnerabilityWaivers": [],\n'
         '                   "maintenance": {"owners": ["Level N Ltd"], "contact": remote + "/issues", "repository": remote,\n'
         '                                   "updates": {"source": remote + "/releases", "strategy": "manual"}}}\n'
         '    manifest = manifest_for(listed_files(), requires, bundles, foundations)\n'
         '    visual(manifest)\n'
         '    if arguments.render:\n'
         '        render()\n'
         '    imported, dependencies = upstream(ROOT, manifest)\n'
         '    manifest["upstream"] = imported\n'
         '    manifest["compatibility"] = {"runtimes": {"node": ">=26.5.0 <27.0.0"}, "frameworks": {}, "dependencies": dependencies,\n'
         '                                 "styles": styles(ROOT, manifest)}\n'
         '    provenance_document(ROOT, manifest)\n'
         '    final = manifest_for(listed_files(), requires, bundles, {key: manifest[key] for key in\n'
         '                         ("platforms", "toolchains", "upstream", "compatibility", "release", "images", "vulnerabilityWaivers", "maintenance")})\n'
         '    dump(ROOT / "component.json", final)\n'
         '    conditional = [item for item in final["artefacts"] if "component" in item or "withoutComponent" in item]\n'
         '    print(f"component.json: {len(final[\'files\'])} files, {len(final[\'artefacts\'])} artefacts ({len(conditional)} conditional), "\n'
         '          f"{len(final[\'requires\'])} requirements, {len(bundles)} classes, {len(final[\'upstream\'])} upstream packages")\n',
         '    requires = requirements()\n'
         '    foundations = {**{key: value for key, value in read(FOUNDATIONS).items() if key in FOUNDATION_FIELDS}, "images": images()}\n'
         '    manifest = manifest_for(listed_files(), requires, foundations)\n'
         '    visual(manifest)\n'
         '    if arguments.render:\n'
         '        render()\n'
         '    dump(ROOT / "component.json", manifest_for(listed_files(), requires, foundations))\n'
         '    generate()\n'
         '    final = read(ROOT / "component.json")\n'
         '    conditional = [item for item in final["artefacts"] if "component" in item or "withoutComponent" in item]\n'
         '    print(f"component.json: {len(final[\'files\'])} files, {len(final[\'artefacts\'])} artefacts ({len(conditional)} conditional), "\n'
         '          f"{len(final[\'requires\'])} requirements, {len(final[\'classes\'])} classes, {len(final[\'upstream\'])} upstream packages, "\n'
         '          f"platforms {\', \'.join(final[\'platforms\'])}")\n'),
    ],
    "authoring/make_recipe.py": [
        ('# The drafts workspace (components/, classes/, aepm/) until ClodHub\'s rename round is pushed.\n'
         'WORKSPACE = Path(os.environ.get("WEBSHOP_WORKSPACE") or HERE / "drafts")\n'
         'COMPONENTS = WORKSPACE / "components"\n'
         'CLASSES = WORKSPACE / "classes"\n'
         'sys.path.insert(0, os.environ.get("AEPM_CHECKOUT") or str(WORKSPACE / "aepm"))\n'
         'from aepm.model import SCOPE, canonical, digest  # noqa: E402\n',
         '# The shared workspace: the components and classes beside clod/, ours listed in library.json.\n'
         'WORKSPACE = HERE.parent.parent\n'
         'COMPONENTS = WORKSPACE / "components"\n'
         'CLASSES = WORKSPACE / "classes"\n'
         'sys.path.insert(0, os.environ.get("CLOD_CHECKOUT") or str(WORKSPACE / "clod"))\n'
         'from clod.model import DEFAULT_NAMESPACE, PACKAGE_PREFIX, canonical, digest, short_name  # noqa: E402\n'
         'PREFIX = PACKAGE_PREFIX + DEFAULT_NAMESPACE\n'),
        ('read(COMPONENTS / candidate["component"].split("/", 1)[1] / "component.json")',
         'read(COMPONENTS / short_name(candidate["component"]) / "component.json")'),
        ('"format": 2, "name": f"{SCOPE}/webshop-recipe"', '"format": 3, "name": f"{PREFIX}/webshop-recipe"'),
    ],
    "authoring/try_install.py": [
        ("It uses only the frozen aepm in\nrecipes/webshop/drafts/aepm, as an agent would:",
         "It uses only the workspace's clod\ncheckout (CLOD_CHECKOUT), as an agent would:"),
        ("every component in --components (default drafts/components)", "every component in --components (default the workspace's components/)"),
        ('DRAFTS = Path(os.environ.get("WEBSHOP_WORKSPACE") or RECIPE / "drafts").resolve()\nAEPM = DRAFTS / "aepm"\n',
         'WORKSPACE = RECIPE.parent.parent.resolve()\nCLOD = Path(os.environ.get("CLOD_CHECKOUT") or WORKSPACE / "clod").resolve()\n'),
        ("node_modules (385 MB in drafts/app on 2026-11-26)", "node_modules (385 MB on 2026-11-26)"),
        ('sys.path.insert(0, str(AEPM))\n'
         'import aepm as _aepm  # noqa: E402\n'
         '\n'
         'if not Path(_aepm.__file__).resolve().is_relative_to(AEPM.resolve()):\n'
         '    raise SystemExit(f"aepm comes from {_aepm.__file__}, not the frozen copy in {AEPM}; clear PYTHONPATH")\n'
         'from aepm import ledger, space  # noqa: E402\n'
         'from aepm.io import load, write  # noqa: E402\n'
         'from aepm.model import SCOPE, AepmError  # noqa: E402\n'
         'from aepm.state import process_start  # noqa: E402\n'
         'from aepm.trust import publish_release, publish_review  # noqa: E402\n',
         'sys.path.insert(0, str(CLOD))\n'
         'import clod as _clod  # noqa: E402\n'
         '\n'
         'if not Path(_clod.__file__).resolve().is_relative_to(CLOD):\n'
         '    raise SystemExit(f"clod comes from {_clod.__file__}, not the checkout in {CLOD}; clear PYTHONPATH")\n'
         'from clod import ledger, space  # noqa: E402\n'
         'from clod.io import load, write  # noqa: E402\n'
         'from clod.model import DEFAULT_NAMESPACE, PACKAGE_PREFIX, ClodError, short_name  # noqa: E402\n'
         'from clod.state import process_start  # noqa: E402\n'
         'from clod.trust import publish_release, publish_review  # noqa: E402\n'
         '\n'
         'PREFIX = PACKAGE_PREFIX + DEFAULT_NAMESPACE\n'),
        ("f\"review-{ref['name'].split('/')[1]}\"", "f\"review-{short_name(ref['name'])}\""),
        ("reference = f\"{recipe['name'].split('/', 1)[1]}@{recipe['version']}\"", "reference = f\"{short_name(recipe['name'])}@{recipe['version']}\""),
        ('parser.add_argument("--components", type=Path, default=DRAFTS / "components")',
         'parser.add_argument("--components", type=Path, default=WORKSPACE / "components")'),
    ],
    "authoring/try_install_test.py": [
        ("the store step against the frozen aepm with real components of drafts/components.",
         "the store step against the workspace's clod with real components of its components/."),
        ('COMPONENTS = T.DRAFTS / "components"', 'COMPONENTS = T.WORKSPACE / "components"'),
        ('"""The store step with the frozen aepm: pack,', '"""The store step with the workspace\'s clod: pack,'),
        ('name.startswith("class clodhub/")', 'name.startswith("class pkg:clod/com.clodhub/")'),
    ],
    "authoring/draw_default_design.py": [
        ('DRAFTS = Path(os.environ.get("WEBSHOP_WORKSPACE") or ROOT / "drafts")\n'
         'sys.path.insert(0, str(DRAFTS / "aepm"))\n'
         'from aepm import recipe as evaluator  # noqa: E402\n'
         'from aepm.diagram import generate as diagram  # noqa: E402\n',
         'WORKSPACE = ROOT.parent.parent\n'
         'COMPONENTS = WORKSPACE / "components"\n'
         'sys.path.insert(0, os.environ.get("CLOD_CHECKOUT") or str(WORKSPACE / "clod"))\n'
         'from clod import recipe as evaluator  # noqa: E402\n'
         'from clod.diagram import generate as diagram  # noqa: E402\n'
         'from clod.model import short_name  # noqa: E402\n'),
        ('evaluator.World.from_directories(ROOT, DRAFTS / "components")', 'evaluator.World.from_directories(ROOT, COMPONENTS)'),
        ('read(DRAFTS / "components" / component["name"].split("/", 1)[1] / "visual" / "definition.json")',
         'read(COMPONENTS / short_name(component["name"]) / "visual" / "definition.json")'),
        ('chosen = {c["id"]: c["name"].split("/", 1)[1] for c in design["components"]}',
         'chosen = {c["id"]: short_name(c["name"]) for c in design["components"]}'),
    ],
    "authoring/assemble_local.py": [
        ("from the storefront sources and the drafts components, for local checks.",
         "from the storefront sources and the shared components, for local checks."),
        ('DRAFTS = Path(os.environ.get("WEBSHOP_WORKSPACE") or RECIPE / "drafts")\nCOMPONENTS = DRAFTS / "components"\n',
         'WORKSPACE = RECIPE.parent.parent\nCOMPONENTS = WORKSPACE / "components"\n'),
        ('parser.add_argument("--out", type=Path, default=DRAFTS / "app")', 'parser.add_argument("--out", type=Path, default=RECIPE / "drafts" / "app")'),
    ],
    "authoring/take_screenshots.py": [
        ("(aepm/model.py)", "(clod/clod/model.py)"),
    ],
    "authoring/openrpc.py": [
        ("import json\nimport os\nfrom pathlib import Path\n", "import json\nfrom pathlib import Path\n"),
        ("# The drafts workspace holds the web shop's classes until ClodHub's rename round is pushed; never write the shared classes/.\n"
         'DRAFTS = Path(os.environ.get("WEBSHOP_WORKSPACE", Path(__file__).resolve().parent.parent / "drafts")).resolve()\n'
         'CLASSES = DRAFTS / "classes"\n'
         'SHARED_CLASSES = (Path(__file__).resolve().parents[3] / "classes").resolve()\n',
         "# Our classes are folders of the workspace's classes/; a class folder ClodHub's tools/library.json lists is never written.\n"
         "WORKSPACE = Path(__file__).resolve().parents[3]\n"
         'CLASSES = WORKSPACE / "classes"\n'
         'CLODHUB_CLASSES = set(json.loads((WORKSPACE / "tools" / "library.json").read_text(encoding="utf-8"))["classes"])\n'),
        ("    if target.is_relative_to(SHARED_CLASSES):\n"
         "        raise SystemExit(f\"refusing to write {target}: the shared classes/ folder is ClodHub's; write under openrpc.CLASSES ({CLASSES})\")\n",
         "    if target.parent.name in CLODHUB_CLASSES:\n"
         "        raise SystemExit(f\"refusing to write {target}: {target.parent.name} is ClodHub's class (tools/library.json)\")\n"),
    ],
    "INSTRUCTIONS.md": [
        ("The components and classes are in `drafts/` until ClodHub's rename round is pushed (`drafts/README.md`). From the repository root:\n"
         "- Components: `python3.12 -B authoring/build_components.py NAME --render --check`.\n",
         "The components are in the shared workspace, `components/<name>/` with their classes in `classes/<name>-class/`, listed in "
         "`library.json`, which ClodHub's tools read through `CLOD_LIBRARY`. From the workspace root:\n"
         "- Components: `python3.12 -B recipes/webshop/authoring/build_shared.py [NAME ...]`.\n"
         "\n"
         "From the repository root:\n"),
        ("- A runnable shop from the drafts: ", "- A runnable shop from the shared components: "),
    ],
    "AGENTS.md": [
        ("package `clodhub/webshop-recipe` (`pkg:clod/com.clodhub/webshop-recipe` once ClodHub's rename round lands).",
         "package `pkg:clod/com.clodhub/webshop-recipe`."),
    ],
    ".opencode/knowledge/workflow.md": [
        ("(ClodHub's commands in its order, with `CLOD_LIBRARY`, guarded). Until ClodHub answers, it does not start "
         "`classes/generate.py` or `classes/check_scaffolder.py`, which write into ClodHub's `classes/`; `--workspace DIR --prepare` "
         "runs everything in a copy.",
         "(ClodHub's commands in its order, with `CLOD_LIBRARY` and `CLOD_UPSTREAM_CACHE=recipes/webshop/upstream`, guarded; the "
         "classes checks' proofs go to `proof/`); `--workspace DIR --prepare` runs everything in a copy."),
        ("`python3.12 -B scripts/make_component.py --render --check` (needs `images/` from `authoring/take_screenshots.py`).",
         "`python3.12 -B scripts/make_component.py --render --check` (needs `images/` from `authoring/take_screenshots.py`); it runs "
         "ClodHub's `classes/generate.py`, which bundles the slots' classes and writes the foundations because `library.json` lists "
         "the recipe."),
        ("aepm's evaluator (`aepm.recipe.World.from_directories(ROOT, drafts/components)`, `aepm.recipe.evaluate`)",
         "clod's evaluator (`clod.recipe.World.from_directories(ROOT, components)` with the workspace's `components/`, "
         "`clod.recipe.evaluate`)"),
    ],
}
# Edits by pattern, for the 22 class document scripts of authoring/interfaces.
INTERFACE_EDITS = (
    (re.compile(r'HERE\.parent\.parent / "drafts" / '), "HERE.parents[3] / "),
    (re.compile(r"drafts/classes/"), "classes/"),
    (re.compile(r'"format": 2, "name": "'), '"format": 3, "name": "'),
)


class Migration:
    def __init__(self, root):
        self.root = root
        self.texts, self.counts, self.stops = {}, {}, []

    def text(self, relative):
        if relative not in self.texts:
            self.texts[relative] = (self.root / relative).read_text(encoding="utf-8")
        return self.texts[relative]

    def count(self, relative, kind, number=1):
        if number:
            self.counts.setdefault(relative, {}).setdefault(kind, 0)
            self.counts[relative][kind] += number

    def stop(self, relative, line, reason, text=""):
        self.stops.append((relative, line, reason, text.strip()[:160]))

    def edit(self, relative, old, new):
        text = self.text(relative)
        if old in text and not (old in new and new in text):
            self.texts[relative] = text.replace(old, new, 1)
            self.count(relative, "exact edits")
        elif new not in text:
            self.stop(relative, 0, "an expected text is missing", old.splitlines()[0])

    def rename(self, relative, scope=False):
        text = self.text(relative)
        for pattern, replacement in RULES:
            text, number = pattern.subn(replacement, text)
            self.count(relative, "renames", number)
        if scope:
            text, number = re.subn(r"\bSCOPE\b", "PREFIX", text)
            self.count(relative, "renames", number)
        self.texts[relative] = text

    def interface_scripts(self):
        for path in sorted((self.root / INTERFACE_SCRIPTS).glob("*.py")):
            relative = path.relative_to(self.root).as_posix()
            text = self.text(relative)
            for pattern, replacement in INTERFACE_EDITS:
                text, number = pattern.subn(replacement, text)
                self.count(relative, "pattern edits", number)
            self.texts[relative] = text
            self.rename(relative)

    def structured(self):
        """recipe.json in format 3 with the new names; the recipe in library.json; authoring/foundations.json from component.json."""
        def renamed(value):
            if isinstance(value, str):
                for pattern, replacement in RULES:
                    value = pattern.sub(replacement, value)
                return value
            if isinstance(value, list):
                return [renamed(item) for item in value]
            if isinstance(value, dict):
                return {key: renamed(item) for key, item in value.items()}
            return value

        recipe = json.loads(self.text("recipe.json"))
        migrated = {**renamed(recipe), "format": 3}
        if migrated != recipe:
            self.texts["recipe.json"] = json.dumps(migrated, indent=2, ensure_ascii=False) + "\n"
            self.count("recipe.json", "names and format")
        listing = json.loads(self.text("library.json"))
        if self.root.name not in listing["recipes"]:
            listing["recipes"] = sorted(set(listing["recipes"]) | {self.root.name})
            self.texts["library.json"] = json.dumps(listing, indent=2) + "\n"
            self.count("library.json", "recipe listed")
        if not (self.root / "authoring/foundations.json").is_file():
            manifest = json.loads(self.text("component.json"))
            foundations = {key: renamed(manifest[key]) for key in ("platforms", "toolchains", "upstream", "compatibility", "maintenance",
                                                                    "release", "images", "vulnerabilityWaivers")}
            foundations.update(classes=[], implements=[])
            self.texts["authoring/foundations.json"] = json.dumps(foundations, indent=2, ensure_ascii=False) + "\n"
            self.count("authoring/foundations.json", "made from component.json")

    def leftovers(self):
        """Old names left in the recipe's own text: a decision, a document a person rewrites, or no rule covers them."""
        for current, directories, names in os.walk(self.root):
            here = Path(current)
            directories[:] = sorted(name for name in directories if name not in SKIPPED_FOLDERS)
            for name in sorted(names):
                relative = (here / name).relative_to(self.root).as_posix()
                if relative in NOT_SCANNED or relative.startswith(GENERATED):
                    continue
                try:
                    text = self.texts[relative] if relative in self.texts else (here / name).read_text(encoding="utf-8")
                except (UnicodeDecodeError, OSError):
                    continue
                decision = next((item for item in DECISIONS if item[0] == relative), None)
                if decision and decision[1] == "":
                    self.stop(relative, 1, decision[2])
                    continue
                for number, line in enumerate(text.splitlines(), 1):
                    if decision and decision[1] in line:
                        self.stop(relative, number, decision[2], line)
                        continue
                    found = [label for label, pattern in OLD_NAMES.items() if pattern.search(line)]
                    if not found or any(relative == path and kept in line for path, kept in KEPT):
                        continue
                    if relative in PERSON_DOCUMENTS:
                        self.stop(relative, number, "a person rewrites it (" + ", ".join(found) + ")", line)
                    else:
                        self.stop(relative, number, "no rule covers " + ", ".join(found), line)

    def run(self):
        for relative, edits in EDITS.items():
            for old, new in edits:
                self.edit(relative, old, new)
        for relative in RENAMED:
            self.rename(relative, scope=relative in SCOPE_TO_PREFIX)
        self.interface_scripts()
        self.structured()
        self.leftovers()

    def changed(self):
        return {relative: text for relative, text in self.texts.items()
                if not (self.root / relative).is_file() or (self.root / relative).read_text(encoding="utf-8") != text}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--target", type=Path, required=True, help="the recipe folder")
    parser.add_argument("--dry-run", action="store_true", help="report the changes and stops; write nothing")
    arguments = parser.parse_args()
    root = arguments.target.resolve()
    if not (root / "recipe.json").is_file() or not (root / "library.json").is_file():
        parser.error(f"{root} is not the web shop recipe's folder (recipe.json, library.json)")
    migration = Migration(root)
    migration.run()
    changed = migration.changed()
    for relative in sorted(changed):
        counts = ", ".join(f"{number} {kind}" for kind, number in migration.counts.get(relative, {}).items())
        print(f"{'would change' if arguments.dry_run else 'changed'}: {relative} ({counts})")
        if not arguments.dry_run:
            (root / relative).parent.mkdir(parents=True, exist_ok=True)
            (root / relative).write_text(changed[relative], encoding="utf-8")
    for relative, line, reason, text in migration.stops:
        print(f"stop: {relative}:{line}: {reason}" + (f" | {text}" if text else ""))
    print(f"{len(changed)} files {'to change' if arguments.dry_run else 'changed'}; {len(migration.stops)} stops")
    return 2 if migration.stops else 0


if __name__ == "__main__":
    sys.exit(main())
