#!/usr/bin/env python3.12
"""Copy the web shop's components and classes from drafts/ into the shared workspace layout, renamed for ClodHub's round
(clod a2deca8, library-tools 9e4945d, classes 8a6b672).

Usage: python3.12 -B recipes/webshop/authoring/move_to_shared.py [--target DIR] [--replace] [--dry-run]

Takes every folder of drafts/components/ and every drafts/classes/*-class that tools/library.json does not list, and writes
them as DIR/components/<name>/ (with its .git) and DIR/classes/<name>-class/. DIR is the workspace root by default. drafts/
is only read; a folder that tools/library.json lists is never written.

- Names: interface types and data formats ae/<x> become com.clodhub/<x>; package names clodhub/<name> become
  pkg:clod/com.clodhub/<name> (GitHub repositories clodhub/<name> stay); aepm becomes clod, AEPM_ CLOD_, .aepm .clod,
  AepmError ClodError; npm scopes in package URLs are written %40.
- Classes: format 3, the shared runtime.mjs, the inventory and digest recomputed as classes/generate.py does.
- Components: authoring/spec.json gets sourceRevision and its classes' new references; the class bundle under classes/ and
  the documents under interfaces/ are copied again from the renamed classes.
- The records engine: each byte copy of the engine before ce55b46 is replaced by the current one.
- Left for scaffold_component.py and classes/generate.py: component.json, visual/, PROVENANCE.md and tools.lock.json.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True
RECIPE = Path(__file__).resolve().parent.parent
DRAFTS = RECIPE / "drafts"
WORKSPACE = RECIPE.parent.parent
LIBRARY = WORKSPACE / "tools" / "library.json"
SHARED_CLASSES = WORKSPACE / "classes"
SOURCE_REVISION = "219d7dc979278f850fe0efd83c5e11eee26c3217"
# The records engine as the recipe's commit 8e8f26d bundled it; the records builder's change (ce55b46) left copies of it.
OLD_RECORDS_ENGINE = "b2b172afe387985ebb01cad7b86b13ae3dd5ae786bd8d137831baa17ab53d646"
RECORDS_COPIES = [f"classes/{name}-class/records.ts" for name in
                  ("email-verification", "gift-cards", "member-pricing", "opening-hours", "promotions", "reservations")]
RECORDS_COPIES += [f"components/{name}/tests/fixtures/records.ts" for name in
                   ("email-verification", "gift-cards", "google-calendar", "member-pricing", "opening-hours", "promotions",
                    "records-calendar", "reservations")]
PRUNED = {".git", "node_modules", "__pycache__"}
IGNORED = shutil.ignore_patterns("node_modules", "__pycache__", ".DS_Store")
# Supplied third-party bytes and generated outputs are never renamed.
UNRENAMED_NAMES = {"LICENCE", "NOTICE", "package-lock.json", "component.json"}
UNRENAMED_TOP = {"notices", "visual", "classes", "interfaces"}
RULES = (
    (re.compile(r"\b([Aa])n ae/(?=[a-z])"), r"\1 com.clodhub/"),
    (re.compile(r"(?<![\w./@:-])ae/(?=[a-z])"), "com.clodhub/"),
    (re.compile(r"(?<![\w./@:-])(?<!Repository: `)clodhub/(?=[a-z])"), "pkg:clod/com.clodhub/"),
    (re.compile(r"pkg:npm/@"), "pkg:npm/%40"),
    (re.compile(r"\bAEPM_"), "CLOD_"),
    (re.compile(r"\bAepmError\b"), "ClodError"),
    (re.compile(r"\.aepm\b"), ".clod"),
    (re.compile(r"\b([Aa])n aepm\b"), r"\1 clod"),
    (re.compile(r"\baepm\b"), "clod"),
    (re.compile(r"\bAepm\b"), "Clod"),
)
OLD_REBUILD = re.compile(r"Rebuild from the workspace root: `python3\.12 -B recipes/webshop/authoring/build_components\.py (\S+) "
                         r"--render --check` \(scaffold, class bundle, foundations, component checker and class suites\)\.")
NEW_REBUILD = (r"Rebuild from the workspace root: `python3.12 -B recipes/webshop/authoring/build_shared.py \1` (scaffold, ClodHub's "
               r"generate.py, required-interface sync, scaffolder and component checks, class suites, known vulnerabilities).")
KOTLIN = re.compile(r"(?<![\w.])ae\.[a-z]\w*")


class MoveError(Exception):
    pass


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    """RFC 8785 for the documents here, which hold no floating-point numbers."""
    if value is None or value is True or value is False:
        return {None: "null", True: "true", False: "false"}[value]
    if type(value) is int:
        if abs(value) > 2 ** 53 - 1:
            raise MoveError("an integer outside the canonical range")
        return str(value)
    if type(value) is str:
        return json.dumps(value, ensure_ascii=False)
    if type(value) is list:
        return "[" + ",".join(canonical(item) for item in value) + "]"
    if type(value) is dict:
        keys = sorted(value, key=lambda key: key.encode("utf-16-be", "surrogatepass"))
        return "{" + ",".join(json.dumps(key, ensure_ascii=False) + ":" + canonical(value[key]) for key in keys) + "}"
    raise MoveError(f"cannot canonicalise a {type(value).__name__}")


def digest(value):
    return sha256(canonical(value).encode("utf-8"))


def dump(value):
    return json.dumps(value, indent=2, ensure_ascii=False) + "\n"


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def rename(text):
    for pattern, replacement in RULES:
        text = pattern.sub(replacement, text)
    return OLD_REBUILD.sub(NEW_REBUILD, text)


def text_of(path):
    data = path.read_bytes()
    if b"\0" in data:
        return None
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return None


def files(root):
    """(path, relative path) of every file under root, outside .git, node_modules and __pycache__."""
    for current, directories, names in os.walk(root):
        directories[:] = sorted(name for name in directories if name not in PRUNED)
        for name in sorted(names):
            path = Path(current) / name
            if path.is_file() and not path.is_symlink():
                yield path, path.relative_to(root)


def rename_tree(root, skip, log):
    """Rename every text file under root except the skipped, supplied and generated ones."""
    for path, relative in files(root):
        if relative.as_posix() in skip or relative.parts[0] in UNRENAMED_TOP or path.name in UNRENAMED_NAMES \
                or path.name.startswith("LICENSE") or "vendor" in relative.parts:
            continue
        text = text_of(path)
        if text is None:
            continue
        renamed = rename(text)
        if renamed != text:
            path.write_text(renamed, encoding="utf-8")
        for match in KOTLIN.finditer(renamed):
            log.append(f"not renamed (a Kotlin package?): {root.name}/{relative}: {match.group(0)}")


def listed():
    document = read(LIBRARY)
    return set(document["components"]), set(document["classes"])


def ours():
    """Our component and class folder names in drafts/, and the drafts' components that tools/library.json lists."""
    components, classes = listed()
    folders = sorted(p.name for p in (DRAFTS / "components").iterdir() if p.is_dir())
    own_classes = sorted(p.name for p in (DRAFTS / "classes").glob("*-class") if p.is_dir() and p.name not in classes)
    return [name for name in folders if name not in components], own_classes, [name for name in folders if name in components]


def git(directory, *arguments):
    result = subprocess.run(["git", "-C", str(directory), *arguments], capture_output=True, text=True)
    return result.returncode, result.stdout.strip()


def check_targets(target, components, classes, replace):
    """Refusals before anything is written: listed names, existing folders without --replace, and a component copy that
    holds work the drafts lack."""
    listed_components, listed_classes = listed()
    problems = []
    for name in components:
        folder = target / "components" / name
        if name in listed_components:
            problems.append(f"components/{name} is listed in tools/library.json")
        elif folder.exists() and not replace:
            problems.append(f"{folder} exists (give --replace to write over it)")
        elif folder.exists() and (folder / ".git").is_dir():
            _, status = git(folder, "status", "--porcelain")
            _, head = git(folder, "rev-parse", "HEAD")
            known, _ = git(DRAFTS / "components" / name, "cat-file", "-e", head + "^{commit}")
            if status or known != 0:
                problems.append(f"{folder} has changes or commits the drafts lack; --replace would lose them")
    for name in classes:
        if name in listed_classes:
            problems.append(f"classes/{name} is listed in tools/library.json")
        elif (target / "classes" / name).exists() and not replace:
            problems.append(f"{target / 'classes' / name} exists (give --replace to write over it)")
    if problems:
        raise MoveError("refused:\n  " + "\n  ".join(problems))


def refresh_records(copy, relative, engine, log):
    if sha256(copy.read_bytes()) == OLD_RECORDS_ENGINE:
        copy.write_bytes(engine)
        log.append(f"records engine refreshed: {relative}")
    else:
        log.append(f"not a byte copy of the old records engine, left as it is: {relative}")


def move_class(source, destination, engine, log):
    """Copy and rename one class folder; returns its bundle and the digest of the drafts' descriptor."""
    shutil.copytree(source, destination, symlinks=True, ignore=IGNORED)
    skip = {"runtime.mjs"}
    relative = f"classes/{destination.name}/records.ts"
    if relative in RECORDS_COPIES:
        skip.add("records.ts")
        refresh_records(destination / "records.ts", relative, engine, log)
    rename_tree(destination, skip, log)
    shutil.copyfile(SHARED_CLASSES / "runtime.mjs", destination / "runtime.mjs")
    descriptor = read(destination / "class.json")
    descriptor["format"] = 3
    descriptor["inventory"] = [{"path": f"classes/{destination.name}/{path.name}", "digest": sha256(path.read_bytes())}
                               for path in sorted(destination.iterdir())
                               if path.is_file() and path.name not in ("class.json", "README.md")]
    (destination / "class.json").write_text(dump(descriptor), encoding="utf-8")
    reference = {"name": descriptor["name"], "version": descriptor["version"], "digest": digest(descriptor)}
    return {"reference": reference, "descriptor": descriptor, "folder": destination}, digest(read(source / "class.json"))


def shared_bundles():
    """The classes tools/library.json lists, as they are in the workspace's classes/ (read only)."""
    _, listed_classes = listed()
    result = {}
    for name in sorted(listed_classes):
        descriptor = read(SHARED_CLASSES / name / "class.json")
        result[name] = {"reference": {"name": descriptor["name"], "version": descriptor["version"], "digest": digest(descriptor)},
                        "descriptor": descriptor, "folder": SHARED_CLASSES / name}
    return result


def interface_documents(shared, own, log):
    """(type, version) -> bytes of the class document that defines it; ours first."""
    found = {}
    for bundles in (own, shared):
        for name, bundle in bundles.items():
            for port in bundle["descriptor"]["provides"]:
                key = (port["type"], port["version"])
                data = (bundle["folder"] / Path(port["path"]).name).read_bytes()
                if key in found and found[key] != data:
                    log.append(f"{key[0]} {key[1]} is defined by more than one class; {name}'s document is not used")
                found.setdefault(key, data)
    return found


def with_source_revision(spec, name, log):
    if "sourceRevision" in spec:
        if spec["sourceRevision"] != SOURCE_REVISION:
            log.append(f"{name}: sourceRevision {spec['sourceRevision']} kept")
        return spec
    result = {}
    for key, value in spec.items():
        result[key] = value
        if key == "version":
            result["sourceRevision"] = SOURCE_REVISION
    return result


def move_component(source, destination, bundles, documents, engine, log):
    shutil.copytree(source, destination, symlinks=True, ignore=IGNORED)
    skip = set()
    relative = f"components/{destination.name}/tests/fixtures/records.ts"
    if relative in RECORDS_COPIES:
        skip.add("tests/fixtures/records.ts")
        refresh_records(destination / "tests/fixtures/records.ts", relative, engine, log)
    rename_tree(destination, skip, log)

    spec_path = destination / "authoring" / "spec.json"
    spec = with_source_revision(read(spec_path), destination.name, log)
    implemented = []
    for reference in spec["implements"]:
        slug = reference["name"].rsplit("/", 1)[1]
        if slug not in bundles:
            raise MoveError(f"{destination.name}: implements {reference['name']}, which is neither ours nor listed")
        implemented.append(bundles[slug])
    spec["classes"] = [{"reference": bundle["reference"], "descriptor": bundle["descriptor"]} for bundle in implemented]
    spec["implements"] = [bundle["reference"] for bundle in implemented]
    spec_path.write_text(dump(spec), encoding="utf-8")

    # The class bundle, as classes/generate.py copies it.
    shutil.rmtree(destination / "classes", ignore_errors=True)
    for bundle in implemented:
        folder = destination / "classes" / bundle["folder"].name
        folder.mkdir(parents=True)
        for entry in bundle["descriptor"]["inventory"]:
            shutil.copyfile(bundle["folder"] / Path(entry["path"]).name, folder / Path(entry["path"]).name)

    # Provided and required documents and data formats, byte copies of the class documents.
    interfaces = destination / "interfaces"
    interfaces.mkdir(exist_ok=True)
    written = set()
    for key in ("provides", "requires"):
        for port in spec[key]:
            data = documents.get((port["type"], port["version"]))
            if data is None:
                raise MoveError(f"{destination.name}: no class defines {port['type']} {port['version']}")
            path = port.get("path") or f"interfaces/{port['id']}.json"
            (destination / path).write_bytes(data)
            written.add(path)
    for bundle in implemented:
        for schema in sorted(bundle["folder"].glob("*.schema.json")):
            (interfaces / schema.name).write_bytes(schema.read_bytes())
            written.add(f"interfaces/{schema.name}")
    for path in sorted(interfaces.iterdir()):
        relative = f"interfaces/{path.name}"
        if relative in written:
            continue
        if path.name.startswith("required-"):
            path.unlink()
            log.append(f"{destination.name}: removed {relative}, which no requirement names")
            continue
        text = text_of(path)
        if text is not None and rename(text) != text:
            path.write_text(rename(text), encoding="utf-8")
        log.append(f"{destination.name}: {relative} is no class document; renamed in place")


def leftover_engines(root, names, log):
    for kind, folder_names in names:
        for name in folder_names:
            for path, relative in files(root / kind / name):
                if path.name == "records.ts" and sha256(path.read_bytes()) == OLD_RECORDS_ENGINE:
                    log.append(f"still the old records engine: {kind}/{name}/{relative}")


def move(target, replace, log):
    components, classes, skipped = ours()
    for name in skipped:
        log.append(f"skipped components/{name}: tools/library.json lists it")
    check_targets(target, components, classes, replace)
    if "records-class" not in classes:
        raise MoveError("records-class is not among the drafts' classes")
    staging = target / ".webshop-move-staging"
    if staging.exists():
        raise MoveError(f"{staging} exists: an earlier run stopped; remove it first")
    try:
        (staging / "classes").mkdir(parents=True)
        (staging / "components").mkdir()
        bundles, old_digests = {}, {}
        bundles["records-class"], old_digests["records-class"] = move_class(
            DRAFTS / "classes/records-class", staging / "classes/records-class", None, log)
        engine = (staging / "classes/records-class/records.ts").read_bytes()
        for name in classes:
            if name != "records-class":
                bundles[name], old_digests[name] = move_class(DRAFTS / "classes" / name, staging / "classes" / name, engine, log)
        shared = shared_bundles()
        documents = interface_documents(shared, bundles, log)
        for name in components:
            move_component(DRAFTS / "components" / name, staging / "components" / name, {**shared, **bundles}, documents, engine, log)
        leftover_engines(staging, (("classes", classes), ("components", components)), log)
        for name in classes:
            log.append(f"class {name}: digest {old_digests[name][:12]} -> {bundles[name]['reference']['digest'][:12]}")
        for kind, names in (("classes", classes), ("components", components)):
            (target / kind).mkdir(parents=True, exist_ok=True)
            for name in names:
                final = target / kind / name
                if final.exists():
                    shutil.rmtree(final)
                os.replace(staging / kind / name, final)
    finally:
        shutil.rmtree(staging, ignore_errors=True)
    return components, classes


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--target", type=Path, default=WORKSPACE, help="the folder that receives components/ and classes/")
    parser.add_argument("--replace", action="store_true", help="write over our folders that already exist there")
    parser.add_argument("--dry-run", action="store_true", help="do everything in a scratch folder and report it")
    arguments = parser.parse_args()
    target = arguments.target.resolve()
    log = []
    try:
        if arguments.dry_run:
            components, classes, _ = ours()
            check_targets(target, components, classes, arguments.replace)
            with tempfile.TemporaryDirectory(prefix="webshop-move-dry-run-") as scratch:
                move(Path(scratch).resolve(), False, log)
            summary = f"dry run: nothing written; would write {len(components)} components and {len(classes)} classes under {target}"
        else:
            components, classes = move(target, arguments.replace, log)
            summary = f"wrote {len(components)} components and {len(classes)} classes under {target}"
    except MoveError as error:
        print("\n".join(log))
        print(f"error: {error}", file=sys.stderr)
        return 1
    print("\n".join(log))
    print(summary)
    print("component.json, visual/, PROVENANCE.md and tools.lock.json stay the drafts' until "
          "recipes/webshop/authoring/build_shared.py runs scaffold_component.py and classes/generate.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
