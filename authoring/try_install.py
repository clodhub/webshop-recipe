#!/usr/bin/env python3.12
"""Install the web shop with clod from packed, signed and reviewed packages, then build it, start it and run its end-to-end tests.

Usage: python3.12 -B recipes/webshop/authoring/try_install.py [ANSWERS ...] [--build-check] [--recipe DIR] [--components DIR]
                                                             [--work DIR] [--port 3110] [--env NAME=VALUE ...] [--mongod PATH]
                                                             [--pack NAME ...] [--keep] [--no-verify] [--mongod-port N]

ANSWERS is an answer-set id of recipe.json `tests.answerSets` (`default` for `tests.defaultAnswers`) or the path of an answers
JSON file; without ANSWERS: shop-on-own-machine, or every answer set with --build-check. It uses only the workspace's clod
checkout (CLOD_CHECKOUT), as an agent would:

  store       each component library.json lists (from --components, default the workspace's components/) and the recipe
              package (--recipe, default recipes/webshop; its recipe.json gives the answer sets) packed into WORK/store; each
              other component recipe.json names fetched from clodhub.com (`clod fetch NAME@VERSION --store STORE --from
              https://clodhub.com`) with Level N's release and guardian attestations; disposable release, guardian and owner
              keys (clod.test_identities) and a policy that trusts them and Level N's release and guardian keys
              (tools/standards/levelnpolicy.json), with every package in its trustedExecution; each packed release signed
              (clod.trust.publish_release); each packed package reviewed (`clod review --trusted --allow-network`: its
              required-local suites and its class suites, tried a second time when it fails) and its guardian statement
              signed (clod.trust.publish_review) when they passed; a fetched package is checked against the policy as clod
              install checks it, not reviewed, and listed under `fetched` in the report. --pack NAME packs a component
              recipe.json names that clodhub.com has not published yet from --components like ours, at the version recipe.json
              names, instead of fetching it; the report lists it under `packedUnpublished`
  per answer set, in WORK/designs/NAME:
  questions   `clod questions` with the answers: the questions still to ask and the follow-ups. A shop on its own hardware is
              served at its site address, so the siteAddress answer becomes http://localhost:PORT first (not with
              --build-check); the summary records the address answered and the address used
  design      `clod design`, then the selections checked: memory-records for own hardware with the memory database,
              mongodb-records otherwise; records-calendar for the calendar answer shop, google-calendar for google, and no
              calendar without booking; the icon set the icons answer names; filesystem-objects on own hardware and
              s3-objects on Netlify or Vercel when the files answer is yes, and no file store when it is no; the form
              controls the forms answer names
  install     `clod resolve`, then `clod install` into WORK/designs/NAME/app
  stand-ins   from what clod recorded: the slots left out, the stand-ins installed for them, the end-to-end tests installed
  declared    .clod/assembly.json is format 3 and records the folders the recipe declares, with filesystem-objects' own
              (components/files/data) when it fills the files slot, and no other
  environment the server's environment for a trial, as the recipe's instructions list it: ADMIN_PIN and STAFF_PIN (random),
              the shop's signing secret (random, as `openssl rand -base64 32` makes one) under STAFF_SESSION_SECRET and, when
              the design confirms email addresses, EMAIL_TOKEN_SECRET, EMAIL_FROM and EMAIL_BUSINESS (the invented shop's
              addresses) when the design sends email, CALENDAR_FEED_TOKEN (random) when it keeps its own calendar, each under
              the name the design's component is configured with; --env values win. The build, the server and the end-to-end
              tests get it
  verify      `clod verify --trusted --allow-network`, as the recipe's instructions do after installing (--no-verify skips it)
  npm-ci      `npm ci` in the application (from the recipe's package-lock.json)
  content     the example content made to fit the design, as the installing agent writes the shop's content:
              examples/content/ (the recipe's) copied into content/ (the shop's own), and examples/public/images/ into
              public/images/; when the design's currency is not
              the example's (EUR), every price in content/catalogue's tables gets the same number in that currency;
              content/shop.json's name, legalName, email, phone, address, geo and time zones from the answers, each
              replacing the example's value; for a live answer set, the example's placeholder markers removed from every
              content file and image, as the agent does once it has written the shop's own (the summary counts them); then
              `npm run content`, which refuses a price that is not in the shop's currency, a shop that offers home visits
              without its map position, and a live shop that still shows a placeholder
  database    for a design that keeps its records in MongoDB: MONGODB_URI from --env, or a mongod of its own (--mongod PATH),
              on 127.0.0.1 at --mongod-port, checked free first, or at a free port
  build       `npm run build`, with the server's environment, as a host builds
  start       `npm start -- --port PORT` (the shop's `next start --hostname localhost`) with that environment, until
              /api/health answers at http://localhost:PORT
  listener    every socket listening on PORT (`lsof -nP -iTCP:PORT -sTCP:LISTEN`, the server's processes among them) is on a
              loopback address, 127.0.0.0/8 or ::1, or the run fails; the summary lists the addresses and processes
  e2e         every installed tests/*.e2e.test.ts, one at a time (`node --test`), with the server's environment, SHOP_URL and
              SHOP_LOG (the server's log). A live answer set (real payments and email, which need accounts) stops at the
              health answer: its e2e step reads `not run: live answer set`
  stop        the server, and the mongod when one was started
  folders     node_modules, .next and src/generated are in place (data/ is recorded), and no symbolic link is outside a
              declared folder: what clod checks and an owner approves leaves them out, so nothing is removed
  reverify    `clod verify` again (not with --no-verify), with node_modules, .next, src/generated, data/, the copied
              content and what the build and the tests wrote in place

--build-check runs questions, design, selections, install, stand-ins, environment, npm-ci, content, database, `npm run typecheck`
and build, and nothing else, for each answer set: how the shops that leave features out (their stand-ins) are checked. A MongoDB
design is built with its database when --mongod or MONGODB_URI is given, and without one otherwise (its database step reads
`not run`).

Every command runs in a session of its own and what it leaves running is stopped. Each command's output is kept in
WORK/logs. A design that passes has its application removed at once; when every design passes, the store and the keys are
removed too. Whatever a failure leaves is kept and its paths are listed (--keep keeps everything). One JSON summary per answer
set is printed at the end (steps with seconds and results; a step not run has `ok` null); WORK/report.json holds them, every
packed package's review and the fetched packages. Exit status 0 when every step passed.
"""
import argparse
import base64
import contextlib
import hashlib
import json
import os
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent
WORKSPACE = RECIPE.parent.parent.resolve()
CLOD = Path(os.environ.get("CLOD_CHECKOUT") or WORKSPACE / "clod").resolve()
TEMP = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode")
DEFAULT_ANSWERS = ["shop-on-own-machine"]
CATALOGUE = "https://clodhub.com"
LEVEL_N_POLICY = WORKSPACE / "tools" / "standards" / "levelnpolicy.json"
PORT = 3110
GIB = 1024 ** 3
# One design: node_modules (385 MB on 2026-11-26), the npm cache it may add (clod's NPM_INSTALL allows 1 GiB
# for both) and the Next.js build. An estimate, not measured on a full install.
DESIGN_BYTES = 2 * GIB
COUNT = {"tests": re.compile(r"(?:ℹ|#)\s+tests\s+(\d+)"), "passed": re.compile(r"(?:ℹ|#)\s+pass\s+(\d+)"),
         "failed": re.compile(r"(?:ℹ|#)\s+fail\s+(\d+)"), "skipped": re.compile(r"(?:ℹ|#)\s+skipped\s+(\d+)")}

sys.path.insert(0, str(CLOD))
import clod as _clod  # noqa: E402

if not Path(_clod.__file__).resolve().is_relative_to(CLOD):
    raise SystemExit(f"clod comes from {_clod.__file__}, not the checkout in {CLOD}; clear PYTHONPATH")
from clod import ledger, space  # noqa: E402
from clod.io import load, write  # noqa: E402
from clod.model import DEFAULT_NAMESPACE, PACKAGE_PREFIX, ClodError, short_name  # noqa: E402
from clod.recipe import World  # noqa: E402
from clod.state import process_start  # noqa: E402
from clod.trust import publish_release, publish_review, verify_package  # noqa: E402

PREFIX = PACKAGE_PREFIX + DEFAULT_NAMESPACE


class Step(Exception):
    """A step failed; the message says why and where its output is, and `result` holds what it found before failing."""

    def __init__(self, message, result=None):
        super().__init__(message)
        self.result = result


def describe(error):
    if isinstance(error, ClodError):
        return json.dumps(error.document(), ensure_ascii=False)
    return str(error) if isinstance(error, Step) else f"{type(error).__name__}: {error}"


def say(text):
    print(text, file=sys.stderr, flush=True)


def no_links(path):
    """Refuse a path any existing part of which is a symbolic link (clod refuses to pack into or install through one)."""
    path = Path(path).absolute()
    for part in [path, *path.parents]:
        if part.is_symlink():
            raise Step(f"{path} passes through the symbolic link {part}")
    return path


def new_work(path):
    """The work folder: a new folder under TEMP by default, or the one given, which must be new or empty."""
    if path is None:
        if not TEMP.is_dir():
            raise Step(f"{TEMP} does not exist; give --work")
        return no_links(Path(tempfile.mkdtemp(prefix="webshop-install-", dir=TEMP)))
    path = no_links(path)
    if path.exists() and (not path.is_dir() or any(path.iterdir())):
        raise Step(f"{path} is not a new or empty folder")
    path.mkdir(parents=True, exist_ok=True)
    return path


def recipe_document(root=None):
    """recipe.json of the recipe package; it and the package's component.json must exist."""
    root = Path(root or RECIPE)
    missing = [name for name in ("recipe.json", "component.json") if not (root / name).is_file()]
    if missing:
        raise Step(f"{', '.join(missing)} not written yet in {root} (authoring/make_recipe.py, scripts/make_component.py)")
    return load(root / "recipe.json")


def answer_sets(recipe):
    tests = recipe.get("tests", {})
    return {"default": tests.get("defaultAnswers", {}), **{item["id"]: item["answers"] for item in tests.get("answerSets", [])}}


def answers_for(recipe, item):
    """(name, answers) for an answer-set id or an answers file; the name names the design's folder."""
    sets = answer_sets(recipe)
    if item in sets:
        return item, sets[item]
    path = Path(item)
    if not path.suffix == ".json" or not path.is_file():
        raise Step(f"{item}: neither an answer set of recipe.json ({', '.join(sorted(sets))}) nor an answers file")
    if not re.fullmatch(r"[A-Za-z0-9._-]+", path.stem):
        raise Step(f"{item}: an answers file name may hold only letters, digits, '.', '_' and '-'")
    answers = load(path)
    if type(answers) is not dict:
        raise Step(f"{item}: an answers file holds one object from question id to answer")
    return path.stem, answers


def listed_components(recipe_root=None):
    """Our components: the names the recipe's library.json lists."""
    listing = Path(recipe_root or RECIPE) / "library.json"
    if not listing.is_file():
        raise Step(f"{listing} does not exist")
    return load(listing)["components"]


def package_sources(components, recipe_root=None, unpublished=()):
    """The folder of each component library.json lists and each unpublished one (--pack), then the recipe package; no other
    folder of components is packed, and a folder without component.json is refused."""
    components, recipe_root = Path(components), Path(recipe_root or RECIPE)
    folders = [components / name for name in sorted(set(listed_components(recipe_root)) | set(unpublished))]
    missing = [p.name for p in folders if not (p / "component.json").is_file()]
    if missing:
        raise Step(f"not packed, no component.json yet: {', '.join(missing)} (in {components})")
    return folders + [recipe_root]


def published_components(recipe, recipe_root=None, unpublished=()):
    """(name, version) of each component recipe.json names (its slots' preferred components and its job candidates, as
    `clod fetch --with-dependencies` reads them) that library.json does not list and --pack does not name: what the store
    fetches."""
    recipe_root = Path(recipe_root or RECIPE)
    listed = {f"{PREFIX}/{name}" for name in set(listed_components(recipe_root)) | set(unpublished)}
    wanted = World(recipe, load(recipe_root / "component.json"), {}).wanted()
    return sorted({(name, version) for name, version in wanted if version is not None and name not in listed})


def unpublished_versions(recipe, recipe_root, components, names):
    """Each --pack NAME as name@version, refused unless recipe.json names the component and its folder in COMPONENTS holds
    the version recipe.json names."""
    named = dict(published_components(recipe, recipe_root))
    out = []
    for name in names:
        full = f"{PREFIX}/{name}"
        if full not in named:
            raise Step(f"--pack {name}: recipe.json names no component {full} that library.json leaves out")
        manifest = Path(components) / name / "component.json"
        if not manifest.is_file():
            raise Step(f"--pack {name}: no component.json in {manifest.parent}")
        version = load(manifest)["identity"]["version"]
        if version != named[full]:
            raise Step(f"--pack {name}: {manifest.parent} is {version}, recipe.json names {named[full]}")
        out.append(f"{full}@{version}")
    return out


def packaged_bytes(sources):
    total = 0
    for source in sources:
        manifest = load(Path(source) / "component.json")
        total += sum((Path(source) / item["path"]).stat().st_size for item in manifest["files"])
    return total


def default_of(recipe, question):
    return next((q.get("default") for q in recipe["questions"] if q["id"] == question), None)


# ---- commands and processes ----

def log_path(work, name):
    path = Path(work) / "logs" / (re.sub(r"[^A-Za-z0-9._-]+", "-", name) + ".log")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def tail(path, lines=30):
    text = Path(path).read_text(encoding="utf-8", errors="replace") if Path(path).is_file() else ""
    return "\n".join(text.splitlines()[-lines:])


def group_members(pgid):
    """Pids of the processes in group pgid that have not exited."""
    listed = subprocess.run(["ps", "-A", "-o", "pid=,pgid=,stat="], capture_output=True, text=True, timeout=30)
    if listed.returncode != 0:
        raise Step(f"ps exited {listed.returncode}")
    return [int(fields[0]) for fields in (line.split() for line in listed.stdout.splitlines())
            if len(fields) >= 3 and fields[1] == str(pgid) and not fields[2].startswith("Z")]


class Launched:
    """A process this run started in a session of its own, so its group and session are the run's."""

    def __init__(self, argv, cwd, env, log):
        self.log = Path(log)
        self.handle = open(self.log, "a", encoding="utf-8")
        self.handle.write(f"$ {' '.join(map(str, argv))}\n(cwd {cwd})\n\n")
        self.handle.flush()
        self.process = subprocess.Popen([str(item) for item in argv], cwd=cwd, env=env, stdout=self.handle, stderr=subprocess.STDOUT,
                                        start_new_session=True)
        self.pid = self.process.pid
        self.start = process_start(self.pid)

    def ours(self, members):
        """Every member is in the session the launch made, and a leader still running is the one launched (not a reused pid)."""
        for pid in members:
            try:
                if os.getsid(pid) != self.pid:
                    return f"process {pid} in group {self.pid} belongs to another session"
            except ProcessLookupError:
                continue
        if self.pid in members and process_start(self.pid) not in (None, self.start):
            return f"pid {self.pid} was reused"
        return None

    def gone(self):
        """No member of the group runs; the leader is then collected, so it leaves no exited process behind."""
        self.process.poll()
        if group_members(self.pid):
            return False
        with contextlib.suppress(subprocess.TimeoutExpired):
            self.process.wait(timeout=5)
        return True

    def stop(self, seconds=10):
        """TERM, then KILL, the whole group (an exited leader can leave children). None when it is gone, else why it was left."""
        try:
            for number in (signal.SIGTERM, signal.SIGKILL):
                if self.gone():
                    return None
                refused = self.ours(group_members(self.pid))
                if refused:
                    return f"not stopped: {refused}"
                try:
                    os.killpg(self.pid, number)
                except ProcessLookupError:
                    return None
                except PermissionError:
                    return None if self.gone() else "not stopped: signalling the group was not permitted"
                deadline = time.monotonic() + seconds
                while time.monotonic() < deadline:
                    if self.gone():
                        return None
                    time.sleep(0.2)
            return "still running after KILL"
        finally:
            self.handle.close()


LEFT = []  # process groups the run could not stop: while any is listed, nothing is removed


def run(argv, log, *, cwd=None, env=None, timeout=900):
    """Run a command with its output in log and stop whatever it leaves running in its session. Returns the exit code."""
    launched = Launched(argv, cwd or os.getcwd(), env, log)
    try:
        code = launched.process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        left = launched.stop()
        if left:
            LEFT.append({"pgid": launched.pid, "command": " ".join(map(str, argv))[:200], "reason": left})
        raise Step(f"{' '.join(map(str, argv))[:200]} timed out after {timeout} s; see {log}") from None
    except BaseException:
        left = launched.stop()
        if left:
            LEFT.append({"pgid": launched.pid, "command": " ".join(map(str, argv))[:200], "reason": left})
        raise
    left = launched.stop()
    if left:
        LEFT.append({"pgid": launched.pid, "command": " ".join(map(str, argv))[:200], "reason": left})
    return code


def checked(argv, log, what, **options):
    code = run(argv, log, **options)
    if code != 0:
        raise Step(f"{what} exited {code}; see {log}\n{tail(log)}")


def python_env():
    return {**os.environ, "PYTHONPATH": str(CLOD), "PYTHONDONTWRITEBYTECODE": "1"}


def clod(args, work, name, timeout=1800):
    """One clod command; its JSON result ({ok, result} or {ok: false, error | errors}), kept in logs/NAME.log."""
    log = log_path(work, name)
    run([sys.executable, "-B", "-m", "clod", *args], log, env=python_env(), timeout=timeout)
    lines = [line for line in log.read_text(encoding="utf-8", errors="replace").splitlines() if line.startswith("{")]
    if not lines:
        return {"ok": False, "error": {"code": "no-result", "path": str(log), "output": tail(log, 10)}}
    return json.loads(lines[-1])


def refusal(result):
    return json.dumps(result.get("errors") or result.get("error"), ensure_ascii=False)


def port_free(port):
    """Nothing answers on the port at 127.0.0.1 or ::1, and it can be bound on every IPv4 interface (Node sets SO_REUSEADDR,
    so the closed connections of an earlier server on the port do not count)."""
    if answers_here(port):
        return False
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind(("0.0.0.0", port))
        except OSError:
            return False
    return True


def free_port():
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def wait_for_health(url, launched, seconds=180):
    """The JSON /api/health answers with, once it answers 200; a server that exits first, or never answers, fails the step."""
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if launched.process.poll() is not None:
            raise Step(f"the server exited {launched.process.returncode} before {url} answered; see {launched.log}\n{tail(launched.log)}")
        try:
            with urllib.request.urlopen(url, timeout=5) as response:
                if response.status == 200:
                    return json.loads(response.read() or b"null")
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError, ValueError):
            pass
        time.sleep(0.5)
    raise Step(f"no answer from {url} within {seconds} s; see {launched.log}\n{tail(launched.log)}")


def answers_here(port):
    """Something accepts connections on the port at 127.0.0.1 or ::1 (a server bound to localhost may listen on either alone)."""
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        try:
            with socket.socket(family) as probe:
                probe.settimeout(1)
                if probe.connect_ex((host, port)) == 0:
                    return True
        except OSError:
            continue
    return False


def wait_for_port(port, launched, seconds=60):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if launched.process.poll() is not None:
            raise Step(f"exited {launched.process.returncode} before it listened on {port}; see {launched.log}\n{tail(launched.log)}")
        if answers_here(port):
            return
        time.sleep(0.3)
    raise Step(f"nothing listened on {port} within {seconds} s; see {launched.log}")


def loopback(address):
    """An address lsof prints for a listening socket (127.0.0.1, [::1], [::ffff:127.0.0.1], * for every interface) is a loopback one."""
    import ipaddress
    try:
        found = ipaddress.ip_address(address.removeprefix("[").removesuffix("]"))
    except ValueError:
        return False
    return found.is_loopback or bool(getattr(found, "ipv4_mapped", None) and found.ipv4_mapped.is_loopback)


def listeners(port):
    """Every socket listening on the port, as `lsof -nP -iTCP:PORT -sTCP:LISTEN` lists them: [{pid, command, address}]."""
    listed = subprocess.run(["lsof", "-nP", f"-iTCP:{port}", "-sTCP:LISTEN", "-F", "pcn"], capture_output=True, text=True, timeout=60)
    if listed.returncode not in (0, 1) or listed.stderr.strip():
        raise Step(f"lsof exited {listed.returncode}: {listed.stderr.strip()[:500]}")
    found, pid, command = [], None, None
    for line in listed.stdout.splitlines():
        kind, value = line[:1], line[1:]
        if kind == "p":
            pid, command = int(value), None
        elif kind == "c":
            command = value
        elif kind == "n":
            found.append({"pid": pid, "command": command, "address": value.rsplit(":", 1)[0]})
    return found


def listening_here_only(port):
    """The listener step: the port has listening sockets, each on a loopback address; else Step, with what lsof listed."""
    found = listeners(port)
    if not found:
        raise Step(f"lsof lists no socket listening on port {port}")
    outside = [item for item in found if not loopback(item["address"])]
    if outside:
        raise Step(f"the shop listens beyond this machine on port {port}: "
                   + ", ".join(f"{item['address']} ({item['command']} {item['pid']})" for item in outside), {"listeners": found})
    return {"addresses": sorted({item["address"] for item in found}), "listeners": found}


def counts(output):
    found = {key: pattern.search(output) for key, pattern in COUNT.items()}
    return {key: int(match.group(1)) for key, match in found.items() if match}


# ---- the store ----

def suite_name(suite, classes):
    """`web`, or `class <name> shared` for a class suite (its id is class:<class digest>:<suite id>)."""
    if suite["id"].startswith("class:"):
        _, reference, identifier = suite["id"].split(":", 2)
        return f"class {classes.get(reference, reference[:12])} {identifier}"
    return suite["id"]


def fetch_published(work, store, wanted):
    """`clod fetch NAME@VERSION ... --store STORE --from https://clodhub.com`; each package must come with its release and
    guardian attestations. Returns their references."""
    if not wanted:
        return []
    say("fetch " + ", ".join(f"{short_name(name)}@{version}" for name, version in wanted))
    result = clod(["fetch", *[f"{short_name(name)}@{version}" for name, version in wanted], "--store", str(store), "--from", CATALOGUE],
                  work, "fetch")
    if not result.get("ok"):
        raise Step(f"clod fetch refused: {refusal(result)}")
    unattested = [f"{item['name']}@{item['version']}" for item in result["result"] if not {"release", "guardian"} <= set(item["assets"])]
    if unattested:
        raise Step(f"fetched without its release and guardian attestations: {', '.join(unattested)}")
    return [{key: item[key] for key in ("name", "version", "digest")} for item in result["result"]]


def trust(policy, digests):
    """The disposable keys' policy with Level N's release and guardian keys beside them (they sign what clodhub.com
    publishes), trusting the checks of every package."""
    document, level_n = load(policy), load(LEVEL_N_POLICY)
    for role in ("release", "guardian"):
        document["keys"][role] += [key for key in level_n["keys"][role] if key not in document["keys"][role]]
    document["trustedExecution"] = sorted(digests)
    write(policy, document)


def prepare_store(work, sources, wanted=()):
    """Pack every source, fetch the published packages wanted, sign each packed release, review each packed package and
    sign its guardian statement when its required-local suites passed. Returns the store, the policy, the packed and the
    fetched package references and the review of each packed package by name@version."""
    store, identities = work / "store", work / "identities"
    checked([sys.executable, "-B", "-m", "clod.test_identities", str(identities)], log_path(work, "identities"), "clod.test_identities",
            env=python_env())
    policy = identities / "policy.json"
    refs, classes = [], {}
    for source in sources:
        say(f"pack {source.name}")
        result = clod(["pack", str(source), "--store", str(store)], work, f"pack-{source.name}")
        if not result.get("ok"):
            raise Step(f"clod pack {source} refused: {refusal(result)}")
        refs.append(result["result"])
        for item in load(source / "component.json")["classes"]:
            classes[item["reference"]["digest"]] = item["reference"]["name"]
    fetched = fetch_published(work, store, wanted)
    trust(policy, [ref["digest"] for ref in refs + fetched])
    for ref in fetched:
        verify_package(ref, store, policy)
    reviews = {}
    for ref in refs:
        key = f"{ref['name']}@{ref['version']}"
        publish_release(store, ref, identities / "release.pem")
        attempts, report = [], None
        for attempt in (1, 2):
            say(f"review {key}" + ("" if attempt == 1 else " (second try)"))
            result = clod(["review", ref["digest"], "--store", str(store), "--policy", str(policy), "--trusted", "--allow-network"], work,
                          f"review-{short_name(ref['name'])}" + ("" if attempt == 1 else "-2"))
            report = result["result"] if result.get("ok") else None
            attempts.append(report["summary"]["required-local"] if report else {"refused": result.get("error") or result.get("errors")})
            if report and report["summary"]["required-local"] == "passed":
                break
        entry = {"attempts": attempts}
        if report:
            entry["suites"] = {suite_name(suite, classes): suite["status"] for suite in report["suites"]}
            entry["requiredLocal"] = report["summary"]["required-local"]
        if report and report["summary"]["required-local"] == "passed":
            publish_review(store, ref, report, identities / "guardian.pem", policy=policy)
            entry["guardian"] = "signed"
        else:
            entry["guardian"] = "not signed"
            entry["logs"] = str(store / "logs")
        reviews[key] = entry
    return store, policy, refs, fetched, reviews


# ---- one design ----

def answer(recipe, answers, question):
    """The answer, or the question's default when the answer set leaves it out."""
    return answers[question] if question in answers else default_of(recipe, question)


def served_answers(recipe, answers, port, served=True):
    """The answers the design is made from, and what was replaced. A shop on its own hardware that is served here is served at
    its site address (payment returns, simulated checkout pages and email links are made from it), so its siteAddress answer
    becomes http://localhost:PORT; any other answer set keeps its answers (a hosted shop's address is its publicAddress)."""
    if not served or answer(recipe, answers, "hosting") != "own-hardware":
        return dict(answers), None
    used = f"http://localhost:{port}"
    return {**answers, "siteAddress": used}, {"answered": answer(recipe, answers, "siteAddress"), "replacedWith": used}


def is_live(recipe, answers):
    """A live shop takes real payments and sends real email, which needs accounts the run does not have."""
    return answer(recipe, answers, "live") is True


def expected_selections(recipe, answers):
    """Slot id -> the component the design must put there: records, the icon set, the calendar when the shop books, the file
    store when staff upload files (filesystem-objects on the owner's machine, s3-objects on Netlify or Vercel), and the form
    controls."""
    value = lambda question: answer(recipe, answers, question)  # noqa: E731
    records = "memory-records" if value("hosting") == "own-hardware" and value("database") == "memory" else "mongodb-records"
    expected = {"records": f"{PREFIX}/{records}", "icons": f"{PREFIX}/{'tabler-icons' if value('icons') == 'tabler' else 'lucide-icons'}",
                "forms": f"{PREFIX}/{'base-forms' if value('forms') == 'base' else 'radix-forms'}"}
    if value("booking"):
        expected["calendar"] = f"{PREFIX}/{'google-calendar' if value('calendar') == 'google' else 'records-calendar'}"
    if value("files"):
        expected["files"] = f"{PREFIX}/{'filesystem-objects' if value('hosting') == 'own-hardware' else 's3-objects'}"
    return expected


def check_selections(design, expected):
    """The design's job selections and slots against expected_selections; returns what was selected."""
    selections = design.get("selections", {})
    slots = {item["id"]: item["name"] for item in design["components"]}
    problems = []
    for slot, wanted in expected.items():
        chosen = selections.get(slot, {}).get("component")
        if chosen != wanted:
            problems.append(f"{slot}: selected {chosen}, expected {wanted}")
        if slots.get(slot) != wanted:
            problems.append(f"slot {slot} holds {slots.get(slot)}, expected {wanted}")
    if "calendar" not in expected and ("calendar" in selections or "calendar" in slots):
        problems.append("calendar: a design without booking has a calendar")
    if "files" not in expected and ("files" in selections or "files" in slots):
        problems.append("files: a design without files has a file store")
    if problems:
        raise Step("; ".join(problems))
    return {job: f"{item['component']} ({item.get('profile', item.get('reason'))})" for job, item in sorted(selections.items())}


# The invented shop's addresses (DESIGN.md, "Source"), for the simulated emails of a trial.
TRIAL_SENDER = "bookings@example.com"
TRIAL_OWNER = "hello@example.com"


def shop_environment(definition):
    """The server's environment for a trial of the design, as the recipe's instructions list it ("Environment variables"): the
    two PINs (16 random characters each), the shop's signing secret (32 random bytes in base64, as `openssl rand -base64 32`
    makes one) for staff-access and, when the design has it, email-verification, the sender and the owner's address for the
    emails when the design sends any, and the shop calendar's feed token when the design keeps its own calendar
    (records-calendar). Each under the name the design's component is configured with, and under the name the end-to-end
    tests read."""
    slots = {item["id"]: item for item in definition["components"]}

    def configured(slot, setting, default):
        return slots.get(slot, {}).get("configuration", {}).get(setting) or default

    admin, staff = secrets.token_hex(8), secrets.token_hex(8)
    signing = base64.b64encode(secrets.token_bytes(32)).decode("ascii")
    env = {"ADMIN_PIN": admin, "STAFF_PIN": staff, configured("staff-access", "adminPinVariable", "ADMIN_PIN"): admin,
           configured("staff-access", "staffPinVariable", "STAFF_PIN"): staff,
           configured("staff-access", "sessionSecretVariable", "STAFF_SESSION_SECRET"): signing}
    if "email-verification" in slots:
        env[configured("email-verification", "tokenSecretVariable", "EMAIL_TOKEN_SECRET")] = signing
    if "mail" in slots:
        env.update({configured("mail", "fromVariable", "EMAIL_FROM"): TRIAL_SENDER, "EMAIL_BUSINESS": TRIAL_OWNER,
                    configured("mail", "businessVariable", "EMAIL_BUSINESS"): TRIAL_OWNER})
    if slots.get("calendar", {}).get("name") == f"{PREFIX}/records-calendar":
        env["CALENDAR_FEED_TOKEN"] = secrets.token_hex(16)
    return env


def copy_example_images(app):
    """The agent's copy of the example images: examples/public/images/, which the recipe owns, copied into public/images/,
    the shop's own, which its content refers to. A public/images/ the install made fails the step. Returns the images
    copied (none when the recipe installs no example images)."""
    source, target = app / "examples" / "public" / "images", app / "public" / "images"
    if target.exists():
        raise Step("public/images/ exists before the agent copies the example images into it")
    if not source.is_dir():
        return 0
    shutil.copytree(source, target)
    return sum(1 for path in target.rglob("*") if path.is_file())


def copy_example_content(app):
    """What the installing agent does first ("Writing the shop's content" in INSTRUCTIONS.md): examples/content/, which the
    recipe owns, copied into content/, the shop's own. A content/ the install made fails the step. Returns the files copied."""
    source, target = app / "examples" / "content", app / "content"
    if not source.is_dir():
        raise Step("the application has no examples/content")
    if target.exists():
        raise Step("content/ exists before the agent copies the example content into it")
    shutil.copytree(source, target)
    return sum(1 for path in target.rglob("*") if path.is_file())


def links(app):
    """What `find APP -type l` prints: every symbolic link in the application."""
    found = subprocess.run(["find", str(app), "-type", "l"], capture_output=True, text=True, timeout=600)
    if found.returncode:
        raise Step(f"find {app} -type l exited {found.returncode}: {found.stderr.strip()[:300]}")
    return found.stdout.splitlines()


def declared_folders(app):
    """The folders .clod/assembly.json records: the recipe's declarations, as its installed package lists them, and
    filesystem-objects' own below components/files/ when it fills the files slot; no other package's. The assembly must be
    format 3. Returns the folders by path with their purpose."""
    clod_folder = app / ".clod"
    assembly, definition = load(clod_folder / "assembly.json"), load(clod_folder / "definition.json")
    if assembly.get("format") != 3:
        raise Step(f".clod/assembly.json is format {assembly.get('format')}, not 3: the recipe declares no folders")
    digests = {item["name"]: item["digest"] for item in assembly["lock"]["packages"]}
    recipe = definition["recipe"]["name"]
    declared = load(clod_folder / "packages" / digests[recipe] / "component.json").get("mutableDirectories") or []
    if not declared:
        raise Step("the installed recipe declares no folders")
    expected = [{"path": item["destination"], "purpose": item["purpose"], "owner": recipe} for item in declared]
    files = next((item for item in definition["components"] if item["id"] == "files"), None)
    store = f"{PREFIX}/filesystem-objects"
    if files and files["name"] == store:
        own = "components/filesystem-objects/"
        for item in load(clod_folder / "packages" / digests[store] / "component.json").get("mutableDirectories") or []:
            expected.append({"path": "components/files/" + item["destination"].removeprefix(own), "purpose": item["purpose"], "owner": store})
    expected.sort(key=lambda item: item["path"])
    if assembly.get("mutableDirectories") != expected:
        raise Step(f".clod/assembly.json records {assembly.get('mutableDirectories')}, not {expected}")
    return {item["path"]: item["purpose"] for item in expected}


def kept_folders(app):
    """The shop stopped after its build and tests, with nothing removed: node_modules, .next and src/generated are in place,
    and every symbolic link is inside a folder the assembly declares (node_modules' .bin links); a link elsewhere is what
    clod refuses. Returns each declared folder's presence and the links found, by folder."""
    paths = [item["path"] for item in load(app / ".clod" / "assembly.json").get("mutableDirectories", [])]
    present = {path: (app / path).is_dir() for path in paths}
    missing = [name for name in ("node_modules", ".next", "src/generated") if not present.get(name)]
    if missing:
        raise Step(f"not in place after the build: {', '.join(missing)}")
    inside, outside = {}, []
    for link in links(app):
        relative = Path(link).relative_to(app).as_posix()
        folder = next((path for path in paths if relative == path or relative.startswith(path + "/")), None)
        if folder is None:
            outside.append(relative)
        else:
            inside[folder] = inside.get(folder, 0) + 1
    if outside:
        raise Step(f"symbolic links outside the declared folders: {', '.join(outside[:5])}")
    return {"present": present, "linksInside": inside, "linksOutside": 0}


# The example content's prices are in euros (implementation/content/catalogue).
EXAMPLE_CURRENCY = "EUR"
EURO = r"(?:€|&euro;|\bEUR\b)"
SIGN_FIRST = re.compile(EURO + r"\s*(\d[\d.,]*)")
SIGN_LAST = re.compile(r"(\d[\d.,]*)\s*" + EURO)


def design_currency(definition):
    """The shop's currency: the money component's setting in the design."""
    money = next((item for item in definition["components"] if item["id"] == "money"), None)
    currency = (money or {}).get("configuration", {}).get("currency")
    if not currency:
        raise Step("the design has no money component with a currency")
    return currency


def write_prices(app, currency):
    """What the installing agent does for a shop whose currency is not the example content's: every price in the example
    catalogue's tables (the rows starting with | in content/catalogue) keeps its number and gets the currency's code in
    place of the euro sign: €75 becomes CHF 75, 75,00 € becomes 75,00 CHF. A euro sign left in a table row fails."""
    files, prices, left = 0, 0, []
    for path in sorted((app / "content" / "catalogue").rglob("*.md")):
        lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
        changed = 0
        for index, line in enumerate(lines):
            if not line.lstrip().startswith("|"):
                continue
            line, first = SIGN_FIRST.subn(rf"{currency} \1", line)
            line, last = SIGN_LAST.subn(rf"\1 {currency}", line)
            if re.search(EURO, line):
                left.append(f"{path.relative_to(app)}: {line.strip()}")
            lines[index], changed = line, changed + first + last
        if changed:
            path.write_text("".join(lines), encoding="utf-8")
            files, prices = files + 1, prices + changed
    if left:
        raise Step(f"a euro sign is left in {len(left)} price table rows: {'; '.join(left[:3])}")
    return {"files": files, "prices": prices}


# The position answer: latitude, then longitude, in decimal degrees ("40.4168, -3.7038").
POSITION = re.compile(r"\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*")


def position_of(text):
    """content/shop.json's geo from the position answer; one that is not a latitude and a longitude fails."""
    match = POSITION.fullmatch(text)
    if not match or abs(float(match[1])) > 90 or abs(float(match[2])) > 180:
        raise Step(f"the position answer {text!r} is not a latitude and a longitude in degrees")
    return {"lat": float(match[1]), "lng": float(match[2])}


def address_of(text):
    """content/shop.json's address from the address answer, as the agent splits "Calle Ejemplo 1, 28001 Madrid": the street
    before the last comma, then the postal code (the first word with a digit) and the city; the region and country, which
    the answer does not give, are left empty."""
    street, _, rest = text.rpartition(",")
    if not street.strip():
        return {"street": text.strip(), "postalCode": "", "city": "", "region": "", "country": ""}
    words = rest.split()
    code = next((word for word in words if any(character.isdigit() for character in word)), "")
    return {"street": street.strip(), "postalCode": code, "city": " ".join(word for word in words if word != code), "region": "", "country": ""}


def write_shop_details(app, recipe, answers):
    """What the installing agent writes into content/shop.json from the answers ("Writing the shop's content" in
    INSTRUCTIONS.md): each replaces the example's value, also when the answer is empty; an empty address or position leaves
    address or geo out. Returns what was written."""
    path = app / "content" / "shop.json"
    shop = load(path)
    text = lambda question: str(answer(recipe, answers, question) or "").strip()  # noqa: E731
    shop["name"] = shop["legalName"] = text("shopName")
    shop["email"], shop["phone"] = text("contactEmail"), text("phone")
    for field, question, read in (("address", "address", address_of), ("geo", "position", position_of)):
        if text(question):
            shop[field] = read(text(question))
        else:
            shop.pop(field, None)
    shop["timeZone"] = shop["hours"]["timeZone"] = text("timeZone")
    path.write_text(json.dumps(shop, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return {field: shop.get(field) for field in ("name", "email", "phone", "address", "geo", "timeZone")}


# The example content's placeholder markers (implementation/scripts/placeholder-rule.ts): a Markdown file's first line, a
# JSON file's `_placeholder` field and a PNG's `placeholder` text chunk.
MARKER_LINE = re.compile(r"\A[ \t]*<!--[ \t]*placeholder\b[^\n]*-->[ \t]*\n")
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def unmarked_png(data):
    """The PNG without its `placeholder` text chunk, or None when it has none."""
    if not data.startswith(PNG_SIGNATURE):
        return None
    parts, at, found = [data[:8]], 8, False
    while at + 8 <= len(data):
        length = int.from_bytes(data[at:at + 4], "big")
        chunk = data[at:at + 12 + length]
        if chunk[4:8] == b"tEXt" and chunk[8:8 + length].split(b"\0", 1)[0] == b"placeholder":
            found = True
        else:
            parts.append(chunk)
        at += 12 + length
    return b"".join(parts) if found else None


def remove_markers(app):
    """What the agent does once the shop's own content and images are in place: every placeholder marker is removed from
    content/ and public/images/. Returns how many files and images carried one."""
    files = images = 0
    for path in sorted((app / "content").rglob("*")) if (app / "content").is_dir() else []:
        if path.suffix == ".md":
            text = path.read_text(encoding="utf-8")
            kept = MARKER_LINE.sub("", text, count=1)
            if kept != text:
                path.write_text(kept, encoding="utf-8")
                files += 1
        elif path.suffix == ".json":
            value = load(path)
            if isinstance(value, dict) and "_placeholder" in value:
                value.pop("_placeholder")
                path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
                files += 1
    for path in sorted((app / "public" / "images").rglob("*.png")) if (app / "public" / "images").is_dir() else []:
        data = unmarked_png(path.read_bytes())
        if data is not None:
            path.write_bytes(data)
            images += 1
    return {"files": files, "images": images}


def slot_list(value):
    return [value] if isinstance(value, str) else list(value)


def stand_ins(app):
    """What the installed application holds of the recipe's own component, read from what clod recorded: the slots the design
    leaves out, each stand-in installed (an artefact with `withoutComponent`) with the empty slots that brought it in, the
    end-to-end tests installed, and how many files of left-out features were not installed. A stand-in installed while all
    its slots are filled, one missing while one is empty, or a file and its stand-in both or neither installed fails the step."""
    clod_folder = app / ".clod"
    assembly, definition = load(clod_folder / "assembly.json"), load(clod_folder / "definition.json")
    name = definition["recipe"]["name"]
    package = next((item for item in assembly["lock"]["packages"] if item["name"] == name), None)
    if package is None:
        raise Step(f"the lock has no {name}")
    manifest = load(clod_folder / "packages" / package["digest"] / "component.json")
    recipe = load(clod_folder / "packages" / package["digest"] / "recipe.json")
    present = {item["id"] for item in definition["components"]}
    installed = {item["source"] for item in assembly["files"] if item["owner"] == name}
    found, problems, left_out, sides = {}, [], [], {}
    for artefact in manifest["artefacts"]:
        source, destination, placed = artefact["source"], artefact["destination"], artefact["source"] in installed
        if "component" in artefact or "withoutComponent" in artefact:
            sides.setdefault(destination, []).append(placed)
        if "withoutComponent" in artefact:
            empty = sorted(slot for slot in slot_list(artefact["withoutComponent"]) if slot not in present)
            if placed:
                found[destination] = empty
            if placed != bool(empty):
                problems.append(f"{source} {'installed though its slots are filled' if placed else 'not installed though ' + ', '.join(empty) + ' are empty'}")
        elif "component" in artefact and not placed:
            left_out.append(destination)
    for destination, placed in sides.items():
        if len(placed) > 1 and placed.count(True) != 1:
            problems.append(f"{destination}: {placed.count(True)} of its {len(placed)} variants installed")
    result = {"slotsLeftOut": [slot["id"] for slot in recipe["components"] if slot["id"] not in present], "standIns": dict(sorted(found.items())),
              "e2eTests": sorted(item["path"] for item in assembly["files"] if item["owner"] == name and item["path"].endswith(".e2e.test.ts")),
              "featureFilesLeftOut": len(left_out)}
    if problems:
        raise Step("; ".join(problems), result)
    return result


class Design:
    """The steps of one answer set after the shared store step, each timed; the first failure ends the design."""

    def __init__(self, name, store_step):
        self.name = name
        self.steps = [store_step]
        self.error = None

    def step(self, name, action):
        if self.error:
            return None
        started = time.monotonic()
        say(f"{self.name}: {name}")
        try:
            result = action()
        except Exception as error:  # noqa: BLE001  a failed step ends the design; the next answer set still runs
            message = describe(error)
            entry = {"step": name, "ok": False, "seconds": round(time.monotonic() - started, 1), "error": message}
            if getattr(error, "result", None) is not None:
                entry["result"] = error.result
            self.steps.append(entry)
            self.error = f"{name}: {message.splitlines()[0]}"
            return None
        self.steps.append({"step": name, "ok": True, "seconds": round(time.monotonic() - started, 1), "result": result})
        return result

    def skip(self, name, reason):
        """A step this answer set does not run, recorded with `ok` null; nothing is recorded after a failure."""
        if not self.error:
            self.steps.append({"step": name, "ok": None, "seconds": 0.0, "result": f"not run: {reason}"})

    @property
    def ok(self):
        return self.error is None and all(step["ok"] is not False for step in self.steps if not step.get("shared"))


def node_env(extra):
    return {**{k: v for k, v in os.environ.items() if k != "PYTHONPATH"}, "NO_COLOR": "1", "NEXT_TELEMETRY_DISABLED": "1",
            "npm_config_audit": "false", "npm_config_fund": "false", "npm_config_update_notifier": "false", **extra}


def run_e2e(app, env, work, name, timeout=900):
    """Each installed tests/*.e2e.test.ts on its own, with its counts; the step fails when any file fails."""
    files = sorted((app / "tests").glob("*.e2e.test.ts")) if (app / "tests").is_dir() else []
    results = []
    for file in files:
        log = log_path(work, f"{name}-e2e-{file.name.removesuffix('.e2e.test.ts')}")
        started = time.monotonic()
        code = run(["node", "--test", "--test-reporter=spec", f"tests/{file.name}"], log, cwd=app, env=env, timeout=timeout)
        results.append({"file": f"tests/{file.name}", "exit": code, **counts(log.read_text(encoding="utf-8", errors="replace")),
                        "seconds": round(time.monotonic() - started, 1), "log": str(log)})
    summary = {"files": len(results), "results": results}
    if not results:
        summary["note"] = "no tests/*.e2e.test.ts installed"
    failed = [item["file"] for item in results if item["exit"] != 0]
    if failed:
        raise Step(f"failed: {', '.join(failed)}", summary)
    return summary


def run_design(work, store, policy, recipe, name, answers, store_step, options):
    """The steps of one answer set in WORK/designs/NAME; returns its summary."""
    design = Design(name, store_step)
    folder = work / "designs" / name
    folder.mkdir(parents=True)
    answers_path, definition, lock, app = folder / "answers.json", folder / "definition.json", folder / "lock.json", folder / "app"
    used, replaced = served_answers(recipe, answers, options.port, served=not options.build_check)
    write(answers_path, used)
    live = is_live(recipe, used)
    reference = f"{short_name(recipe['name'])}@{recipe['version']}"
    extra = dict(options.env)
    server_log = log_path(work, f"{name}-server")
    started = []

    def questions():
        result = clod(["questions", reference, "--store", str(store), "--answers", str(answers_path)], work, f"{name}-questions")
        if not result.get("ok"):
            raise Step(f"clod questions refused: {refusal(result)}")
        value = result["result"]
        return {"questions": len(value["questions"]), "toAsk": value["toAsk"], "followUps": [item["id"] for item in value["followUps"]]}

    def evaluate():
        result = clod(["design", reference, "--store", str(store), "--answers", str(answers_path), "--out", str(definition)], work, f"{name}-design")
        if not result.get("ok"):
            raise Step(f"clod design refused: {refusal(result)}")
        return {"components": result["result"]["components"], "digest": result["result"]["digest"], "definition": str(definition)}

    def install():
        result = clod(["resolve", str(definition), "--catalogue", str(store / "catalogue.json"), "--out", str(lock)], work, f"{name}-resolve")
        if not result.get("ok"):
            raise Step(f"clod resolve refused: {refusal(result)}")
        result = clod(["install", str(definition), "--lock", str(lock), "--store", str(store), "--policy", str(policy), "--target", str(app)],
                      work, f"{name}-install")
        if not result.get("ok"):
            raise Step(f"clod install refused: {refusal(result)}")
        slots = sorted(p.name for p in (app / "components").iterdir()) if (app / "components").is_dir() else []
        return {"packages": len(load(lock)["packages"]), "files": len(load(app / ".clod" / "assembly.json")["files"]), "slots": slots}

    def verify(label="verify"):
        """`clod verify --trusted --allow-network`, as the recipe's instructions do after installing: every package's
        signatures and required-local and class suites in the installed application, tried a second time when a suite fails."""
        attempts = []
        for attempt in (1, 2):
            result = clod(["verify", str(app), "--policy", str(policy), "--trusted", "--allow-network"], work,
                          f"{name}-{label}" + ("" if attempt == 1 else "-2"))
            if not result.get("ok"):
                raise Step(f"clod verify refused: {refusal(result)}")
            report = result["result"]
            failed = sorted({suite["id"] for suite in report["suites"] if suite["scope"] == "required-local" and suite["status"] != "passed"})
            attempts.append(report["summary"]["required-local"] if not failed else {"failed": failed})
            if report["summary"]["required-local"] == "passed":
                return {"suites": len(report["suites"]), "summary": report["summary"], "attempts": attempts}
        raise Step(f"clod verify: required-local {report['summary']['required-local']}", {"attempts": attempts})

    def npm_ci():
        if not (app / "package-lock.json").is_file():
            raise Step("the application has no package-lock.json")
        checked(["npm", "ci"], log_path(work, f"{name}-npm-ci"), "npm ci", cwd=app, env=node_env({}), timeout=1800)
        return {"packageLock": hashlib.sha256((app / "package-lock.json").read_bytes()).hexdigest()}

    def content():
        """The agent's copy of the example content and images (copy_example_content, copy_example_images) in the design's
        currency (write_prices), with the shop's details from the answers (write_shop_details), checked by the shop's own
        content step."""
        copied = copy_example_content(app)
        images = copy_example_images(app)
        currency = design_currency(load(definition))
        rewritten = write_prices(app, currency) if currency != EXAMPLE_CURRENCY else None
        details = write_shop_details(app, recipe, used)
        markers = remove_markers(app) if live else None
        log = log_path(work, f"{name}-content")
        checked(["npm", "run", "content"], log, "npm run content", cwd=app, env=node_env(extra), timeout=600)
        output = log.read_text(encoding="utf-8", errors="replace").splitlines() if log.is_file() else []
        built = [line for line in output if line.startswith("content: ")]
        return {"copied": copied, "imagesCopied": images, "currency": currency, "pricesRewritten": rewritten, "shop": details,
                "markersRemoved": markers, "built": built[-1] if built else None}

    def reverify():
        """clod verify of the stopped shop with everything its build and tests wrote in place: node_modules, .next,
        src/generated and data/ (clod leaves the declared folders out of what it checks), content/ and public/images/."""
        files = sum(1 for path in (app / "content").rglob("*") if path.is_file()) if (app / "content").is_dir() else 0
        if not files:
            raise Step("content/ is not in place")
        kept = {name: (app / name).is_dir() for name in ("node_modules", ".next", "src/generated", "data")}
        return {**verify("reverify"), "contentFiles": files, "kept": kept}

    def stop():
        """Stop every process the design started, the last first, and record it as the stop step."""
        begun, stopped = time.monotonic(), {}
        while started:
            launched = started.pop()
            reason = launched.stop()
            stopped[" ".join(launched.process.args[:4])] = reason or "stopped"
            if reason:
                LEFT.append({"pgid": launched.pid, "command": " ".join(launched.process.args)[:200], "reason": reason})
        left = {command: reason for command, reason in stopped.items() if reason != "stopped"}
        design.steps.append({"step": "stop", "ok": not left, "seconds": round(time.monotonic() - begun, 1), "result": stopped})
        if left and not design.error:
            design.error = f"stop: {json.dumps(left)}"

    def typecheck():
        log = log_path(work, f"{name}-typecheck")
        checked(["npm", "run", "typecheck"], log, "npm run typecheck", cwd=app, env=node_env(extra), timeout=1800)
        return {"log": str(log)}

    def build():
        # with the server's environment, as a host builds: pages pre-rendered at build time may read the records store
        checked(["npm", "run", "build"], log_path(work, f"{name}-build"), "npm run build", cwd=app, env=node_env(extra), timeout=1800)
        return {"buildId": (app / ".next" / "BUILD_ID").read_text().strip()}

    def environment():
        """The trial's environment from the design (shop_environment); what --env gives wins. Names only in the summary."""
        extra.update({**shop_environment(load(definition)), **options.env})
        return {"set": sorted(set(extra) - set(options.env)), "given": sorted(options.env)}

    def records():
        """The records slot of the design, and the variable its MongoDB address is read from (None for another store)."""
        slot = next((item for item in load(definition)["components"] if item["id"] == "records"), None)
        if slot is None or slot["name"] != f"{PREFIX}/mongodb-records":
            return slot, None
        return slot, slot["configuration"].get("uriVariable", "MONGODB_URI")

    def database():
        slot, variable = records()
        if variable is None:
            return {"records": slot["name"] if slot else None}
        if extra.get(variable) or os.environ.get(variable):
            return {"records": slot["name"], variable: "given"}
        if not options.mongod:
            raise Step(f"the design keeps its records in MongoDB: set {variable} with --env, or give --mongod PATH")
        port = getattr(options, "mongod_port", None) or free_port()
        if not port_free(port):
            raise Step(f"port {port} is in use")
        (folder / "mongodb").mkdir()
        launched = Launched([options.mongod, "--dbpath", folder / "mongodb", "--port", port, "--bind_ip", "127.0.0.1", "--quiet"], folder,
                            node_env({}), log_path(work, f"{name}-mongod"))
        started.append(launched)
        wait_for_port(port, launched)
        extra[variable] = f"mongodb://127.0.0.1:{port}"
        return {"records": slot["name"], variable: extra[variable]}

    def start():
        if not port_free(options.port):
            raise Step(f"port {options.port} is in use")
        begun = time.monotonic()
        launched = Launched(["npm", "start", "--", "--port", options.port], app, node_env(extra), server_log)
        started.append(launched)
        url = f"http://localhost:{options.port}"
        health = wait_for_health(url + "/api/health", launched)
        return {"url": url, "health": health, "secondsToHealth": round(time.monotonic() - begun, 1), "log": str(server_log)}

    with contextlib.ExitStack() as held:
        try:
            design.step("admission", lambda: held.enter_context(space.reserve(work, DESIGN_BYTES, purpose=f"webshop try_install {name}")))
            design.step("questions", questions)
            design.step("design", evaluate)
            design.step("selections", lambda: check_selections(load(definition), expected_selections(recipe, used)))
            design.step("install", install)
            design.step("stand-ins", lambda: stand_ins(app))
            design.step("declared", lambda: declared_folders(app))
            design.step("environment", environment)
            if options.build_check:
                design.step("npm-ci", npm_ci)
                design.step("content", content)
                if not design.error and records()[1] and not (options.mongod or extra.get(records()[1]) or os.environ.get(records()[1])):
                    design.skip("database", f"no {records()[1]} or --mongod: the build runs without a database")
                else:
                    design.step("database", database)
                design.step("typecheck", typecheck)
                design.step("build", build)
            else:
                if options.verify:
                    design.step("verify", verify)
                design.step("npm-ci", npm_ci)
                design.step("content", content)
                design.step("database", database)
                design.step("build", build)
                served = design.step("start", start)
                if served:
                    design.step("listener", lambda: listening_here_only(int(options.port)))
                if live:
                    design.skip("e2e", "live answer set")
                elif served:
                    design.step("e2e", lambda: run_e2e(app, node_env({**extra, "SHOP_URL": served["url"], "SHOP_LOG": str(server_log)}), work, name))
                if started:
                    stop()
                design.step("folders", lambda: kept_folders(app))
                if options.verify:
                    design.step("reverify", reverify)
        finally:
            if started:
                stop()
    address = {"design": load(definition)["configuration"].get("siteAddress")} if definition.is_file() else {}
    summary = {"answerSet": name, "mode": "build-check" if options.build_check else "install-and-run", "ok": design.ok, "live": live,
               "siteAddress": {**address, **(replaced or {})}, "work": str(work), "store": str(store), "app": str(app), "steps": design.steps}
    if design.error:
        summary["error"] = design.error
    return summary


def release(work, summary, keep):
    """A passing design's application (and its database files) is removed at once, so one design at a time holds disk;
    never with keep, nor while a process the run started still runs."""
    app = Path(summary["app"])
    if summary["ok"] and not keep and not LEFT and app.exists() and app.resolve().is_relative_to(Path(work).resolve()):
        shutil.rmtree(app)
        shutil.rmtree(app.parent / "mongodb", ignore_errors=True)


def tidy(work, summaries, store_ok, keep):
    """Remove what passed (each passing design's application, then the store and the keys when everything passed) and list in
    each summary what is kept: everything a failure left, everything with keep, and everything while a process of the run runs."""
    work = Path(work).resolve()
    for summary in summaries:
        release(work, summary, keep)
    if not keep and not LEFT and store_ok and all(summary["ok"] for summary in summaries):
        for folder in ("store", "identities"):
            shutil.rmtree(work / folder, ignore_errors=True)
    for summary in summaries:
        summary["kept"] = [str(path) for path in (Path(summary["app"]), work / "store", work / "identities", work / "logs") if path.exists()]
        if LEFT:
            summary["processesLeft"] = list(LEFT)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("answers", nargs="*")
    parser.add_argument("--build-check", action="store_true",
                        help="install, npm ci, npm run typecheck and npm run build only, with the stand-ins listed (default: every answer set)")
    parser.add_argument("--work", type=Path, help="a new or empty folder (default: a new folder under the temporary folder)")
    parser.add_argument("--recipe", type=Path, default=RECIPE, help="the recipe package folder (default recipes/webshop)")
    parser.add_argument("--components", type=Path, default=WORKSPACE / "components")
    parser.add_argument("--mongod-port", type=int, help="the port of the mongod --mongod starts (default a free one)")
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--env", action="append", default=[], metavar="NAME=VALUE", help="for the server and the e2e tests; repeat")
    parser.add_argument("--mongod", help="a mongod to start for each design that keeps its records in MongoDB")
    parser.add_argument("--pack", action="append", default=[], metavar="NAME",
                        help="a component recipe.json names that clodhub.com has not published: packed from --components; repeat")
    parser.add_argument("--keep", action="store_true", help="keep the store, the keys and every application")
    parser.add_argument("--no-verify", dest="verify", action="store_false", help="skip `clod verify` of the installed application")
    options = parser.parse_args(argv)
    try:
        extra = {}
        for item in options.env:
            key, separator, value = item.partition("=")
            if not separator or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
                raise Step(f"--env {item}: give NAME=VALUE")
            extra[key] = value
        options.env = extra
        recipe_root = no_links(options.recipe)
        recipe = recipe_document(recipe_root)
        items = options.answers or ([item["id"] for item in recipe.get("tests", {}).get("answerSets", [])] if options.build_check else DEFAULT_ANSWERS)
        designs = [answers_for(recipe, item) for item in items]
        if len({name for name, _ in designs}) != len(designs):
            raise Step("an answer set is given twice")
        unpublished = unpublished_versions(recipe, recipe_root, options.components, options.pack)
        sources = package_sources(options.components, recipe_root, options.pack)
        wanted = published_components(recipe, recipe_root, options.pack)
        work = new_work(options.work)
    except Step as error:
        say(f"try_install: {error}")
        return 2
    say(f"work folder {work}")
    entry = ledger.register(work, "proof", purpose="webshop try_install", keep=True)
    report = {"work": str(work), "mode": "build-check" if options.build_check else "install-and-run", "recipe": str(recipe_root),
              "components": str(Path(options.components).absolute()), "answerSets": []}
    store, policy = work / "store", work / "identities" / "policy.json"
    store_step, began = {"step": "store", "shared": True}, time.monotonic()
    try:
        with space.reserve(work, 2 * packaged_bytes(sources), purpose="webshop try_install store"):
            store, policy, refs, fetched, reviews = prepare_store(work, sources, wanted)
        report["reviews"] = reviews
        report["fetched"] = {f"{ref['name']}@{ref['version']}": {"digest": ref["digest"], "from": CATALOGUE} for ref in fetched}
        unsigned = sorted(key for key, review in reviews.items() if review["guardian"] != "signed")
        store_step.update(ok=not unsigned, seconds=round(time.monotonic() - began, 1),
                          result={"packages": len(refs) + len(fetched), "packed": len(refs), "guardianSigned": len(refs) - len(unsigned),
                                  "notSigned": unsigned, "fetched": sorted(report["fetched"]), "packedUnpublished": unpublished,
                                  "reviewedTwice": {key: review["attempts"] for key, review in reviews.items() if len(review["attempts"]) > 1},
                                  "reviews": str(work / "report.json")})
    except Exception as error:  # noqa: BLE001  reported in every summary; the store is kept
        store_step.update(ok=False, seconds=round(time.monotonic() - began, 1), error=describe(error))
    say("store: " + json.dumps(store_step.get("result") or store_step.get("error")))
    for name, answers in designs:
        if "result" in store_step:
            summary = run_design(work, store, policy, recipe, name, answers, store_step, options)
            release(work, summary, options.keep)
        else:
            summary = {"answerSet": name, "mode": report["mode"], "ok": False, "work": str(work), "store": str(store),
                       "app": str(work / "designs" / name / "app"), "steps": [store_step], "error": "store: " + store_step["error"].splitlines()[0]}
        report["answerSets"].append(summary)
        write(work / "report.json", report)
    tidy(work, report["answerSets"], store_step["ok"], options.keep)
    write(work / "report.json", report)
    ledger.finish(entry)
    for summary in report["answerSets"]:
        print(json.dumps(summary, ensure_ascii=False), flush=True)
    return 0 if store_step["ok"] and all(summary["ok"] for summary in report["answerSets"]) else 1


if __name__ == "__main__":
    sys.exit(main())
