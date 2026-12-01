#!/usr/bin/env python3.12
"""Build the web shop's components in the shared workspace with ClodHub's commands, reading our own list
recipes/webshop/library.json through CLOD_LIBRARY. Upstream entries classes/upstream/ holds are read there; new ones are
fetched into recipes/webshop/upstream/ (CLOD_UPSTREAM_CACHE) and reach ClodHub's cache by a classes pull request.

Usage: python3.12 -B recipes/webshop/authoring/build_shared.py [NAME ...] [--no-tests] [--workspace DIR [--prepare]]

From the workspace root, with PYTHONPATH, CLOD_CHECKOUT and CLOD naming its clod/ and CLOD_LIBRARY our list, in ClodHub's order
(NAMEs default to every component of the list); the classes checks write their proofs to recipes/webshop/proof/:
1. tools/scaffold_component.py components/NAME --spec components/NAME/authoring/spec.json --render, for each component;
2. classes/generate.py;
3. tools/sync_required_interfaces.py; when it writes a required document, again from 1, at most three rounds;
4. tools/sync_required_interfaces.py --check, classes/check_scaffolder.py, classes/check_reproduction.py;
5. tools/check_component.py --allow-network for each NAME, or --all when no NAME is given;
6. classes/check_local.py: each implemented class's own suites against its components, with the CLOD_ variables;
7. tools/tests/test_class_documents.py's library test: every listed component holds its classes' current documents;
8. tools/vulnerabilities.py for each component.

Every file of ClodHub's checkouts is recorded first (shared_guard.py) and compared after each command; in the shared
workspace a difference stops the build at once and nothing is restored. --workspace DIR builds a rehearsal copy instead
(--prepare first copies clod/, tools/, ClodHub's classes/, the component standard and our list into it, where missing):
every command runs there, with the list and proofs under DIR/recipes/webshop/, and the changes to the
copied ClodHub files are reported.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent
WORKSPACE = RECIPE.parent.parent
OUR_LIST = RECIPE / "library.json"
LIST_IN_WORKSPACE = Path("recipes/webshop/library.json")
PYTHON = Path("/Users/george/.pyenv/versions/3.12.8/bin/python3.12")
MAXIMUM_ROUNDS = 3

sys.path.insert(0, str(HERE))
import shared_guard  # noqa: E402


class Stop(Exception):
    pass


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


class Build:
    def __init__(self, root, names, rehearsal):
        self.root, self.names, self.rehearsal = root, names, rehearsal
        self.python = str(PYTHON if PYTHON.exists() else Path(sys.executable))
        listing = root / LIST_IN_WORKSPACE
        self.environment = {**os.environ, "PYTHONPATH": str(root / "clod"), "CLOD_CHECKOUT": str(root / "clod"),
                            "CLOD": str(root / "clod"), "CLOD_LIBRARY": str(listing),
                            "CLOD_UPSTREAM_CACHE": str(listing.parent / "upstream"), "PYTHONDONTWRITEBYTECODE": "1"}
        self.recorded = shared_guard.snapshot(root)
        self.failures = []

    def run(self, label, arguments):
        """Run one command from the workspace root, then compare ClodHub's files with the record."""
        print(f"$ {label}", flush=True)
        result = subprocess.run([self.python, "-B", *arguments], cwd=self.root, env=self.environment, capture_output=True, text=True)
        output = (result.stdout + result.stderr).strip()
        current = shared_guard.snapshot(self.root)
        changes = shared_guard.differences(self.recorded, current)
        if changes:
            print(f"{label} changed ClodHub's files:\n  " + "\n  ".join(changes))
            if not self.rehearsal:
                raise Stop(f"{label} wrote into ClodHub's checkouts; nothing was restored")
            self.recorded = current
        return result.returncode, output

    def regenerate(self):
        for round_number in range(1, MAXIMUM_ROUNDS + 1):
            for name in self.names:
                code, output = self.run(f"scaffold {name}", ["tools/scaffold_component.py", f"components/{name}",
                                                             "--spec", f"components/{name}/authoring/spec.json", "--render"])
                if code:
                    raise Stop(f"scaffold {name}: {output[-2000:]}")
            code, output = self.run("classes/generate.py", ["classes/generate.py"])
            print(output[-3000:])
            if code:
                raise Stop("classes/generate.py failed")
            code, output = self.run("sync_required_interfaces.py", ["tools/sync_required_interfaces.py"])
            print(output[-3000:])
            if code:
                raise Stop("sync_required_interfaces.py failed")
            if not any(line.startswith("wrote: ") for line in output.splitlines()):
                return round_number
        raise Stop(f"sync_required_interfaces.py still writes after {MAXIMUM_ROUNDS} rounds")

    def checks(self, run_tests):
        for label, arguments in (("sync_required_interfaces.py --check", ["tools/sync_required_interfaces.py", "--check"]),
                                 ("classes/check_scaffolder.py", ["classes/check_scaffolder.py"]),
                                 ("classes/check_reproduction.py", ["classes/check_reproduction.py"])):
            code, output = self.run(label, arguments)
            print(output[-3000:])
            if code:
                self.failures.append(label)
        tests = [] if run_tests else ["--no-tests"]
        if self.names == read(self.root / LIST_IN_WORKSPACE)["components"]:
            code, output = self.run("check_component.py --all", ["tools/check_component.py", "--all", "--allow-network", *tests])
            print(output)
            if code:
                self.failures.append("check_component.py --all")
        else:
            for name in self.names:
                code, output = self.run(f"check_component.py {name}",
                                        ["tools/check_component.py", f"components/{name}", "--allow-network", *tests])
                try:
                    report = json.loads(output[output.index("{"):])
                    print(f"{name}: ok {report['ok']}, {len(report['errors'])} errors, {len(report['warnings'])} warnings, "
                          f"tests {report['testsPassed']}/{report['testsRun']}")
                    for message in report["errors"]:
                        print(f"  error: {message}")
                except ValueError:
                    print(output[-3000:])
                if code:
                    self.failures.append(f"check_component.py {name}")
        code, output = self.run("classes/check_local.py", ["classes/check_local.py"])
        print(output[-6000:])
        if code:
            self.failures.append("classes/check_local.py")
        code, output = self.run("test_class_documents", ["-m", "unittest", "discover", "-s", "tools/tests", "-p", "test_class_documents.py",
                                                         "-k", "test_the_library_holds_its_classes_documents"])
        print(output[-3000:])
        if code:
            self.failures.append("tools/tests/test_class_documents.py")
        code, output = self.run("vulnerabilities.py", ["tools/vulnerabilities.py", *[f"components/{name}" for name in self.names]])
        print(output[-6000:])
        if code:
            self.failures.append("tools/vulnerabilities.py")


def prepare(root):
    """A rehearsal copy of ClodHub's folders and our list; existing files are kept."""
    ignored = shutil.ignore_patterns(".git", "__pycache__", ".DS_Store", "node_modules")
    for name in ("clod", "tools"):
        if not (root / name).exists():
            shutil.copytree(WORKSPACE / name, root / name, ignore=ignored)
    modules = root / "tools/standards/node_modules"
    if not modules.exists():
        modules.symlink_to(WORKSPACE / "tools/standards/node_modules")
    ours = shared_guard.our_classes(WORKSPACE)
    (root / "classes").mkdir(exist_ok=True)
    for entry in sorted((WORKSPACE / "classes").iterdir()):
        target = root / "classes" / entry.name
        if entry.name in ours or entry.name == ".git" or target.exists():
            continue
        if entry.is_dir():
            shutil.copytree(entry, target, ignore=ignored)
        else:
            shutil.copy2(entry, target)
    for relative, source in ((Path(".opencode/knowledge/component-standard.md"), WORKSPACE / ".opencode/knowledge/component-standard.md"),
                             (LIST_IN_WORKSPACE, OUR_LIST)):
        if not (root / relative).exists():
            (root / relative).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, root / relative)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--no-tests", action="store_true", help="the component checker leaves the package suites out")
    parser.add_argument("--workspace", type=Path, default=WORKSPACE, help="a rehearsal copy to build instead")
    parser.add_argument("--prepare", action="store_true", help="with --workspace, first copy ClodHub's folders and our list into it")
    arguments = parser.parse_args()
    root = arguments.workspace.resolve()
    rehearsal = root != WORKSPACE
    if arguments.prepare and not rehearsal:
        parser.error("--prepare needs --workspace")
    if arguments.prepare:
        prepare(root)
    if not (root / LIST_IN_WORKSPACE).is_file():
        parser.error(f"{root / LIST_IN_WORKSPACE} is missing")
    listed = read(root / LIST_IN_WORKSPACE)["components"]
    unknown = [name for name in arguments.names if name not in listed]
    if unknown:
        parser.error(f"not in {LIST_IN_WORKSPACE}: {', '.join(unknown)}")
    build = Build(root, arguments.names or listed, rehearsal)
    try:
        rounds = build.regenerate()
        print(f"regenerated in {rounds} round(s)")
        build.checks(not arguments.no_tests)
    except Stop as error:
        print(f"stopped: {error}")
        return 2
    if build.failures:
        print("failed: " + "; ".join(build.failures))
        return 1
    print("built: " + ", ".join(build.names))
    return 0


if __name__ == "__main__":
    sys.exit(main())
