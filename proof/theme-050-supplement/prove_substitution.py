#!/usr/bin/env python3.12
"""Our substitution proofs of the web shop's icons and files slots, with the workspace's clod and a store try_install.py made
and kept (--keep): its packed, signed and reviewed packages, its policy and its owner key.

icons  install the default answers (lucide-icons), build, start, run tests/icons.e2e.test.ts; design again with
       --substitute icons=tabler-icons@0.1.0 and update in place (propose-update, approve, apply): only files below
       components/icons/ and clod's records (.clod/) may change; build, start, and the icons test again, now drawing tabler's.
files  install the default answers with files (filesystem-objects), build, start, upload and export (files.e2e.test.ts's first
       half with FILES_EXPORT); design again with --substitute files=s3-objects@0.1.0 (simulated) and propose the update in
       place, recording what clod answers; install that design as clod does, comparing it with the first install (only
       components/files/ and .clod/ may differ), build, start, import (the second half: the same bytes and metadata, served at
       /files/<name>); then the reverse in place: export again, update the s3-objects shop to filesystem-objects, import.
mail   resend-mail to postmark-mail in place: the guard's own test; the e2e files that read the outbox with each; every QR code
       attachment checked against the image the shop's own deskQr makes for the card code in its message, with four
       mutations refused; the two outboxes compared whole and in order after the normalisation rules; outgoing connections
       refused in the shop's node processes by a loaded guard (no-egress.mjs).
forms  install the default answers (radix-forms), build, start, run the desk's tests (forms.e2e.test.ts in Chrome, with the gift
       card and site tests); design again with --substitute forms=base-forms@0.1.0 and update in place: only components/forms/
       and .clod/ may change; verify, build, start, and the same tests again.
Usage: prove_substitution.py icons|files|kept|mail|forms --work DIR --store STORE --policy POLICY --owner-key PEM [--port N]
                             [--workspace DIR] [--recipe DIR] [--bind NAME=DIGEST ...]
--workspace is the workspace root (default /Users/george/Projects/com/my): its clod/ runs every clod command and is imported,
and its components/ gives postmark-mail, which the mail proof packs; the proofs read nothing in its classes/ (the store's
packages carry their classes). --recipe is the recipe folder (default WORKSPACE/recipes/webshop): its recipe.json names the
recipe the proofs design, and its authoring/ gives try_install.py and make_recipe.py.
--bind NAME=DIGEST (repeatable) requires every lock the proof resolves or installs to list the package NAME with that archive
digest, when it lists NAME at all: stripe-payments=f1676c43… binds stripe-payments 0.3.0 (commit 3fe71f1), which try_install.py
packs from its --components folder, since library.json lists it (try_install.py refuses --pack for it).
Every update keeps the generated folders the recipe declares (node_modules, .next, src/generated, data): before it, a step
checks that they are in place with every link inside them (try_install.kept_folders); propose-update, approve, apply and
finish-update run with them there; the report records the transfers from apply's journal, each declared folder present before
is checked to be the same folder after (moved, not copied), and finish-update's retained report; then the shop is built and
verified.
Prints one JSON summary, with the paths it used, and writes it to WORK/report.json; the logs are in WORK/logs."""
import argparse
import hashlib
import json
import os
import shutil
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
DEFAULT_WORKSPACE = Path("/Users/george/Projects/com/my")


def locations(arguments):
    """--workspace and --recipe, read before the recipe's own modules are imported; the defaults when not run as a script."""
    parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
    parser.add_argument("--workspace", type=Path)
    parser.add_argument("--recipe", type=Path)
    known, _ = parser.parse_known_args(arguments)
    workspace = (known.workspace or DEFAULT_WORKSPACE).resolve()
    return workspace, (known.recipe or workspace / "recipes" / "webshop").resolve(), known.workspace is not None


WORKSPACE, RECIPE, CHOSEN_WORKSPACE = locations(sys.argv[1:] if __name__ == "__main__" else [])
COMPONENTS = WORKSPACE / "components"
if CHOSEN_WORKSPACE:
    os.environ["CLOD_CHECKOUT"] = str(WORKSPACE / "clod")
sys.path.insert(0, str(RECIPE / "authoring"))
import try_install as T  # noqa: E402
import make_recipe  # noqa: E402

PATHS = {"workspace": str(WORKSPACE), "recipe": str(RECIPE), "clod": str(T.CLOD), "components": str(COMPONENTS),
         "tryInstall": str(Path(T.__file__).resolve()), "makeRecipe": str(Path(make_recipe.__file__).resolve()),
         "script": str(Path(__file__).resolve())}

# Left out of the trees compared around an update: the build's large folders, which the update moves whole (Proof.update checks
# that each came across). src/generated and data/ are compared.
SKIPPED = {"node_modules", ".next"}


def staged_failures(app):
    """The required-local suites that did not pass in the newest report of a failed propose-update's stage, with their reasons."""
    folder = app.parent / f".{app.name}.clod-transaction" / ".stage.clod-transaction" / "verification"
    reports = sorted(folder.glob("*.json"), key=lambda path: path.stat().st_mtime) if folder.is_dir() else []
    if not reports:
        return {}
    report = json.loads(reports[-1].read_text())
    return {suite["id"]: suite["reason"] for suite in report.get("suites", []) if suite.get("scope") == "required-local" and suite.get("status") != "passed"}


def tree(app):
    """Relative path -> sha256 of every file but npm's and the build's."""
    out = {}
    for path in sorted(app.rglob("*")):
        relative = path.relative_to(app)
        if relative.parts[0] in SKIPPED or not path.is_file():
            continue
        out[relative.as_posix()] = hashlib.sha256(path.read_bytes()).hexdigest()
    return out


def folders_below(app):
    """Every folder of the application, without going into node_modules or .next: the candidates for a transfer."""
    found = []
    for current, directories, _ in os.walk(app):
        relative = Path(current).relative_to(app)
        if relative.parts[:1] in (("node_modules",), (".next",), (".clod",)):
            directories[:] = []
            continue
        found.extend(Path(current) / name for name in directories)
    return found


def changes(before, after):
    return sorted({path for path in before.keys() | after.keys() if before.get(path) != after.get(path)})


def outside(paths, slot):
    """The changed paths that are neither below the slot's folder nor clod's records."""
    return [path for path in paths if not path.startswith((f"components/{slot}/", ".clod/"))]


class Proof:
    def __init__(self, options):
        self.work, self.store, self.policy, self.key, self.port = options.work, options.store, options.policy, options.owner_key, options.port
        self.recipe = json.loads((RECIPE / "recipe.json").read_text(encoding="utf-8"))
        self.reference = f"webshop-recipe@{self.recipe['version']}"
        self.binds = {(name if name.startswith("pkg:") else f"pkg:clod/com.clodhub/{name}"): digest
                      for name, digest in (item.split("=", 1) for item in options.bind)}
        self.steps, self.running, self.to_verify = [], [], []
        self.env = {}

    def archive(self):
        """The recipe archive the store holds for recipe.json's name and version: its digest, the one every lock names."""
        try:
            entries = json.loads((self.store / "catalogue.json").read_text(encoding="utf-8"))["entries"]
            found = [entry for entry in entries if entry["name"] == self.recipe["name"] and entry["version"] == self.recipe["version"]]
            return found[0]["digest"] if found else None
        except (OSError, ValueError, KeyError, TypeError):
            return None

    def step(self, name, action):
        started = time.monotonic()
        T.say(name)
        try:
            result = action()
        except Exception as error:  # noqa: BLE001  recorded and raised again
            self.steps.append({"step": name, "ok": False, "seconds": round(time.monotonic() - started, 1), "error": T.describe(error)})
            raise
        self.steps.append({"step": name, "ok": True, "seconds": round(time.monotonic() - started, 1), "result": result})
        return result

    def clod(self, args, name):
        result = T.clod(args, self.work, name)
        if not result.get("ok"):
            raise T.Step(f"clod {args[0]} refused: {T.refusal(result)}", result)
        return result["result"]

    def answers(self, name, changes_):
        path = self.work / f"{name}-answers.json"
        T.write(path, {**make_recipe.DEFAULT_ANSWERS, "siteAddress": f"http://localhost:{self.port}", **changes_})
        return path

    def design(self, name, answers, substitute=None):
        definition = self.work / f"{name}-definition.json"
        self.clod(["design", self.reference, "--store", str(self.store), "--answers", str(answers), "--out", str(definition),
                   *(["--substitute", substitute] if substitute else [])], f"{name}-design")
        loaded = T.load(definition)
        return definition, {item["id"]: f"{item['name'].rsplit('/', 1)[-1]}@{item['version']}" for item in loaded["components"] if item["id"] in ("icons", "files", "forms")}

    def bound(self, lock):
        """The packages --bind names, as the lock lists them; a different archive digest fails the step."""
        listed = {item["name"]: item["digest"] for item in T.load(lock)["packages"]}
        found = {name: listed.get(name) for name in self.binds}
        wrong = {name: digest for name, digest in found.items() if digest is not None and digest != self.binds[name]}
        if wrong:
            raise T.Step(f"{lock} binds {wrong}, not {[self.binds[name] for name in wrong]}")
        return {name.rsplit("/", 1)[-1]: digest for name, digest in found.items() if digest}

    def install(self, name, definition, app):
        lock = self.work / f"{name}-lock.json"
        self.clod(["resolve", str(definition), "--catalogue", str(self.store / "catalogue.json"), "--out", str(lock)], f"{name}-resolve")
        bound = self.bound(lock)
        self.clod(["install", str(definition), "--lock", str(lock), "--store", str(self.store), "--policy", str(self.policy), "--target", str(app)], f"{name}-install")
        return {"files": len(T.load(app / ".clod" / "assembly.json")["files"]), **({"bound": bound} if self.binds else {})}

    def content(self, app, answers):
        copied = T.copy_example_content(app)
        images = T.copy_example_images(app)
        T.write_shop_details(app, self.recipe, T.load(answers))
        return {"copied": copied, "images": images}

    def build(self, name, app):
        T.checked(["npm", "ci"], T.log_path(self.work, f"{name}-npm-ci"), "npm ci", cwd=app, env=T.node_env({}), timeout=1800)
        T.checked(["npm", "run", "build"], T.log_path(self.work, f"{name}-build"), "npm run build", cwd=app, env=T.node_env(self.env), timeout=1800)
        return {"buildId": (app / ".next" / "BUILD_ID").read_text().strip()}

    def start(self, name, app):
        if not hasattr(T, "listening_here_only"):
            raise T.Step(f"{T.__file__} has no listener check (listening_here_only): the recipe needs main's localhost commit")
        if not T.port_free(self.port):
            raise T.Step(f"port {self.port} is in use")
        launched = T.Launched(["npm", "start", "--", "--port", self.port], app, T.node_env(self.env), T.log_path(self.work, f"{name}-server"))
        self.running.append(launched)
        self.to_verify.append(app)
        T.wait_for_health(f"http://localhost:{self.port}/api/health", launched)
        return {"url": f"http://localhost:{self.port}", **T.listening_here_only(int(self.port))}

    def stop(self):
        left = [reason for launched in reversed(self.running) if (reason := launched.stop())]
        self.running.clear()
        if left:
            raise T.Step(f"not stopped: {left}")
        pending, self.to_verify = self.to_verify, []
        for app in pending:
            label = f"after-tests-{len(self.steps)}"
            self.step(f"verify after tests: {app.name}", lambda: self.verified(app, label))
        return "stopped"

    def e2e(self, name, app, files, extra=None):
        env = T.node_env({**self.env, "SHOP_URL": f"http://localhost:{self.port}", **(extra or {})})
        results = []
        for file in files:
            log = T.log_path(self.work, f"{name}-e2e-{file}")
            code = T.run(["node", "--test", "--test-reporter=spec", f"tests/{file}.e2e.test.ts"], log, cwd=app, env=env, timeout=900)
            results.append({"file": file, "exit": code, **T.counts(log.read_text(encoding="utf-8", errors="replace")), "log": str(log)})
        failed = [item["file"] for item in results if item["exit"] != 0]
        if failed:
            raise T.Step(f"failed: {', '.join(failed)}", results)
        return results

    def update(self, name, app, definition):
        """propose-update, approve, apply and finish-update with the generated folders in place; propose-update is tried a second
        time when every suite it failed says cleanup-failed (clod's process clean-up, FINDINGS 26), as try_install.py tries clod
        verify. After apply: the transfers apply's journal records, each folder present before checked to be the same
        directory after (by its inode: moved, not copied) and gone from the backup; then finish-update, which keeps the report
        under .<APP>.clod-reports/ and removes the backup."""
        proposal, approval = self.work / f"{name}-proposal.json", self.work / f"{name}-approval.json"
        transaction = app.parent / f".{app.name}.clod-transaction"
        inodes = {path.relative_to(app).as_posix(): path.stat().st_ino for path in folders_below(app)}
        attempts = []
        for attempt in (1, 2):
            try:
                proposed = self.clod(["propose-update", str(app), str(definition), "--store", str(self.store), "--policy", str(self.policy),
                                      "--trusted", "--allow-network", "--out", str(proposal)], f"{name}-propose-update" + ("" if attempt == 1 else "-2"))
                break
            except T.Step as refused:
                failed = staged_failures(app)
                if attempt == 2 or '"code": "report-verdict"' not in str(refused) or not failed or set(failed.values()) != {"cleanup-failed"}:
                    raise
                attempts.append({"refused": "report-verdict", "failed": failed})
        self.clod(["approve", str(proposal), "--key", str(self.key), "--policy", str(self.policy), "--out", str(approval)], f"{name}-approve")
        self.clod(["apply", str(app), str(proposal), "--approval", str(approval), "--policy", str(self.policy)], f"{name}-apply")
        journal = T.load(transaction / "journal.json")
        transfers = journal.get("transfers")
        if journal.get("phase") != "committed" or journal.get("format") != 2 or transfers is None:
            raise T.Step(f"apply's journal is {journal.get('format')}/{journal.get('phase')}, with transfers {transfers}")
        backup = transaction / "backup"
        across, problems = {}, []
        for record in transfers:
            path = record["path"]
            moved = record["present"] and (app / path).is_dir() and (app / path).stat().st_ino == inodes.get(path) and not (backup / path).exists()
            across[path] = "moved" if moved else ("absent" if not record["present"] and not (app / path).exists() else "NOT MOVED")
            if across[path] == "NOT MOVED" or record["present"] != (path in inodes):
                problems.append(path)
        if problems:
            raise T.Step(f"declared folders that did not come across: {problems}", {"transfers": transfers, "cameAcross": across})
        marker = self.clod(["finish-update", str(app), "--policy", str(self.policy)], f"{name}-finish-update")
        retained = Path(marker["report"])
        if not retained.is_file() or not retained.is_relative_to(app.parent / f".{app.name}.clod-reports") or backup.exists():
            raise T.Step(f"finish-update left {marker}, the backup {'kept' if backup.exists() else 'removed'}")
        bound = self.bound(app / ".clod" / "lock.json")
        return {"changes": [item["path"] for item in proposed["changes"]], **({"attempts": [*attempts, "passed"]} if attempts else {}),
                "proposalFormat": T.load(proposal)["format"], "transfers": transfers, "cameAcross": across,
                "finished": {"report": str(retained), "reportDigest": marker["reportDigest"], "backupRemoved": True},
                **({"bound": bound} if self.binds else {})}

    def kept(self, app):
        """Before an update: the shop stopped with its generated folders in place and every link inside them, as an owner leaves
        it (try_install.kept_folders)."""
        if not hasattr(T, "kept_folders"):
            raise T.Step(f"{T.__file__} has no kept_folders: the recipe needs main's declared-folders commit")
        return T.kept_folders(app)

    def verified(self, app, name):
        """clod verify --trusted, without --allow-network: required-local must pass; tried a second time when every suite that
        failed says cleanup-failed."""
        declared = T.load(app / ".clod" / "assembly.json")["mutableDirectories"]
        kept = {item["path"]: (app / item["path"]).stat().st_ino for item in declared if (app / item["path"]).is_dir()}
        attempts = []
        for attempt in (1, 2):
            report = self.clod(["verify", str(app), "--policy", str(self.policy), "--trusted"], name + ("" if attempt == 1 else "-2"))
            failed = {suite["id"]: suite["reason"] for suite in report["suites"] if suite["scope"] == "required-local" and suite["status"] != "passed"}
            if any(not (app / path).is_dir() or (app / path).stat().st_ino != inode for path, inode in kept.items()):
                raise T.Step("verification changed or removed a retained declared folder")
            if report["summary"]["required-local"] == "passed":
                return {**report["summary"], "suites": len(report["suites"]), **({"attempts": [*attempts, "passed"]} if attempts else {})}
            attempts.append({"failed": failed})
            if set(failed.values()) != {"cleanup-failed"}:
                break
        raise T.Step(f"clod verify: required-local {report['summary']['required-local']}", {"attempts": attempts})

    def compare(self, before, after, slot):
        changed = changes(before, after)
        beyond = outside(changed, slot)
        if beyond:
            raise T.Step(f"changed outside components/{slot}/ and .clod/: {beyond}")
        return {"changed": len(changed), "inSlot": [path for path in changed if path.startswith(f"components/{slot}/")],
                "clodRecords": len([path for path in changed if path.startswith(".clod/")])}


def icons(proof):
    app = proof.work / "icons-app"
    answers = proof.answers("icons", {})
    definition, chosen = proof.step("design (lucide-icons)", lambda: proof.design("icons-lucide", answers))
    proof.steps[-1]["result"] = {"slots": chosen}
    proof.step("install", lambda: proof.install("icons-lucide", definition, app))
    proof.env = T.shop_environment(T.load(definition))
    proof.step("content", lambda: proof.content(app, answers))
    proof.step("build", lambda: proof.build("icons-lucide", app))
    proof.step("start", lambda: proof.start("icons-lucide", app))
    proof.step("e2e with lucide-icons", lambda: proof.e2e("icons-lucide", app, ["icons", "site"]))
    proof.step("stop", proof.stop)
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(app))
    before = tree(app)
    substituted, chosen = proof.step("design --substitute icons=tabler-icons@0.1.0", lambda: proof.design("icons-tabler", answers, "icons=tabler-icons@0.1.0"))
    proof.steps[-1]["result"] = {"slots": chosen}
    proof.step("update in place", lambda: proof.update("icons-tabler", app, substituted))
    proof.step("only the slot's folder and clod's records changed", lambda: proof.compare(before, tree(app), "icons"))
    proof.step("build", lambda: proof.build("icons-tabler", app))
    proof.step("start", lambda: proof.start("icons-tabler", app))
    proof.step("e2e with tabler-icons", lambda: proof.e2e("icons-tabler", app, ["icons", "site"]))
    proof.step("stop", proof.stop)


LOOPBACK_S3 = Path(__file__).resolve().parent / "loopback-s3.mjs"
S3_PORT = 39151


def loopback_s3(proof):
    """A loopback S3-compatible service (loopback-s3.mjs) for the shop with s3-objects: on the owner's machine a store is not
    simulated, so s3-objects sends its requests, signed with made-up keys, to this one."""
    if not T.port_free(S3_PORT):
        raise T.Step(f"port {S3_PORT} is in use")
    launched = T.Launched(["node", str(LOOPBACK_S3), str(S3_PORT), "proof", str(proof.work / "loopback-s3.log")], proof.work, T.node_env({}),
                          T.log_path(proof.work, "loopback-s3"))
    proof.running.insert(0, launched)
    for _ in range(50):
        if not T.port_free(S3_PORT):
            return {"endpoint": f"http://127.0.0.1:{S3_PORT}", "bucket": "proof", "requests": str(proof.work / "loopback-s3.log")}
        time.sleep(0.1)
    raise T.Step("the loopback S3 service did not start")


S3_ENVIRONMENT = {"S3_BUCKET": "proof", "S3_ENDPOINT": f"http://127.0.0.1:{S3_PORT}", "S3_REGION": "us-east-1",
                  "S3_ACCESS_KEY_ID": "loopback", "S3_SECRET_ACCESS_KEY": "loopback-secret"}


def files(proof):
    first, second = proof.work / "files-app", proof.work / "files-s3-app"
    answers = proof.answers("files", {"files": True})
    exported, again = proof.work / "files-1.ndjson", proof.work / "files-2.ndjson"
    definition, chosen = proof.step("design (filesystem-objects)", lambda: proof.design("files-filesystem", answers))
    proof.steps[-1]["result"] = {"slots": chosen}
    proof.step("install", lambda: proof.install("files-filesystem", definition, first))
    installed = tree(first)
    proof.env = T.shop_environment(T.load(definition))
    proof.step("content", lambda: proof.content(first, answers))
    proof.step("build", lambda: proof.build("files-filesystem", first))
    proof.step("start", lambda: proof.start("files-filesystem", first))
    proof.step("upload and export (files e2e, first half)", lambda: proof.e2e("files-filesystem", first, ["files"], {"FILES_EXPORT": str(exported)}))
    proof.steps[-1]["result"] = {"records": sum(1 for line in exported.read_text().splitlines() if line), "export": str(exported)}
    proof.step("stop", proof.stop)
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(first))
    substituted, chosen = proof.step("design --substitute files=s3-objects@0.1.0", lambda: proof.design("files-s3", answers, "files=s3-objects@0.1.0"))
    proof.steps[-1]["result"] = {"slots": chosen}
    # clod refuses an update that removes a declared runtime folder (filesystem-objects' components/files/data).
    started = time.monotonic()
    try:
        proof.update("files-s3-in-place", first, substituted)
        proof.steps.append({"step": "update in place to s3-objects", "ok": True, "seconds": round(time.monotonic() - started, 1)})
    except T.Step as refused:
        expected = '"code": "storage-migration-required", "path": "mutableDirectories"' in str(refused)
        proof.steps.append({"step": "update in place to s3-objects", "ok": None if expected else False, "seconds": round(time.monotonic() - started, 1),
                            "result": f"refused{' as expected' if expected else ''}: {refused}"})
        if not expected:
            raise T.Step(f"clod refused the update in place to s3-objects for another reason than storage-migration-required: {refused}")
    proof.step("install the substituted design as clod does", lambda: proof.install("files-s3", substituted, second))
    proof.step("against the first install, only the slot's folder and clod's records differ", lambda: proof.compare(installed, tree(second), "files"))
    proof.step("content", lambda: proof.content(second, answers))
    proof.step("the loopback S3 service", lambda: loopback_s3(proof))
    proof.env = {**proof.env, **S3_ENVIRONMENT}
    proof.step("build", lambda: proof.build("files-s3", second))
    proof.step("start", lambda: proof.start("files-s3", second))
    proof.step("import into s3-objects, through the loopback service (files e2e, second half)", lambda: proof.e2e("files-s3", second, ["files"], {"FILES_EXPORT": str(exported)}))
    proof.step("the whole files and icons e2e on s3-objects", lambda: proof.e2e("files-s3-all", second, ["files", "icons", "access"]))
    proof.step("upload and export again (files e2e, first half)", lambda: proof.e2e("files-s3-out", second, ["files"], {"FILES_EXPORT": str(again)}))
    proof.steps[-1]["result"] = {"records": sum(1 for line in again.read_text().splitlines() if line), "export": str(again)}
    proof.step("stop", proof.stop)
    proof.env = {name: value for name, value in proof.env.items() if name not in S3_ENVIRONMENT}
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(second))
    before = tree(second)
    proof.step("update in place back to filesystem-objects", lambda: proof.update("files-filesystem-in-place", second, definition))
    proof.step("only the slot's folder and clod's records changed", lambda: proof.compare(before, tree(second), "files"))
    proof.step("build", lambda: proof.build("files-back", second))
    proof.step("start", lambda: proof.start("files-back", second))
    proof.step("import into filesystem-objects (files e2e, second half)", lambda: proof.e2e("files-back", second, ["files"], {"FILES_EXPORT": str(again)}))
    proof.step("stop", proof.stop)
    def stored():
        found = {folder: sum(1 for path in (second / folder).rglob("*.json") if path.is_file()) for folder in ("components/files/data", "data/files") if (second / folder).is_dir()}
        records = sum(1 for line in again.read_text().splitlines() if line)
        if found.get("data/files", 0) < records:
            raise T.Step(f"data/files/ holds {found} files, the export {records}")
        return {**found, "exported": records}
    proof.step("the files imported are in data/files/", stored)


def kept(proof, app, answers, exported):
    """An update in place of the files proof's first shop (filesystem-objects, its files in data/files/), substituting its icon set
    only: every file the first half uploaded and exported is served afterwards with the same bytes, with no import."""
    proof.env = T.shop_environment(T.load(app.parent / "files-filesystem-definition.json"))
    substituted, chosen = proof.step("design --substitute icons=tabler-icons@0.1.0, files still filesystem-objects",
                                     lambda: proof.design("kept-tabler", answers, "icons=tabler-icons@0.1.0"))
    proof.steps[-1]["result"] = {"slots": chosen}
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(app))
    before = tree(app)
    stored = {path: (app / path).read_bytes() for path in before if path.startswith("data/files/")}
    proof.step("update in place", lambda: proof.update("kept-tabler", app, substituted))

    def unchanged():
        compared = proof.compare(before, tree(app), "icons")
        now = {path.relative_to(app).as_posix(): path.read_bytes() for path in sorted((app / "data" / "files").rglob("*")) if path.is_file()}
        if now != stored:
            raise T.Step(f"data/files/ is not byte for byte what it was: {sorted(path for path in now.keys() | stored.keys() if now.get(path) != stored.get(path))}")
        return {**compared, "dataFiles": len(stored), "dataFilesComparedByteForByte": True}
    proof.step("only the icons folder and clod's records changed; data/files/ (each file's bytes and metadata) is byte for byte the same", unchanged)
    proof.step("build", lambda: proof.build("kept-tabler", app))
    proof.step("start", lambda: proof.start("kept-tabler", app))

    def served():
        import urllib.request
        import base64
        records = [json.loads(line) for line in exported.read_text().splitlines() if line]
        for record in records:
            name = record["key"].removeprefix("files/")
            with urllib.request.urlopen(f"http://localhost:{proof.port}/files/{name}", timeout=30) as response:
                body = response.read()
                if body != base64.b64decode(record["body"], validate=True) or response.headers["content-type"] != record["contentType"]:
                    raise T.Step(f"{name} is not what was exported")
        return {"served": len(records), "comparedByteForByte": True}
    proof.step("every exported file is served with the exported bytes, byte for byte, and its type", served)
    proof.step("stop", proof.stop)


def forms(proof):
    """radix-forms to base-forms in place, with the forms tests (in Chrome) before and after; the default answers with member
    prices, simulated, so the PIN, the desk and the sign-up are each tested with both providers."""
    app = proof.work / "forms-app"
    answers = proof.answers("forms", {"memberPricing": True})
    definition, chosen = proof.step("design (radix-forms)", lambda: proof.design("forms-radix", answers))
    proof.steps[-1]["result"] = {"slots": chosen, "live": T.load(answers)["live"], "memberPricing": T.load(answers)["memberPricing"]}
    proof.step("install", lambda: proof.install("forms-radix", definition, app))
    proof.env = T.shop_environment(T.load(definition))
    proof.steps.append({"step": "environment", "ok": True, "seconds": 0, "result": sorted(proof.env)})
    proof.step("content", lambda: proof.content(app, answers))
    proof.step("build", lambda: proof.build("forms-radix", app))
    proof.step("start", lambda: proof.start("forms-radix", app))
    proof.step("the forms tests and those beside them, with radix-forms", lambda: proof.e2e("forms-radix", app, FORMS_FILES))
    proof.step("stop", proof.stop)
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(app))
    before = tree(app)
    substituted, chosen = proof.step("design --substitute forms=base-forms@0.1.0", lambda: proof.design("forms-base", answers, "forms=base-forms@0.1.0"))
    proof.steps[-1]["result"] = {"slots": chosen}
    proof.step("update in place", lambda: proof.update("forms-base", app, substituted))
    proof.step("only the slot's folder and clod's records changed", lambda: proof.compare(before, tree(app), "forms"))
    proof.step("build", lambda: proof.build("forms-base", app))
    proof.step("start", lambda: proof.start("forms-base", app))
    proof.step("the same tests with base-forms", lambda: proof.e2e("forms-base", app, FORMS_FILES))
    proof.step("stop", proof.stop)


# The forms tests, and the tests of the pages the forms are on.
FORMS_FILES = ["forms", "access", "gift-cards", "member-pricing", "site"]
EGRESS = Path(__file__).resolve().parent / "no-egress.mjs"
# Every installed e2e file that reads the outbox (member-pricing is not installed under the default answers), and the site's.
OUTBOX_FILES = ["access", "api", "booking", "gift-cards", "promotions", "site"]


def reuse_package(proof, name):
    entries = T.load(proof.store / "catalogue.json")["entries"]
    reference = next(item for item in entries if item["name"].endswith("/" + name))
    expected = proof.binds[reference["name"]]
    archive = proof.store / "objects" / (expected + ".tar")
    if reference["digest"] != expected or hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
        raise T.Step(f"existing package does not match {name}={expected}")
    return {"reused": reference, "packed": False, "reviewed": False}


def add_package(proof, identities, source):
    """A component the recipe does not name, into the store as try_install.prepare_store puts each: packed, its release signed,
    reviewed (its required-local and class suites) and its guardian statement signed, and trusted by the policy."""
    from clod.trust import publish_release, publish_review
    reference = proof.clod(["pack", str(source), "--store", str(proof.store)], f"pack-{source.name}")
    policy = T.load(proof.policy)
    policy["trustedExecution"] = sorted(set(policy["trustedExecution"]) | {reference["digest"]})
    T.write(proof.policy, policy)
    publish_release(proof.store, reference, identities / "release.pem")
    attempts = []
    for attempt in (1, 2):
        report = proof.clod(["review", reference["digest"], "--store", str(proof.store), "--policy", str(proof.policy), "--trusted"],
                            f"review-{source.name}" + ("" if attempt == 1 else "-2"))
        if report["summary"]["required-local"] == "passed":
            break
        failed = {suite["id"]: suite["reason"] for suite in report["suites"] if suite["scope"] == "required-local" and suite["status"] != "passed"}
        attempts.append({"failed": failed})
        if attempt == 2 or set(failed.values()) != {"cleanup-failed"}:
            raise T.Step(f"review of {source.name}: {report['summary']}", {"attempts": attempts})
    publish_review(proof.store, reference, report, identities / "guardian.pem", policy=proof.policy)
    return {**reference, "suites": {suite["id"]: suite["status"] for suite in report["suites"]}, **({"attempts": [*attempts, "passed"]} if attempts else {})}


def outbox(proof):
    """The simulated outbox as the admin reads it (GET /api/admin/outbox), newest first."""
    import urllib.request
    base = f"http://localhost:{proof.port}"
    signed = urllib.request.Request(f"{base}/api/v1/staff/sessions", data=json.dumps({"role": "admin", "pin": proof.env["ADMIN_PIN"]}).encode(),
                                    headers={"content-type": "application/json"}, method="POST")
    with urllib.request.urlopen(signed, timeout=30) as response:
        token = json.loads(response.read())["token"]
    with urllib.request.urlopen(urllib.request.Request(f"{base}/api/admin/outbox", headers={"authorization": f"Bearer {token}"}), timeout=30) as response:
        return json.loads(response.read())["messages"]


# What differs by design between two runs of the same tests, each with the kind its placeholder keeps. The same value takes the
# same placeholder within a run, numbered by first appearance: messages in order, then their fields in FIELDS' order.
WEEKDAYS = "Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|lunes|martes|miércoles|jueves|viernes|sábado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag"
MONTHS_EN = "January|February|March|April|May|June|July|August|September|October|November|December"
MONTHS_ES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre"
MONTHS_FR = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre"
MONTHS_DE = "Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember"
RULES = [
    ("token", r"(?<=token=)[A-Za-z0-9_.~-]{16,}", "a cancellation link's token, a random UUID made for each booking"),
    ("card-code", r"\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b", "a gift card, pack or member code: voucher-codes' three groups of four from its alphabet, drawn for each card"),
    ("verification-code", r"(?<!#)\b[A-HJ-NP-Z2-9]{6}\b", "an email confirmation code: six characters of voucher-codes' alphabet, drawn for each request"),
    ("run", None, "a test run's own token in the addresses and names its tests make up (Date.now() in base 36, and more), read from the recipients"),
    ("date", rf"\b(?:(?:{WEEKDAYS}),? )?(?:(?:{MONTHS_EN}) \d{{1,2}}, \d{{4}}|\d{{1,2}} de (?:{MONTHS_ES}) de \d{{4}}|\d{{1,2}} (?:{MONTHS_FR}) \d{{4}}|\d{{1,2}}\. (?:{MONTHS_DE}) \d{{4}}|\d{{4}}-\d{{2}}-\d{{2}}(?:T[\d:.]+Z?)?)", "a date, with its weekday when written: a booking's day, the last day to cancel it free, and a card's last day, each counted from the day the tests run"),
    ("time", r"\b\d{1,2}:\d{2}(?:\s?[AP]M)?\b", "a time of day: a booking's, the first free time on the day its test chose"),
    ("id", r"\b(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24})\b", "a record's id"),
]
QR_RULE = ("an attachment named qrcode.png, the QR code of a card's desk address, which holds the card's code, once the QR check has found it to be "
           "the image the shop's own deskQr makes for the card code in its message: its size and SHA-256 become one placeholder, the same for the same bytes")
QR_CHECK = Path(__file__).resolve().parent / "qr-check.mjs"
CARD_CODE = r"\b[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}\b"
FIELDS = ("to", "replyTo", "subject", "text", "html")


def normalised(messages, verified):
    """The messages with the RULES applied, and the placeholders each value took. A qrcode.png attachment becomes a placeholder
    only when the QR check verified it, (message index, SHA-256) in `verified`; any other attachment keeps its size and SHA-256."""
    import re
    unverified = [(index, file["sha256"]) for index, message in enumerate(messages) for file in message["attachments"]
                  if file["filename"] == "qrcode.png" and (index, file["sha256"]) not in verified]
    if unverified:
        raise T.Step(f"QR code attachments the QR check did not verify: {unverified[:5]}")
    seen = {}
    def placeholder(kind, value):
        table = seen.setdefault(kind, {})
        if value not in table:
            table[value] = f"<{kind}-{len(table) + 1}>"
        return table[value]
    runs = []
    for message in messages:
        for address in message["to"] + ([message["replyTo"]] if message["replyTo"] else []):
            found = re.match(r"^[a-z0-9.-]+?[.-]((?=[0-9a-z]*\d)[0-9a-z]{8,})@example\.com$", address)
            if found and found[1] not in runs:
                runs.append(found[1])
    def apply(text):
        if text is None:
            return None
        for kind, pattern, _ in RULES:
            if kind == "run":
                for token in runs:
                    text = text.replace(token, placeholder("run", token))
            else:
                text = re.sub(pattern, lambda match: placeholder(kind, match[0]), text)
        return text
    out = []
    for message in messages:
        item = {field: ([apply(value) for value in message[field]] if field == "to" else apply(message[field])) for field in FIELDS}
        item["attachments"] = [
            {"filename": apply(file["filename"]), "contentType": file["contentType"], "contentId": file["contentId"],
             **({"bytes": placeholder("qr", file["sha256"])} if file["filename"] == "qrcode.png" else {"size": file["size"], "sha256": file["sha256"]})}
            for file in message["attachments"]]
        out.append(item)
    return out, seen


def card_code(message):
    """The one card code a message with a QR code shows, or None when it shows none or several."""
    import re
    found = sorted(set(re.findall(CARD_CODE, message["html"] or "")))
    return found[0] if len(found) == 1 else None


def qr_failures(messages, made):
    """Each QR code attachment of the messages against the image the shop makes for the card code in its message (`made`, from
    qr-check.mjs): name, type, content id, size and SHA-256 must be the same. The failures, and the verified (index, SHA-256)."""
    failures, verified = [], set()
    for index, message in enumerate(messages):
        for file in message["attachments"]:
            if file["filename"] != "qrcode.png":
                failures.append({"message": index, "attachment": file["filename"], "why": "no check for this attachment kind"})
                continue
            code = card_code(message)
            expected = made.get(code)
            if expected is None:
                failures.append({"message": index, "why": f"no single card code in the message to check its QR code against ({code})"})
                continue
            fields = ("filename", "contentType", "contentId", "size", "sha256")
            wrong = [field for field in fields if file.get(field) != expected[field]]
            if wrong:
                failures.append({"message": index, "code": code, "why": f"not the shop's image of the card code: {', '.join(wrong)} differ",
                                 "attachment": {field: file.get(field) for field in fields}, "expected": {field: expected[field] for field in fields}})
            else:
                verified.add((index, file["sha256"]))
    return failures, verified


def qr_checked(proof, app, site, first, second):
    """The QR check: every QR code attachment of both runs is the image the installed shop's own deskQr makes for the card code
    in its message (qr-check.mjs), and four mutations of the first run's outbox are each refused. Returns the verified sets."""
    import copy
    import hashlib
    import shutil
    import subprocess
    folder = proof.work / "qr"
    folder.mkdir()
    shutil.copyfile(QR_CHECK, folder / "qr-check.mjs")
    kinds = {}
    for message in first + second:
        for file in message["attachments"]:
            kinds[file["filename"]] = kinds.get(file["filename"], 0) + 1
    codes = sorted({card_code(message) for message in first + second if message["attachments"]} - {None})
    T.write(folder / "codes.json", codes)
    run = subprocess.run(["node", "--disable-warning=ExperimentalWarning", str(folder / "qr-check.mjs"), str(app), site, str(folder / "codes.json"),
                          str(folder / "made.json")], cwd=folder, capture_output=True, text=True, timeout=300, env=T.node_env({}))
    if run.returncode != 0:
        raise T.Step(f"qr-check.mjs failed: {run.stderr[-1000:]}")
    made = json.loads((folder / "made.json").read_text())["attachments"]
    if not all(item["sameBytesTwice"] for item in made.values()):
        raise T.Step("the shop's QR function gave other bytes when called again: its images cannot be made again to compare")
    results = {}
    verified = []
    for name, messages in (("resend-mail", first), ("postmark-mail", second)):
        failures, checked = qr_failures(messages, made)
        results[name] = {"checked": len(checked), "failures": failures}
        verified.append(checked)
    T.write(folder / "qr-checks.json", results)
    failed = {name: result["failures"] for name, result in results.items() if result["failures"]}
    if failed:
        raise T.Step(f"QR code attachments that are not the shop's image of their card code: {json.dumps(failed)[:1500]}", results)

    with_qr = [index for index, message in enumerate(first) if any(file["filename"] == "qrcode.png" for file in message["attachments"])]
    one = with_qr[0]
    other = next(index for index in with_qr if card_code(first[index]) != card_code(first[one]))
    another_code = next(code for code in codes if code not in (card_code(first[one]),))

    def mutated(change):
        messages = copy.deepcopy(first)
        change(messages)
        return messages
    def unrelated(messages):
        messages[one]["attachments"][0]["sha256"] = hashlib.sha256(b"unrelated image bytes").hexdigest()
    def resized(messages):
        messages[one]["attachments"][0]["size"] += 17
    def swapped(messages):
        messages[one]["attachments"], messages[other]["attachments"] = messages[other]["attachments"], messages[one]["attachments"]
    def another(messages):
        messages[one]["attachments"][0].update(size=made[another_code]["size"], sha256=made[another_code]["sha256"])
    mutations = {}
    for name, change, touched in (("unrelated image bytes", unrelated, {one}), ("a changed size", resized, {one}),
                                  ("two messages' QR codes swapped", swapped, {one, other}),
                                  ("a QR code encoding another card's code", another, {one})):
        failures, _ = qr_failures(mutated(change), made)
        mutations[name] = {"messages": sorted(touched), "refused": {failure["message"] for failure in failures} == touched, "failures": failures}
    T.write(folder / "mutations.json", mutations)
    accepted = [name for name, result in mutations.items() if not result["refused"]]
    if accepted:
        raise T.Step(f"mutations the QR check did not refuse: {accepted}", mutations)
    return {"checked": {name: result["checked"] for name, result in results.items()}, "attachmentKinds": kinds,
            "otherAttachmentKinds": sorted(set(kinds) - {"qrcode.png"}), "sameBytesTwice": True, "siteAddress": site,
            "comparedFields": "file name, content type, content id, size and SHA-256 of the bytes (the outbox gives a digest, not the bytes)",
            "mutationsRefused": {name: result["refused"] for name, result in mutations.items()}, "folder": str(folder)}, verified


def compared(first, second):
    """The two runs' normalised messages compared whole, in order: every difference, by message and field."""
    differences = []
    for index in range(max(len(first), len(second))):
        a = first[index] if index < len(first) else None
        b = second[index] if index < len(second) else None
        if a == b:
            continue
        if a is None or b is None:
            differences.append({"message": index, "only": "postmark-mail" if a is None else "resend-mail"})
            continue
        for field in (*FIELDS, "attachments"):
            if a[field] != b[field]:
                differences.append({"message": index, "field": field, "resend-mail": str(a[field])[:400], "postmark-mail": str(b[field])[:400]})
    return differences


def mail(proof, identities):
    app = proof.work / "mail-app"
    egress = proof.work / "egress.log"
    egress.write_text("")
    loaded = Path(f"{egress}.loaded")
    loaded.write_text("")
    guard = proof.work / "guard"
    guard.mkdir()

    def guard_test():
        import shutil
        import subprocess
        for name in ("no-egress.mjs", "guard-spy.mjs", "guard-test.mjs"):
            shutil.copyfile(EGRESS.parent / name, guard / name)
        (guard / "refused.log").write_text("")
        (guard / "beneath.log").write_text("")
        run = subprocess.run(["node", str(guard / "guard-test.mjs"), str(guard / "result.json")], cwd=guard, capture_output=True, text=True, timeout=300,
                             env={**T.node_env({}), "NODE_OPTIONS": f"--import={guard / 'guard-spy.mjs'} --import={guard / 'no-egress.mjs'}",
                                  "EGRESS_LOG": str(guard / "refused.log"), "SPY_LOG": str(guard / "beneath.log")})
        (guard / "output.txt").write_text(run.stdout + run.stderr)
        if run.returncode != 0:
            raise T.Step(f"the guard's test failed: {run.stdout[-500:]} {run.stderr[-500:]}")
        result = json.loads((guard / "result.json").read_text())
        return {"refusedBeforeConnectingOrLookingUp": {host: sorted(paths) for host, paths in result["outside"].items()},
                "customLookupRefusedBeforeConnecting": {case: sorted(paths) for case, paths in result["customLookup"].items()},
                "refusedAtTheNativeConnection": {**{f"{host} (passes the socket check)": sorted(paths) for host, paths in result["beneathTheSocketCheck"].items()},
                                                 **{case: "refused" for case in result["native"]}},
                "workerThreadsRefused": sorted(result["workerThreads"]),
                "outsideReachedBeneathTheGuard": result["outsideReachedBeneathTheGuard"], "refusalsLogged": result["refusalsLogged"],
                "reachedHere": sorted(result["here"]), "notIntercepted": result["notIntercepted"], "result": str(guard / "result.json")}
    proof.step("the guard's own test: outside targets refused on every path it intercepts, custom lookups, named imports, worker "
               "threads and the native connection included, this machine reached", guard_test)
    proof.step("reuse the signed and reviewed postmark-mail archive", lambda: reuse_package(proof, "postmark-mail"))
    answers = proof.answers("mail", {})
    definition, chosen = proof.step("design (resend-mail, simulated)", lambda: proof.design("mail-resend", answers))
    proof.steps[-1]["result"] = {"slots": chosen, "mail": next(item for item in T.load(definition)["components"] if item["id"] == "mail")["name"]}
    proof.step("install", lambda: proof.install("mail-resend", definition, app))
    proof.env = {**T.shop_environment(T.load(definition)), "NODE_OPTIONS": f"--import={EGRESS}", "EGRESS_LOG": str(egress)}
    proof.step("content", lambda: proof.content(app, answers))
    proof.step("build", lambda: proof.build("mail-resend", app))
    proof.step("start", lambda: proof.start("mail-resend", app))
    proof.step("the e2e files that read the outbox, and the site's, with resend-mail", lambda: proof.e2e("mail-resend", app, OUTBOX_FILES))
    first = proof.step("the outbox, saved", lambda: outbox(proof))
    T.write(proof.work / "outbox-resend-mail.json", first)
    proof.steps[-1]["result"] = {"messages": len(first), "file": str(proof.work / "outbox-resend-mail.json")}
    proof.step("stop", proof.stop)
    proof.step("the folders kept: nothing removed before the update", lambda: proof.kept(app))
    before = tree(app)
    records = {path.relative_to(app).as_posix(): path.read_bytes() for path in sorted((app / "data").rglob("*")) if path.is_file()} if (app / "data").is_dir() else {}
    substituted, chosen = proof.step("design --substitute mail=postmark-mail@0.1.0", lambda: proof.design("mail-postmark", answers, "mail=postmark-mail@0.1.0"))
    proof.steps[-1]["result"] = {"slots": chosen, "mail": next(item for item in T.load(substituted)["components"] if item["id"] == "mail")["name"]}
    proof.step("update in place", lambda: proof.update("mail-postmark", app, substituted))

    def unchanged():
        compared = proof.compare(before, tree(app), "mail")
        now = {path.relative_to(app).as_posix(): path.read_bytes() for path in sorted((app / "data").rglob("*")) if path.is_file()} if (app / "data").is_dir() else {}
        if not records:
            raise T.Step("the first run left no records in data/")
        if now != records:
            raise T.Step(f"data/ is not byte for byte what it was: {sorted(path for path in now.keys() | records.keys() if now.get(path) != records.get(path))}")
        return {**compared, "data": {path: len(value) for path, value in records.items()}, "dataComparedByteForByte": True}
    proof.step("only the mail slot's folder and clod's records changed; data/, the shop's records from the first run, is byte for byte the same", unchanged)

    def forget():
        removed = sorted(records)
        shutil.rmtree(app / "data")
        return {"removed": removed, "why": "the second run starts from the same empty records as the first; with the first run's bookings kept, "
                                          "its bookings find those times taken and take later ones"}
    proof.step("data/ cleared after the check above and before the second run, so both runs start from the same empty records", forget)
    proof.step("build", lambda: proof.build("mail-postmark", app))
    proof.step("start", lambda: proof.start("mail-postmark", app))
    proof.step("the same e2e files with postmark-mail", lambda: proof.e2e("mail-postmark", app, OUTBOX_FILES))
    second = proof.step("the outbox, saved", lambda: outbox(proof))
    T.write(proof.work / "outbox-postmark-mail.json", second)
    proof.steps[-1]["result"] = {"messages": len(second), "file": str(proof.work / "outbox-postmark-mail.json")}
    proof.step("stop", proof.stop)

    def guarded():
        refused = egress.read_text().splitlines()
        if refused:
            raise T.Step(f"outgoing connections refused by the guard: {refused}")
        from collections import Counter
        processes = Counter(json.loads(line)["argv"].replace(str(app), "<app>")[:160] for line in loaded.read_text().splitlines() if line)
        if not any("next" in argv and " start" in argv for argv in processes) or not any("e2e.test.ts" in argv for argv in processes):
            raise T.Step(f"the guard was not loaded in the server and the tests: {dict(processes)}")
        return {"evidence": "outgoing connections refused in the shop's node processes by a loaded guard; not a machine-wide guarantee",
                "refused": 0, "guardedProcesses": sum(processes.values()), "byCommand": dict(processes)}
    proof.step("outgoing connections refused in the shop's node processes by a loaded guard: none attempted", guarded)

    site = T.load(substituted)["configuration"]["siteAddress"]
    checks = {}

    def qr():
        result, checks["verified"] = qr_checked(proof, app, site, first, second)
        return result
    proof.step("every QR code attachment, in both runs, is the image the shop's own deskQr makes for the card code in its message; "
               "four mutations are refused", qr)

    def same():
        a, placed_a = normalised(first, checks["verified"][0])
        b, placed_b = normalised(second, checks["verified"][1])
        T.write(proof.work / "outbox-resend-mail.normalised.json", a)
        T.write(proof.work / "outbox-postmark-mail.normalised.json", b)
        T.write(proof.work / "normalisation-resend-mail.json", placed_a)
        T.write(proof.work / "normalisation-postmark-mail.json", placed_b)
        placed_a = {kind: len(table) for kind, table in placed_a.items()}
        placed_b = {kind: len(table) for kind, table in placed_b.items()}
        differences = compared(a, b)
        T.write(proof.work / "outbox-differences.json", differences)
        report = {"compared": "every message of the outbox, in order, whole: its recipients, reply-to address, subject, text, HTML, and its "
                              "attachments' names, types, content ids, sizes and SHA-256, after the normalisation rules",
                  "rules": [{"kind": kind, "pattern": pattern, "what": what} for kind, pattern, what in RULES] + [{"kind": "qr", "what": QR_RULE}],
                  "messages": [len(a), len(b)], "placeholders": {"resend-mail": placed_a, "postmark-mail": placed_b},
                  "differences": len(differences)}
        if differences:
            raise T.Step(f"the normalised outboxes differ in {len(differences)} places: {differences[:5]}", report)
        return report
    proof.step("the two outboxes compared whole, in order, after the normalisation rules", same)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, allow_abbrev=False)
    parser.add_argument("proof", choices=("icons", "files", "kept", "mail", "forms"))
    parser.add_argument("--identities", type=Path, help="mail: the store's keys (release.pem, guardian.pem)")
    parser.add_argument("--app", type=Path, help="kept: the files proof's first shop")
    parser.add_argument("--answers", type=Path, help="kept: its answers")
    parser.add_argument("--exported", type=Path, help="kept: the first half's export")
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--store", type=Path, required=True)
    parser.add_argument("--policy", type=Path, required=True)
    parser.add_argument("--owner-key", type=Path, required=True)
    parser.add_argument("--port", type=int, default=3151)
    parser.add_argument("--workspace", type=Path, help=f"the workspace root: its clod/ and components/ (default {DEFAULT_WORKSPACE})")
    parser.add_argument("--recipe", type=Path, help="the recipe folder: its recipe.json and authoring/ (default WORKSPACE/recipes/webshop)")
    parser.add_argument("--bind", action="append", default=[], metavar="NAME=DIGEST",
                        help="every lock the proof makes must list NAME with this archive digest when it lists NAME; repeat")
    options = parser.parse_args()
    for name, path in (("clod", T.CLOD), ("recipe.json", RECIPE / "recipe.json"), ("components", COMPONENTS)):
        if not path.exists():
            parser.error(f"{name}: {path} does not exist")
    if not Path(T.__file__).resolve().is_relative_to(RECIPE):
        parser.error(f"try_install.py comes from {T.__file__}, not {RECIPE}")
    options.work.mkdir(parents=True, exist_ok=False)
    proof = Proof(options)
    ok = True
    try:
        if options.proof == "kept":
            kept(proof, options.app, options.answers, options.exported)
        elif options.proof == "mail":
            mail(proof, options.identities)
        elif options.proof == "forms":
            forms(proof)
        else:
            (icons if options.proof == "icons" else files)(proof)
    except Exception as error:  # noqa: BLE001  the summary says where
        ok = False
        print(f"stopped: {T.describe(error)}", flush=True)
    finally:
        try:
            proof.stop()
        except T.Step as left:
            ok = False
            print(left, flush=True)
    summary = {"proof": options.proof, "ok": ok,
               "paths": {**PATHS, "work": str(options.work.resolve()), "store": str(options.store.resolve()), "policy": str(options.policy.resolve()),
                         "recipeArchive": proof.archive()},
               "binds": {name.rsplit("/", 1)[-1]: digest for name, digest in proof.binds.items()},
               "steps": proof.steps}
    T.write(options.work / "report.json", summary)
    print(json.dumps(summary, indent=1, ensure_ascii=False))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
