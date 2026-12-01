#!/usr/bin/env python3.12
"""Find writes into ClodHub's checkouts without git: the size and SHA-256 of every file under clod/, tools/, classes/ (less
the class folders our components implement) and the components tools/library.json lists other than ours, .git/ left out.

Usage: python3.12 -B recipes/webshop/authoring/shared_guard.py save FILE [--workspace DIR]
       python3.12 -B recipes/webshop/authoring/shared_guard.py compare FILE [--workspace DIR]   (exit 1 on any difference)
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

RECIPE = Path(__file__).resolve().parent.parent
WORKSPACE = RECIPE.parent.parent
OUR_LIST = RECIPE / "library.json"


def our_components():
    """The components our list names: our own repositories, also where tools/library.json lists them."""
    return set(json.loads(OUR_LIST.read_text(encoding="utf-8"))["components"]) if OUR_LIST.is_file() else set()


def our_classes(workspace):
    """The class folders our components implement, read from their manifests (the workspace's, else the shared one's)."""
    folders = set()
    for name in our_components():
        manifest = next((base / "components" / name / "component.json" for base in (workspace, WORKSPACE)
                         if (base / "components" / name / "component.json").is_file()), None)
        if manifest:
            folders.update(entry["name"].rsplit("/", 1)[-1] for entry in json.loads(manifest.read_text(encoding="utf-8")).get("implements", []))
    return folders


def roots(workspace):
    yield workspace / "clod", set()
    yield workspace / "tools", set()
    yield workspace / "classes", our_classes(workspace)
    ours = our_components()
    for name in json.loads((workspace / "tools/library.json").read_text(encoding="utf-8"))["components"]:
        if name not in ours:
            yield workspace / "components" / name, set()


def snapshot(workspace=WORKSPACE):
    """Relative path -> "size:sha256" (or "link:target") of every guarded file."""
    workspace = Path(workspace)
    result = {}
    for top, left_out in roots(workspace):
        for current, directories, names in os.walk(top):
            here = Path(current)
            directories[:] = sorted(name for name in directories if name != ".git" and not (here == top and name in left_out))
            for name in names:
                path = here / name
                if path.is_symlink():
                    value = "link:" + os.readlink(path)
                else:
                    data = path.read_bytes()
                    value = f"{len(data)}:{hashlib.sha256(data).hexdigest()}"
                result[path.relative_to(workspace).as_posix()] = value
    return result


def differences(before, after):
    """Lines naming each added, removed and changed file."""
    lines = [f"added: {path}" for path in sorted(set(after) - set(before))]
    lines += [f"removed: {path}" for path in sorted(set(before) - set(after))]
    lines += [f"changed: {path}" for path in sorted(set(before) & set(after)) if before[path] != after[path]]
    return lines


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=("save", "compare"))
    parser.add_argument("file", type=Path)
    parser.add_argument("--workspace", type=Path, default=WORKSPACE)
    arguments = parser.parse_args()
    current = snapshot(arguments.workspace.resolve())
    if arguments.action == "save":
        arguments.file.write_text(json.dumps(current, sort_keys=True), encoding="utf-8")
        print(f"{len(current)} files recorded")
        return 0
    found = differences(json.loads(arguments.file.read_text(encoding="utf-8")), current)
    print("\n".join(found + [f"{len(found)} differences in {len(current)} files"]))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
