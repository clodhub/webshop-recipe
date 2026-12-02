"""try_install.py's parts on temporary folders: answers, selections, paths, processes, the health wait, the e2e runner, the
fetch of the published components (clod answered by the test), the content copy, the declared and kept folders, tidying, and the store
step against the workspace's clod with real components of its components/.

Run: python3.12 -B recipes/webshop/authoring/try_install_test.py
"""
import base64
import json
import os
import shutil
import socket
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import try_install as T  # noqa: E402
import make_recipe  # noqa: E402

RECIPE = {"name": "pkg:clod/com.clodhub/webshop-recipe", "version": "0.1.0", "questions": make_recipe.QUESTIONS,
          "tests": {"defaultAnswers": make_recipe.DEFAULT_ANSWERS, "answerSets": make_recipe.ANSWER_SETS}}
COMPONENTS = T.WORKSPACE / "components"
MONGOD = "/usr/local/bin/mongod"


def temporary(test):
    holder = tempfile.TemporaryDirectory(dir=T.TEMP if T.TEMP.is_dir() else None)
    test.addCleanup(holder.cleanup)
    return Path(holder.name).resolve()


def no_processes_left(test):
    test.addCleanup(T.LEFT.clear)


def answers_of(answer_set):
    return next(item["answers"] for item in make_recipe.ANSWER_SETS if item["id"] == answer_set)


class Answers(unittest.TestCase):
    def test_answer_set_ids_and_the_default_answers(self):
        self.assertEqual(T.answers_for(RECIPE, "shop-on-own-machine"), ("shop-on-own-machine", answers_of("shop-on-own-machine")))
        self.assertEqual(T.answers_for(RECIPE, "default"), ("default", make_recipe.DEFAULT_ANSWERS))
        self.assertEqual(T.DEFAULT_ANSWERS, ["shop-on-own-machine"])

    def test_an_answers_file_names_its_design(self):
        folder = temporary(self)
        (folder / "my-shop.json").write_text(json.dumps({"hosting": "own-hardware"}))
        self.assertEqual(T.answers_for(RECIPE, str(folder / "my-shop.json")), ("my-shop", {"hosting": "own-hardware"}))

    def test_unknown_sets_and_unusable_files_are_refused(self):
        folder = temporary(self)
        (folder / "bad name.json").write_text("{}")
        (folder / "list.json").write_text("[]")
        for item, words in (("nope", "shop-on-own-machine"), (str(folder / "bad name.json"), "letters, digits"), (str(folder / "list.json"), "one object")):
            with self.subTest(item=item), self.assertRaises(T.Step) as caught:
                T.answers_for(RECIPE, item)
            self.assertIn(words, str(caught.exception))


class Selections(unittest.TestCase):
    # records, calendar, icons, files, forms
    EXPECTED = {
        "shop-on-own-machine": ("memory-records", "records-calendar", "lucide-icons", None, "radix-forms"),
        "spanish-on-netlify": ("mongodb-records", "google-calendar", "lucide-icons", None, "radix-forms"),
        "practice-on-vercel-medium": ("mongodb-records", "records-calendar", "lucide-icons", None, "radix-forms"),
        "brochure-only": ("memory-records", None, "lucide-icons", None, "radix-forms"), "gift-cards-only": ("memory-records", None, "lucide-icons", None, "base-forms"),
        "home-visits": ("memory-records", "records-calendar", "tabler-icons", None, "radix-forms"),
        "members-and-mongodb-on-own-machine": ("mongodb-records", "records-calendar", "lucide-icons", "filesystem-objects", "radix-forms"),
        "large-on-vercel": ("mongodb-records", "records-calendar", "lucide-icons", None, "radix-forms"),
        "no-deposit": ("memory-records", "records-calendar", "lucide-icons", None, "radix-forms"),
        "files-on-netlify-trial": ("mongodb-records", None, "lucide-icons", "s3-objects", "radix-forms"),
    }

    def test_every_answer_set_of_the_recipe_expects_its_records_store_calendar_icons_file_store_and_form_controls(self):
        self.assertEqual(set(self.EXPECTED), {item["id"] for item in make_recipe.ANSWER_SETS})
        for answer_set, (records, calendar, icons, files, forms) in self.EXPECTED.items():
            wanted = {"records": f"pkg:clod/com.clodhub/{records}", "icons": f"pkg:clod/com.clodhub/{icons}", "forms": f"pkg:clod/com.clodhub/{forms}",
                      **({"calendar": f"pkg:clod/com.clodhub/{calendar}"} if calendar else {}), **({"files": f"pkg:clod/com.clodhub/{files}"} if files else {})}
            self.assertEqual(T.expected_selections(RECIPE, answers_of(answer_set)), wanted, answer_set)

    def design(self, records, calendar, files=None, icons="pkg:clod/com.clodhub/lucide-icons", forms="pkg:clod/com.clodhub/radix-forms"):
        selections = {"hosting": {"component": "pkg:clod/com.clodhub/site-host", "profile": "own-hardware"}, "records": {"component": records, "profile": "own-hardware"},
                      "icons": {"component": icons, "profile": "any"}}
        components = [{"id": "site-host", "name": "pkg:clod/com.clodhub/site-host"}, {"id": "records", "name": records}, {"id": "icons", "name": icons}]
        if calendar:
            selections["calendar"] = {"component": calendar, "profile": "shop"}
            components.append({"id": "calendar", "name": calendar})
        if files:
            selections["files"] = {"component": files, "profile": "any"}
            components.append({"id": "files", "name": files})
        if forms:
            selections["forms"] = {"component": forms, "profile": "any"}
            components.append({"id": "forms", "name": forms})
        return {"selections": selections, "components": components}

    def test_a_design_with_the_expected_components_passes(self):
        expected = T.expected_selections(RECIPE, answers_of("shop-on-own-machine"))
        found = T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", "pkg:clod/com.clodhub/records-calendar"), expected)
        self.assertEqual(found, {"calendar": "pkg:clod/com.clodhub/records-calendar (shop)", "forms": "pkg:clod/com.clodhub/radix-forms (any)",
                                 "hosting": "pkg:clod/com.clodhub/site-host (own-hardware)", "icons": "pkg:clod/com.clodhub/lucide-icons (any)",
                                 "records": "pkg:clod/com.clodhub/memory-records (own-hardware)"})

    def test_another_records_store_or_a_calendar_without_booking_is_refused(self):
        expected = T.expected_selections(RECIPE, answers_of("shop-on-own-machine"))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/mongodb-records", "pkg:clod/com.clodhub/records-calendar"), expected)
        self.assertIn("records: selected pkg:clod/com.clodhub/mongodb-records, expected pkg:clod/com.clodhub/memory-records", str(caught.exception))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", "pkg:clod/com.clodhub/records-calendar"), T.expected_selections(RECIPE, answers_of("brochure-only")))
        self.assertIn("a design without booking has a calendar", str(caught.exception))

    def test_other_form_controls_or_none_are_refused(self):
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", None), T.expected_selections(RECIPE, answers_of("gift-cards-only")))
        self.assertIn("forms: selected pkg:clod/com.clodhub/radix-forms, expected pkg:clod/com.clodhub/base-forms", str(caught.exception))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", None, forms=None), T.expected_selections(RECIPE, answers_of("brochure-only")))
        self.assertIn("forms: selected None, expected pkg:clod/com.clodhub/radix-forms", str(caught.exception))

    def test_another_icon_set_a_file_store_without_files_or_the_other_store_is_refused(self):
        expected = T.expected_selections(RECIPE, answers_of("shop-on-own-machine"))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", "pkg:clod/com.clodhub/records-calendar", icons="pkg:clod/com.clodhub/tabler-icons"), expected)
        self.assertIn("icons: selected pkg:clod/com.clodhub/tabler-icons, expected pkg:clod/com.clodhub/lucide-icons", str(caught.exception))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/memory-records", "pkg:clod/com.clodhub/records-calendar", files="pkg:clod/com.clodhub/filesystem-objects"), expected)
        self.assertIn("a design without files has a file store", str(caught.exception))
        on_machine = T.expected_selections(RECIPE, answers_of("members-and-mongodb-on-own-machine"))
        with self.assertRaises(T.Step) as caught:
            T.check_selections(self.design("pkg:clod/com.clodhub/mongodb-records", "pkg:clod/com.clodhub/records-calendar", files="pkg:clod/com.clodhub/s3-objects"), on_machine)
        self.assertIn("files: selected pkg:clod/com.clodhub/s3-objects, expected pkg:clod/com.clodhub/filesystem-objects", str(caught.exception))


class Paths(unittest.TestCase):
    def test_the_work_folder_is_new_or_empty_and_reached_without_links(self):
        folder = temporary(self)
        self.assertEqual(T.new_work(folder / "a" / "work"), folder / "a" / "work")
        (folder / "full").mkdir()
        (folder / "full" / "x").write_text("x")
        with self.assertRaises(T.Step):
            T.new_work(folder / "full")
        (folder / "link").symlink_to(folder / "a", target_is_directory=True)
        with self.assertRaises(T.Step) as caught:
            T.new_work(folder / "link" / "work")
        self.assertIn("symbolic link", str(caught.exception))

    def test_only_the_components_library_json_lists_are_packed_and_each_needs_its_component_json(self):
        folder = temporary(self)
        recipe = folder / "recipe"
        recipe.mkdir()
        with self.assertRaises(T.Step) as caught:
            T.package_sources(folder, recipe)
        self.assertIn("library.json does not exist", str(caught.exception))
        (recipe / "library.json").write_text(json.dumps({"components": ["money", "basket", "reservations"], "classes": [], "recipes": ["recipe"]}))
        for name in ("money", "basket", "reservations", "fair-shuffle"):
            (folder / name).mkdir()
        for name in ("money", "basket", "fair-shuffle"):
            (folder / name / "component.json").write_text("{}")
        with self.assertRaises(T.Step) as caught:
            T.package_sources(folder, recipe)
        self.assertIn("no component.json yet: reservations", str(caught.exception))
        (folder / "reservations" / "component.json").write_text("{}")
        self.assertEqual(T.package_sources(folder, recipe), [folder / "basket", folder / "money", folder / "reservations", recipe])

    def test_the_recipe_needs_recipe_json_and_component_json(self):
        folder = temporary(self)
        with self.assertRaises(T.Step) as caught:
            T.recipe_document(folder)
        self.assertIn("recipe.json, component.json not written yet", str(caught.exception))
        self.assertEqual(T.main(["--recipe", str(folder), "--work", str(folder / "work")]), 2)
        self.assertFalse((folder / "work").exists())
        with mock.patch.object(T, "RECIPE", folder):
            self.assertEqual(T.main(["--work", str(folder / "work")]), 2)
        self.assertFalse((folder / "work").exists())


class Processes(unittest.TestCase):
    def setUp(self):
        self.folder = temporary(self)
        no_processes_left(self)

    def test_what_a_command_leaves_running_is_stopped(self):
        log = self.folder / "left.log"
        launched = []
        original = T.Launched

        def keep(*args, **kwargs):
            launched.append(original(*args, **kwargs))
            return launched[-1]

        with mock.patch.object(T, "Launched", keep):
            self.assertEqual(T.run(["sh", "-c", "sleep 60 & echo started"], log), 0)
        self.assertIn("started", log.read_text())
        self.assertEqual(T.group_members(launched[0].pid), [])
        self.assertEqual(T.LEFT, [])

    def test_a_member_that_ignores_term_is_killed(self):
        launched = T.Launched(["sh", "-c", "trap '' TERM; sleep 60 & wait"], self.folder, None, self.folder / "stubborn.log")
        time.sleep(0.5)
        self.assertEqual(launched.stop(seconds=1), None)
        self.assertEqual(T.group_members(launched.pid), [])

    def test_a_command_that_runs_too_long_is_stopped(self):
        started = time.monotonic()
        with self.assertRaises(T.Step) as caught:
            T.run(["sleep", "30"], self.folder / "slow.log", timeout=1)
        self.assertIn("timed out after 1 s", str(caught.exception))
        self.assertLess(time.monotonic() - started, 20)

    def test_a_failing_command_names_its_log_and_shows_its_end(self):
        with self.assertRaises(T.Step) as caught:
            T.checked(["sh", "-c", "echo npm ERR! missing lock; exit 3"], self.folder / "ci.log", "npm ci")
        self.assertIn("npm ci exited 3", str(caught.exception))
        self.assertIn("missing lock", str(caught.exception))


SERVER = """
import http.server, json, socket, sys, time
time.sleep(float(sys.argv[2]))
host = sys.argv[3] if len(sys.argv) > 3 else "127.0.0.1"
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        found = self.path == "/api/health"
        self.send_response(200 if found else 404)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"ok": found}).encode())
    def log_message(self, *args):
        pass
class Server(http.server.HTTPServer):
    address_family = socket.AF_INET6 if ":" in host else socket.AF_INET
    def server_bind(self):
        if host == "::":
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()
Server((host, int(sys.argv[1])), Handler).serve_forever()
"""


class Health(unittest.TestCase):
    def setUp(self):
        self.folder = temporary(self)
        (self.folder / "server.py").write_text(SERVER)
        no_processes_left(self)

    def start(self, argv):
        launched = T.Launched(argv, self.folder, None, self.folder / "server.log")
        self.addCleanup(launched.stop)
        return launched

    def test_the_health_answer_is_returned_once_the_server_listens(self):
        port = T.free_port()
        launched = self.start([sys.executable, "-B", self.folder / "server.py", port, "1"])
        self.assertEqual(T.wait_for_health(f"http://127.0.0.1:{port}/api/health", launched, seconds=30), {"ok": True})
        self.assertFalse(T.port_free(port))

    def test_a_server_that_exits_first_fails_with_its_output(self):
        launched = self.start([sys.executable, "-c", "print('records store unavailable'); raise SystemExit(3)"])
        with self.assertRaises(T.Step) as caught:
            T.wait_for_health(f"http://127.0.0.1:{T.free_port()}/api/health", launched, seconds=30)
        self.assertIn("exited 3", str(caught.exception))
        self.assertIn("records store unavailable", str(caught.exception))

    def test_a_server_that_never_answers_fails_in_time(self):
        launched = self.start(["sleep", "30"])
        with self.assertRaises(T.Step) as caught:
            T.wait_for_health(f"http://127.0.0.1:{T.free_port()}/api/health", launched, seconds=1)
        self.assertIn("no answer", str(caught.exception))

    def test_a_port_in_use_is_not_free(self):
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen()
            port = listener.getsockname()[1]
            self.assertFalse(T.port_free(port))
        self.assertTrue(T.port_free(port))

    def test_a_port_in_use_on_ipv6_loopback_only_is_not_free_and_is_waited_for(self):
        with socket.socket(socket.AF_INET6) as listener:
            listener.bind(("::1", 0))
            listener.listen()
            port = listener.getsockname()[1]
            self.assertFalse(T.port_free(port))
            T.wait_for_port(port, self.start(["sleep", "30"]), seconds=5)


class Listener(unittest.TestCase):
    """The listener step: every socket listening on the shop's port, as lsof lists them, must be on a loopback address."""

    def setUp(self):
        self.folder = temporary(self)
        (self.folder / "server.py").write_text(SERVER)

    def serve(self, host):
        port = T.free_port()
        launched = T.Launched([sys.executable, "-B", self.folder / "server.py", port, "0", host], self.folder, None, self.folder / "server.log")
        self.addCleanup(launched.stop)
        T.wait_for_port(port, launched, seconds=30)
        return port, launched

    def test_a_server_on_ipv4_or_ipv6_loopback_passes_with_its_address_and_process(self):
        for host, address in (("127.0.0.1", "127.0.0.1"), ("::1", "[::1]")):
            port, launched = self.serve(host)
            result = T.listening_here_only(port)
            self.assertEqual(result["addresses"], [address])
            self.assertEqual([item["pid"] for item in result["listeners"]], [launched.pid])

    def test_a_server_on_every_interface_fails_and_names_the_address(self):
        for host in ("0.0.0.0", "::"):
            port, launched = self.serve(host)
            with self.assertRaises(T.Step) as caught:
                T.listening_here_only(port)
            self.assertIn(f"listens beyond this machine on port {port}: *", str(caught.exception))
            self.assertEqual(caught.exception.result["listeners"][0]["address"], "*")

    def test_a_port_nothing_listens_on_fails(self):
        with self.assertRaises(T.Step) as caught:
            T.listening_here_only(T.free_port())
        self.assertIn("no socket listening", str(caught.exception))

    def test_loopback_addresses_as_lsof_prints_them(self):
        for address in ("127.0.0.1", "127.1.2.3", "[::1]", "[::ffff:127.0.0.1]"):
            self.assertTrue(T.loopback(address), address)
        for address in ("*", "0.0.0.0", "[::]", "192.168.2.251", "[fe80::1]", "localhost", "[::ffff:192.168.2.251]"):
            self.assertFalse(T.loopback(address), address)


PASSING = """
import assert from "node:assert/strict";
import test from "node:test";
test("the shop address is given", () => assert.equal(process.env.SHOP_URL, "http://localhost:3110"));
test("the PINs are given", () => assert.ok(process.env.ADMIN_PIN && process.env.STAFF_PIN));
"""
FAILING = """
import assert from "node:assert/strict";
import test from "node:test";
test("passes", () => assert.ok(true));
test("fails", () => assert.equal(1, 2));
"""


class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.folder = temporary(self)
        self.env = T.node_env({"SHOP_URL": "http://localhost:3110", "ADMIN_PIN": "12345678", "STAFF_PIN": "87654321"})
        no_processes_left(self)

    def test_each_installed_e2e_file_runs_on_its_own_with_its_counts(self):
        tests = self.folder / "app" / "tests"
        tests.mkdir(parents=True)
        (tests / "booking.e2e.test.ts").write_text(PASSING)
        (tests / "gift-cards.e2e.test.ts").write_text(FAILING)
        (tests / "portable.test.ts").write_text("throw new Error('not an e2e test');\n")
        with self.assertRaises(T.Step) as caught:
            T.run_e2e(self.folder / "app", self.env, self.folder, "shop")
        self.assertEqual(str(caught.exception), "failed: tests/gift-cards.e2e.test.ts")
        results = {item["file"]: item for item in caught.exception.result["results"]}
        self.assertEqual(caught.exception.result["files"], 2)
        self.assertEqual({key: results["tests/booking.e2e.test.ts"][key] for key in ("exit", "tests", "passed", "failed", "skipped")},
                         {"exit": 0, "tests": 2, "passed": 2, "failed": 0, "skipped": 0})
        self.assertEqual({key: results["tests/gift-cards.e2e.test.ts"][key] for key in ("tests", "passed", "failed")},
                         {"tests": 2, "passed": 1, "failed": 1})
        self.assertNotEqual(results["tests/gift-cards.e2e.test.ts"]["exit"], 0)
        self.assertTrue(Path(results["tests/gift-cards.e2e.test.ts"]["log"]).is_file())

    def test_no_installed_e2e_tests_is_said(self):
        (self.folder / "app").mkdir()
        self.assertEqual(T.run_e2e(self.folder / "app", self.env, self.folder, "brochure"),
                         {"files": 0, "results": [], "note": "no tests/*.e2e.test.ts installed"})

    def test_counts_are_read_from_spec_and_tap_output(self):
        self.assertEqual(T.counts("ℹ tests 3\nℹ suites 0\nℹ pass 2\nℹ fail 1\nℹ cancelled 0\nℹ skipped 1\n"),
                         {"tests": 3, "passed": 2, "failed": 1, "skipped": 1})
        self.assertEqual(T.counts("# tests 4\n# pass 4\n# fail 0\n# skipped 0\n"), {"tests": 4, "passed": 4, "failed": 0, "skipped": 0})


RECIPE_NAME = "pkg:clod/com.clodhub/webshop-recipe"
RECIPE_DIGEST = "a" * 64
FILES_NAME, FILES_DIGEST = "pkg:clod/com.clodhub/filesystem-objects", "f" * 64
# The folders the recipe declares, as scripts/make_component.py writes them, and filesystem-objects' own.
DECLARED = json.loads((T.RECIPE / "component.json").read_text())["mutableDirectories"]
FILES_DECLARED = [{"destination": "components/filesystem-objects/data", "purpose": "runtime"}]
# The storefront's conditional artefacts, in the forms scripts/make_component.py writes.
ARTEFACTS = [
    {"source": "implementation/src/app/page.tsx", "destination": "src/app/page.tsx"},
    {"source": "implementation/src/features/booking.ts", "destination": "src/features/booking.ts", "component": ["reservations", "calendar"]},
    {"source": "stand-ins/src/features/booking.ts", "destination": "src/features/booking.ts", "withoutComponent": ["reservations", "calendar"]},
    {"source": "implementation/src/features/gift-cards.ts", "destination": "src/features/gift-cards.ts", "component": "gift-cards"},
    {"source": "stand-ins/src/features/gift-cards.ts", "destination": "src/features/gift-cards.ts", "withoutComponent": "gift-cards"},
    {"source": "implementation/src/features/member-pricing.ts", "destination": "src/features/member-pricing.ts", "component": "member-pricing"},
    {"source": "stand-ins/src/features/member-pricing.ts", "destination": "src/features/member-pricing.ts", "withoutComponent": "member-pricing"},
    {"source": "implementation/tests/gift-cards.e2e.test.ts", "destination": "tests/gift-cards.e2e.test.ts", "component": "gift-cards"},
]
SLOTS = ["records", "calendar", "reservations", "gift-cards", "member-pricing"]
E2E = """
import assert from "node:assert/strict";
import test from "node:test";
test("the shop is served at the address the e2e test is given", () => {
  assert.match(process.env.SHOP_URL ?? "", /^http:\/\/localhost:\d+$/);
  assert.ok(process.env.ADMIN_PIN && process.env.STAFF_PIN && process.env.ADMIN_PIN !== process.env.STAFF_PIN);
});
"""


# An item of the example catalogue, in its German form: a price after the number, with cents.
EXAMPLE_ITEM = """# Beispielleistung 1

Lorem ipsum für 60 €, dolor sit amet.

## Preise

| Dauer | Preis |
|---|---|
| 45 Minuten | 60,00 € |
| 60 Minuten | 70,00 € |
| 90 Minuten | 105,00 € |
"""


def definition_for(answer_set, answered=None):
    """A design for an answer set as clod would make it, with the slots the fake storefront knows; its site address is the
    siteAddress answer on own hardware and the publicAddress answer on a provider, from the answers file the harness wrote."""
    answers = answered or answers_of(answer_set)
    expected = T.expected_selections(RECIPE, answers)
    filled = {"records": expected["records"], "icons": expected["icons"], "forms": expected["forms"]}
    if "calendar" in expected:
        filled.update(calendar=expected["calendar"], reservations="pkg:clod/com.clodhub/reservations")
    if "files" in expected:
        filled["files"] = expected["files"]
    if answers["giftCards"]:
        filled["gift-cards"] = "pkg:clod/com.clodhub/gift-cards"
    if answers["memberPricing"]:
        filled["member-pricing"] = "pkg:clod/com.clodhub/member-pricing"
    filled["money"] = "pkg:clod/com.clodhub/money"
    configuration = {"records": {"uriVariable": "MONGODB_URI"} if filled["records"].endswith("mongodb-records") else {},
                     "money": {"currency": answers["currency"]}}
    return {"recipe": {"name": RECIPE_NAME, "version": "0.1.0"},
            "components": [{"id": slot, "name": name, "version": "0.1.0", "configuration": configuration.get(slot, {})} for slot, name in filled.items()],
            "configuration": {"siteAddress": answers["siteAddress"] if answers["hosting"] == "own-hardware" else answers["publicAddress"]},
            "selections": {slot: {"component": filled[slot], "profile": "test"} for slot in ("records", "calendar", "icons", "files", "forms") if slot in filled}}


def fake_install(app, definition, change=None):
    """The installed layout stand_ins reads: what clod records in .clod, with the files clod's own rule installs."""
    from clod.application import installed_artefacts
    present = {item["id"] for item in definition["components"]}
    manifest = {"format": 5, "artefacts": ARTEFACTS, "mutableDirectories": DECLARED}
    placed = installed_artefacts(manifest, present)
    if change:
        placed = change(placed)
    packages = app / ".clod" / "packages" / RECIPE_DIGEST
    packages.mkdir(parents=True)
    (packages / "component.json").write_text(json.dumps(manifest))
    (packages / "recipe.json").write_text(json.dumps({"components": [{"id": slot} for slot in SLOTS]}))
    lock = {"packages": [{"name": RECIPE_NAME, "version": "0.1.0", "digest": RECIPE_DIGEST}]}
    folders = [{"path": item["destination"], "purpose": item["purpose"], "owner": RECIPE_NAME} for item in DECLARED]
    if any(item["id"] == "files" and item["name"] == FILES_NAME for item in definition["components"]):
        lock["packages"].append({"name": FILES_NAME, "version": "0.1.0", "digest": FILES_DIGEST})
        (app / ".clod" / "packages" / FILES_DIGEST).mkdir()
        (app / ".clod" / "packages" / FILES_DIGEST / "component.json").write_text(json.dumps({"format": 5, "mutableDirectories": FILES_DECLARED}))
        folders.append({"path": "components/files/data", "purpose": "runtime", "owner": FILES_NAME})
    files = [{"path": item["destination"], "owner": RECIPE_NAME, "source": item["source"], "digest": "b" * 64, "executable": False} for item in placed]
    (app / ".clod" / "assembly.json").write_text(json.dumps({"format": 3, "lock": lock, "files": files,
                                                             "mutableDirectories": sorted(folders, key=lambda item: item["path"])}))
    (app / ".clod" / "definition.json").write_text(json.dumps(definition))
    (app / "package-lock.json").write_text("{}")
    for item in placed:
        target = app / item["destination"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(E2E if item["destination"].endswith(".e2e.test.ts") else "export {};\n")
    for slot in present:
        (app / "components" / slot).mkdir(parents=True, exist_ok=True)
    (app / "examples" / "content" / "catalogue" / "Example category 1").mkdir(parents=True)
    (app / "examples" / "content" / "catalogue" / "Example category 1" / "Example service 1.de.md").write_text(EXAMPLE_ITEM)
    shutil.copy(T.RECIPE / "implementation" / "content" / "shop.json", app / "examples" / "content" / "shop.json")
    return lock


class StandIns(unittest.TestCase):
    def setUp(self):
        self.app = temporary(self) / "app"

    def test_each_stand_in_is_listed_with_the_empty_slots_that_brought_it_in(self):
        fake_install(self.app, definition_for("gift-cards-only"))
        self.assertEqual(T.stand_ins(self.app), {
            "slotsLeftOut": ["calendar", "reservations", "member-pricing"],
            "standIns": {"src/features/booking.ts": ["calendar", "reservations"], "src/features/member-pricing.ts": ["member-pricing"]},
            "e2eTests": ["tests/gift-cards.e2e.test.ts"], "featureFilesLeftOut": 2})

    def test_a_shop_with_every_feature_has_no_stand_in(self):
        definition = definition_for("shop-on-own-machine")
        definition["components"].append({"id": "member-pricing", "name": "pkg:clod/com.clodhub/member-pricing", "version": "0.1.0", "configuration": {}})
        fake_install(self.app, definition)
        result = T.stand_ins(self.app)
        self.assertEqual((result["slotsLeftOut"], result["standIns"], result["featureFilesLeftOut"]), ([], {}, 0))

    def test_a_stand_in_beside_its_filled_slot_or_a_feature_file_with_neither_side_fails(self):
        definition = definition_for("brochure-only")
        both = lambda placed: placed + [item for item in ARTEFACTS if item["source"] == "implementation/src/features/gift-cards.ts"]  # noqa: E731
        fake_install(self.app, definition, both)
        with self.assertRaises(T.Step) as caught:
            T.stand_ins(self.app)
        self.assertIn("src/features/gift-cards.ts: 2 of its 2 variants installed", str(caught.exception))
        self.assertEqual(caught.exception.result["standIns"]["src/features/gift-cards.ts"], ["gift-cards"])
        neither = temporary(self) / "app"
        fake_install(neither, definition, lambda placed: [item for item in placed if item["destination"] != "src/features/member-pricing.ts"])
        with self.assertRaises(T.Step) as caught:
            T.stand_ins(neither)
        self.assertIn("stand-ins/src/features/member-pricing.ts not installed though member-pricing are empty", str(caught.exception))
        self.assertIn("src/features/member-pricing.ts: 0 of its 2 variants installed", str(caught.exception))


class SiteAddress(unittest.TestCase):
    def test_a_shop_on_its_own_hardware_is_served_at_the_port(self):
        answers = answers_of("shop-on-own-machine")
        used, replaced = T.served_answers(RECIPE, answers, 3110)
        self.assertEqual(used, {**answers, "siteAddress": "http://localhost:3110"})
        self.assertEqual(replaced, {"answered": "http://localhost:3000", "replacedWith": "http://localhost:3110"})
        self.assertEqual(answers["siteAddress"], "http://localhost:3000")
        without = {key: value for key, value in answers.items() if key != "siteAddress"}
        self.assertEqual(T.served_answers(RECIPE, without, 3110)[1], {"answered": "http://localhost:3000", "replacedWith": "http://localhost:3110"})

    def test_a_hosted_shop_and_a_build_check_keep_their_answers(self):
        for answer_set, served in (("spanish-on-netlify", True), ("large-on-vercel", True), ("shop-on-own-machine", False)):
            answers = answers_of(answer_set)
            self.assertEqual(T.served_answers(RECIPE, answers, 3110, served=served), (answers, None), answer_set)

    def test_every_own_hardware_answer_set_is_served_at_the_port_and_no_hosted_one(self):
        replaced = sorted(item["id"] for item in make_recipe.ANSWER_SETS if T.served_answers(RECIPE, item["answers"], 3110)[1])
        self.assertEqual(replaced, sorted(item["id"] for item in make_recipe.ANSWER_SETS if item["answers"]["hosting"] == "own-hardware"))
        self.assertEqual(len(replaced), 6)

    def test_the_live_answer_sets_are_the_three_hosted_ones(self):
        live = sorted(item["id"] for item in make_recipe.ANSWER_SETS if T.is_live(RECIPE, item["answers"]))
        self.assertEqual(live, ["large-on-vercel", "practice-on-vercel-medium", "spanish-on-netlify"])


class Environment(unittest.TestCase):
    def test_a_trial_gets_the_pins_the_addresses_and_the_feed_token_the_instructions_list(self):
        definition = {"components": [{"id": "staff-access", "name": "pkg:clod/com.clodhub/staff-access", "configuration": {}},
                                     {"id": "mail", "name": "pkg:clod/com.clodhub/resend-mail", "configuration": {}},
                                     {"id": "calendar", "name": "pkg:clod/com.clodhub/records-calendar", "configuration": {}}]}
        env = T.shop_environment(definition)
        self.assertEqual(sorted(env), ["ADMIN_PIN", "CALENDAR_FEED_TOKEN", "EMAIL_BUSINESS", "EMAIL_FROM", "STAFF_PIN", "STAFF_SESSION_SECRET"])
        self.assertRegex(env["ADMIN_PIN"], r"^[0-9a-f]{16}$")
        self.assertRegex(env["STAFF_SESSION_SECRET"], r"^[A-Za-z0-9+/]{43}=$")
        self.assertNotEqual(env["ADMIN_PIN"], env["STAFF_PIN"])
        self.assertEqual((env["EMAIL_FROM"], env["EMAIL_BUSINESS"]), ("bookings@example.com", "hello@example.com"))
        self.assertGreaterEqual(len(env["CALENDAR_FEED_TOKEN"]), 32)
        self.assertNotEqual(T.shop_environment(definition)["ADMIN_PIN"], env["ADMIN_PIN"])

    def test_names_the_design_configured_are_used_beside_the_names_the_tests_read(self):
        definition = {"components": [{"id": "staff-access", "name": "pkg:clod/com.clodhub/staff-access", "configuration": {"adminPinVariable": "SHOP_ADMIN"}},
                                     {"id": "mail", "name": "pkg:clod/com.clodhub/resend-mail", "configuration": {"businessVariable": "OWNER_MAIL"}},
                                     {"id": "calendar", "name": "pkg:clod/com.clodhub/google-calendar", "configuration": {}}]}
        env = T.shop_environment(definition)
        self.assertEqual(env["SHOP_ADMIN"], env["ADMIN_PIN"])
        self.assertEqual(env["OWNER_MAIL"], env["EMAIL_BUSINESS"])
        self.assertNotIn("CALENDAR_FEED_TOKEN", env)

    def test_the_signing_secret_goes_to_staff_access_and_email_verification_under_their_names(self):
        definition = {"components": [{"id": "staff-access", "name": "pkg:clod/com.clodhub/staff-access", "configuration": {"sessionSecretVariable": "SHOP_SECRET"}},
                                     {"id": "email-verification", "name": "pkg:clod/com.clodhub/email-verification", "configuration": {}}]}
        env = T.shop_environment(definition)
        self.assertEqual(sorted(env), ["ADMIN_PIN", "EMAIL_TOKEN_SECRET", "SHOP_SECRET", "STAFF_PIN"])
        self.assertEqual(env["SHOP_SECRET"], env["EMAIL_TOKEN_SECRET"])
        self.assertEqual(len(base64.b64decode(env["SHOP_SECRET"])), 32)
        self.assertNotEqual(T.shop_environment(definition)["SHOP_SECRET"], env["SHOP_SECRET"])

    def test_a_shop_that_sends_no_email_gets_no_addresses(self):
        self.assertEqual(sorted(T.shop_environment({"components": [{"id": "records", "name": "pkg:clod/com.clodhub/memory-records", "configuration": {}}]})),
                         ["ADMIN_PIN", "STAFF_PIN", "STAFF_SESSION_SECRET"])


class Prices(unittest.TestCase):
    def item(self, app, relative, text):
        path = app / "content" / "catalogue" / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
        return path

    def test_each_example_price_keeps_its_number_and_gets_the_currency(self):
        app = temporary(self)
        english = self.item(app, "Example category 1/Example service 1.md", "# Example service 1\n\n| Length | Price |\n|---|---|\n| 45 minutes | €60 |\n| 90 minutes | € 105 |\n")
        spanish = self.item(app, "Example category 1/Example service 1.es.md", "# Servicio de ejemplo 1\n\n| Duración | Precio |\n|---|---|\n| 45 minutos | 60 € |\n| 90 minutos | 1.050,50 EUR |\n")
        german = self.item(app, "Example category 1/Example service 1.de.md", EXAMPLE_ITEM)
        self.assertEqual(T.write_prices(app, "CHF"), {"files": 3, "prices": 7})
        self.assertEqual(english.read_text(), "# Example service 1\n\n| Length | Price |\n|---|---|\n| 45 minutes | CHF 60 |\n| 90 minutes | CHF 105 |\n")
        self.assertEqual(spanish.read_text(), "# Servicio de ejemplo 1\n\n| Duración | Precio |\n|---|---|\n| 45 minutos | 60 CHF |\n| 90 minutos | 1.050,50 CHF |\n")
        self.assertIn("Lorem ipsum für 60 €, dolor sit amet.", german.read_text(), "only the tables are prices")
        self.assertIn("| 90 Minuten | 105,00 CHF |", german.read_text())
        self.assertEqual(T.write_prices(app, "GBP"), {"files": 0, "prices": 0})

    def test_every_price_of_the_example_content_is_rewritten(self):
        app = temporary(self)
        shutil.copytree(T.RECIPE / "implementation" / "content" / "catalogue", app / "content" / "catalogue")
        rows = lambda: [line for path in sorted((app / "content" / "catalogue").rglob("*.md"))  # noqa: E731
                        for line in path.read_text(encoding="utf-8").splitlines() if line.startswith("|")]
        euros = sum(line.count("€") for line in rows())
        self.assertGreater(euros, 0)
        self.assertEqual(T.write_prices(app, "SEK")["prices"], euros)
        self.assertEqual([line for line in rows() if "€" in line or "EUR" in line], [])
        self.assertEqual(sum(line.count("SEK") for line in rows()), euros)

    def test_a_euro_sign_the_rewrite_cannot_place_fails(self):
        app = temporary(self)
        self.item(app, "Example category 2/Example service 4.md", "# Example service 4\n\n| Length | Price |\n|---|---|\n| 60 minutes | price on request (€) |\n")
        with self.assertRaises(T.Step) as caught:
            T.write_prices(app, "GBP")
        self.assertIn("a euro sign is left in 1 price table rows: content/catalogue/Example category 2/Example service 4.md: | 60 minutes | price on request (€) |", str(caught.exception))

    def test_the_currency_is_the_money_component_s(self):
        self.assertEqual(T.design_currency(definition_for("home-visits")), "CHF")
        self.assertEqual(T.design_currency(definition_for("practice-on-vercel-medium")), "GBP")
        with self.assertRaises(T.Step):
            T.design_currency({"components": []})


class Markers(unittest.TestCase):
    """What the agent does for a live shop once its own content is written: every placeholder marker goes."""

    def test_the_markers_are_removed_from_the_content_and_the_images(self):
        app = temporary(self)
        shutil.copytree(T.RECIPE / "implementation" / "content", app / "content")
        shutil.copytree(T.RECIPE / "implementation" / "public", app / "public")
        files = sum(1 for path in (app / "content").rglob("*") if path.suffix in (".md", ".json"))
        images = sum(1 for _ in (app / "public" / "images").rglob("*.png"))
        about = (app / "content" / "pages" / "about.en.md").read_text(encoding="utf-8")
        self.assertEqual(T.remove_markers(app), {"files": files, "images": images})
        self.assertEqual((app / "content" / "pages" / "about.en.md").read_text(encoding="utf-8"), about.split("\n", 1)[1])
        self.assertNotIn("_placeholder", json.loads((app / "content" / "shop.json").read_text(encoding="utf-8")))
        hero = (app / "public" / "images" / "example" / "hero.png").read_bytes()
        self.assertTrue(hero.startswith(T.PNG_SIGNATURE))
        self.assertNotIn(b"placeholder", hero)
        self.assertIsNone(T.unmarked_png(hero))
        self.assertEqual(T.remove_markers(app), {"files": 0, "images": 0})

    def test_a_png_keeps_every_chunk_but_the_marker(self):
        data = (T.RECIPE / "implementation" / "public" / "images" / "example" / "logo.png").read_bytes()
        kept = T.unmarked_png(data)
        self.assertEqual(len(data) - len(kept), 12 + len(b"placeholder\0") + len(b"Example image: replace it with the shop's own."))
        self.assertIsNone(T.unmarked_png(b"GIF89a"))


class ShopDetails(unittest.TestCase):
    """content/shop.json from the answers, as the installing agent writes it: each answer replaces the example's value."""

    def shop(self, answers):
        app = temporary(self)
        (app / "content").mkdir()
        shutil.copy(T.RECIPE / "implementation" / "content" / "shop.json", app / "content" / "shop.json")
        written = T.write_shop_details(app, RECIPE, answers)
        return written, json.loads((app / "content" / "shop.json").read_text())

    def test_the_answers_replace_the_example_s_details_also_when_empty(self):
        example = json.loads((T.RECIPE / "implementation" / "content" / "shop.json").read_text())
        self.assertTrue(example["phone"] and example["address"] and example["geo"] and example["timeZone"] != "Europe/London")
        written, shop = self.shop(answers_of("home-visits"))
        self.assertEqual(written, {"name": "Example Shop", "email": "hello@example.com", "phone": "", "address": None,
                                   "geo": {"lat": 47.3769, "lng": 8.5417}, "timeZone": "Europe/London"})
        self.assertEqual((shop["legalName"], shop["hours"]["timeZone"]), ("Example Shop", "Europe/London"))
        self.assertNotIn("address", shop)
        self.assertEqual({key: shop[key] for key in ("tagline", "featured", "homeVisits")}, {key: example[key] for key in ("tagline", "featured", "homeVisits")})

    def test_without_a_position_the_shop_has_no_geo(self):
        written, shop = self.shop(answers_of("shop-on-own-machine"))
        self.assertIsNone(written["geo"])
        self.assertNotIn("geo", shop)
        _, shop = self.shop({**answers_of("home-visits"), "position": ""})
        self.assertNotIn("geo", shop)

    def test_an_address_and_a_position_are_read_from_their_answers(self):
        written, _ = self.shop({**answers_of("shop-on-own-machine"), "address": "Calle Ejemplo 1, 28001 Madrid", "position": " 40.4168 ,-3.7038 ",
                                "phone": "+34 600 000 000", "contactEmail": "", "shopName": "Tienda Ejemplo"})
        self.assertEqual(written, {"name": "Tienda Ejemplo", "email": "", "phone": "+34 600 000 000",
                                   "address": {"street": "Calle Ejemplo 1", "postalCode": "28001", "city": "Madrid", "region": "", "country": ""},
                                   "geo": {"lat": 40.4168, "lng": -3.7038}, "timeZone": "Europe/London"})
        self.assertEqual(T.address_of("Unit 4 Market Street"), {"street": "Unit 4 Market Street", "postalCode": "", "city": "", "region": "", "country": ""})

    def test_a_position_that_is_not_a_latitude_and_a_longitude_fails(self):
        for answer in ("near the station", "40.4168", "95, 8.5", "40.4, 181", "40,4168, -3,7038"):
            with self.assertRaises(T.Step, msg=answer):
                self.shop({**answers_of("home-visits"), "position": answer})


FETCHED = {"ok": True, "result": [
    {"name": "pkg:clod/com.clodhub/fair-shuffle", "version": "0.11.0", "digest": "2" * 64, "kind": "component", "assets": ["release", "guardian", "review"]},
    {"name": "pkg:clod/com.clodhub/translations", "version": "0.13.0", "digest": "3" * 64, "kind": "component", "assets": ["release", "guardian", "review"]},
]}


class Published(unittest.TestCase):
    """The store step's fetch of the published components, with clod's pack, fetch and review answered here."""

    def test_the_components_recipe_json_names_that_library_json_lacks_are_fetched(self):
        root = temporary(self)
        (root / "library.json").write_text(json.dumps({"components": ["money", "memory-records"], "classes": [], "recipes": []}))
        (root / "component.json").write_text("{}")
        prefix = "pkg:clod/com.clodhub/"
        recipe = {"components": [{"id": "money", "preferred": {"name": prefix + "money", "version": "0.1.0"}},
                                 {"id": "records", "preferred": {"name": prefix + "mongodb-records", "version": "0.1.0"}},
                                 {"id": "translations", "preferred": {"name": prefix + "translations", "version": "0.13.0"}}],
                  "jobs": [{"slot": "records", "candidates": [{"component": prefix + "memory-records", "version": "0.1.0"},
                                                              {"component": prefix + "mongodb-records"}]}]}
        self.assertEqual(T.published_components(recipe, root), [(prefix + "mongodb-records", "0.1.0"), (prefix + "translations", "0.13.0")])
        self.assertEqual(T.published_components(T.recipe_document(), T.RECIPE), [
            (prefix + "base-forms", "0.1.0"), (prefix + "fair-shuffle", "0.11.0"), (prefix + "filesystem-objects", "0.1.0"),
            (prefix + "lucide-icons", "0.1.0"), (prefix + "radix-forms", "0.1.0"), (prefix + "s3-objects", "0.1.0"),
            (prefix + "tabler-icons", "0.1.0"), (prefix + "theme-ivory", "0.1.0"), (prefix + "theme-noir", "0.1.0"),
            (prefix + "theme-sage", "0.1.0"), (prefix + "translations", "0.14.0")])

    def test_an_unpublished_component_is_packed_at_the_version_recipe_json_names_and_not_fetched(self):
        root, components = temporary(self), temporary(self)
        (root / "library.json").write_text(json.dumps({"components": ["money"], "classes": [], "recipes": []}))
        (root / "component.json").write_text("{}")
        prefix = "pkg:clod/com.clodhub/"
        recipe = {"components": [{"id": "money", "preferred": {"name": prefix + "money", "version": "0.1.0"}},
                                 {"id": "shuffle", "preferred": {"name": prefix + "fair-shuffle", "version": "0.11.0"}},
                                 {"id": "translations", "preferred": {"name": prefix + "translations", "version": "0.14.0"}}], "jobs": []}
        for name in ("money", "translations"):
            (components / name).mkdir()
        (components / "money" / "component.json").write_text("{}")
        (components / "translations" / "component.json").write_text(json.dumps({"identity": {"version": "0.14.0"}}))
        self.assertEqual(T.unpublished_versions(recipe, root, components, ["translations"]), [prefix + "translations@0.14.0"])
        self.assertEqual(T.published_components(recipe, root, ["translations"]), [(prefix + "fair-shuffle", "0.11.0")])
        self.assertEqual(T.package_sources(components, root, ["translations"]), [components / "money", components / "translations", root])
        (components / "translations" / "component.json").write_text(json.dumps({"identity": {"version": "0.13.0"}}))
        with self.assertRaises(T.Step) as caught:
            T.unpublished_versions(recipe, root, components, ["translations"])
        self.assertIn("is 0.13.0, recipe.json names 0.14.0", str(caught.exception))
        with self.assertRaises(T.Step) as caught:
            T.unpublished_versions(recipe, root, components, ["money"])
        self.assertIn("names no component", str(caught.exception))

    def store(self, fetch_answer):
        work = temporary(self)
        source = work / "sources" / "money"
        source.mkdir(parents=True)
        (source / "component.json").write_text(json.dumps({"classes": []}))
        calls, signed = [], []

        def clod(args, folder, name, timeout=1800):
            calls.append(args)
            if args[0] == "pack":
                return {"ok": True, "result": {"name": "pkg:clod/com.clodhub/money", "version": "0.1.0", "digest": "1" * 64}}
            if args[0] == "fetch":
                return fetch_answer
            if args[0] == "review":
                return {"ok": True, "result": {"summary": {"required-local": "passed"}, "suites": [{"id": "web", "status": "passed"}]}}
            raise AssertionError(f"unexpected clod {args[0]}")

        with mock.patch.object(T, "clod", clod), \
                mock.patch.object(T, "publish_release", lambda store, ref, key: signed.append(("release", ref["name"]))), \
                mock.patch.object(T, "publish_review", lambda store, ref, report, key, policy: signed.append(("guardian", ref["name"]))), \
                mock.patch.object(T, "verify_package", lambda ref, store, policy: signed.append(("checked", ref["name"]))):
            result = T.prepare_store(work, [source], [("pkg:clod/com.clodhub/fair-shuffle", "0.11.0"), ("pkg:clod/com.clodhub/translations", "0.13.0")])
        return calls, signed, result

    def test_fetched_packages_are_trusted_and_checked_but_not_signed_or_reviewed(self):
        calls, signed, (store, policy, refs, fetched, reviews) = self.store(FETCHED)
        self.assertEqual([args[0] for args in calls], ["pack", "fetch", "review"])
        self.assertEqual(calls[1], ["fetch", "fair-shuffle@0.11.0", "translations@0.13.0", "--store", str(store), "--from", "https://clodhub.com"])
        self.assertEqual(fetched, [{"name": item["name"], "version": item["version"], "digest": item["digest"]} for item in FETCHED["result"]])
        self.assertEqual(sorted(reviews), ["pkg:clod/com.clodhub/money@0.1.0"])
        self.assertEqual(signed, [("checked", "pkg:clod/com.clodhub/fair-shuffle"), ("checked", "pkg:clod/com.clodhub/translations"),
                                  ("release", "pkg:clod/com.clodhub/money"), ("guardian", "pkg:clod/com.clodhub/money")])
        document, level_n = json.loads(policy.read_text()), json.loads(T.LEVEL_N_POLICY.read_text())
        self.assertEqual(document["trustedExecution"], ["1" * 64, "2" * 64, "3" * 64])
        for role in ("release", "guardian"):
            self.assertEqual(len(document["keys"][role]), 1 + len(level_n["keys"][role]), role)
            self.assertEqual(document["keys"][role][1:], level_n["keys"][role], role)
        self.assertEqual(len(document["keys"]["owner"]), 1)

    def test_a_refused_fetch_or_a_package_without_its_attestations_fails_the_store(self):
        with self.assertRaises(T.Step) as caught:
            self.store({"ok": False, "error": {"code": "unknown-package", "path": "pkg:clod/com.clodhub/fair-shuffle@0.11.0"}})
        self.assertIn('clod fetch refused: {"code": "unknown-package"', str(caught.exception))
        unattested = json.loads(json.dumps(FETCHED))
        unattested["result"][1]["assets"] = ["release"]
        with self.assertRaises(T.Step) as caught:
            self.store(unattested)
        self.assertEqual(str(caught.exception), "fetched without its release and guardian attestations: pkg:clod/com.clodhub/translations@0.13.0")


class Cleaning(unittest.TestCase):
    """The agent's copy of the example content, and the folders a stopped shop keeps after its build and tests."""

    def app(self):
        app = temporary(self) / "app"
        (app / "examples" / "content" / "catalogue").mkdir(parents=True)
        (app / "examples" / "content" / "shop.json").write_text("{}")
        (app / "examples" / "content" / "catalogue" / "Example service 1.de.md").write_text(EXAMPLE_ITEM)
        return app

    def npm_ci(self, app):
        (app / "node_modules" / "next" / "dist" / "bin").mkdir(parents=True)
        (app / "node_modules" / "next" / "dist" / "bin" / "next").write_text("")
        (app / "node_modules" / ".bin").mkdir()
        (app / "node_modules" / ".bin" / "next").symlink_to("../next/dist/bin/next")

    def test_the_example_content_is_copied_into_content_once(self):
        app = self.app()
        self.assertEqual(T.copy_example_content(app), 2)
        self.assertEqual((app / "content" / "catalogue" / "Example service 1.de.md").read_text(), EXAMPLE_ITEM)
        self.assertTrue((app / "examples" / "content" / "shop.json").is_file())
        with self.assertRaises(T.Step) as caught:
            T.copy_example_content(app)
        self.assertIn("content/ exists before the agent copies", str(caught.exception))
        with self.assertRaises(T.Step) as caught:
            T.copy_example_content(temporary(self))
        self.assertIn("no examples/content", str(caught.exception))

    def test_the_example_images_are_copied_into_public_images_once(self):
        app = self.app()
        self.assertEqual(T.copy_example_images(app), 0, "no example images, nothing to copy")
        shutil.copytree(T.RECIPE / "implementation" / "public" / "images", app / "examples" / "public" / "images")
        images = sum(1 for path in (app / "examples" / "public" / "images").rglob("*.png"))
        self.assertEqual(T.copy_example_images(app), images)
        self.assertEqual((app / "public" / "images" / "example" / "hero.png").read_bytes(),
                         (app / "examples" / "public" / "images" / "example" / "hero.png").read_bytes())
        with self.assertRaises(T.Step) as caught:
            T.copy_example_images(app)
        self.assertIn("public/images/ exists before the agent copies", str(caught.exception))

    def built(self):
        """A shop after npm ci, npm run content and the build, with the records file its tests wrote, and the assembly that
        declares the recipe's folders."""
        app = self.app()
        T.copy_example_content(app)
        self.npm_ci(app)
        (app / ".next").mkdir()
        (app / ".next" / "BUILD_ID").write_text("build-1\n")
        (app / "src" / "generated").mkdir(parents=True)
        (app / "src" / "generated" / "catalogue.ts").write_text("export {};\n")
        (app / "data").mkdir()
        (app / "data" / "shop.ndjson").write_text("{}\n")
        (app / ".clod").mkdir()
        (app / ".clod" / "assembly.json").write_text(json.dumps({"format": 3, "mutableDirectories": [
            {"path": item["destination"], "purpose": item["purpose"], "owner": RECIPE_NAME} for item in DECLARED]}))
        return app

    def test_a_built_shop_keeps_its_folders_and_its_links_are_inside_them(self):
        app = self.built()
        result = T.kept_folders(app)
        self.assertEqual({name for name, present in result["present"].items() if present}, {"node_modules", ".next", "src/generated", "data"})
        self.assertEqual((result["linksInside"], result["linksOutside"]), ({"node_modules": 1}, 0))
        self.assertEqual(sorted(path.name for path in app.iterdir()), [".clod", ".next", "content", "data", "examples", "node_modules", "src"])

    def test_a_link_outside_the_declared_folders_or_a_build_folder_missing_fails(self):
        app = self.built()
        (app / "content" / "shop-link.json").symlink_to("/dev/null")
        with self.assertRaises(T.Step) as caught:
            T.kept_folders(app)
        self.assertEqual(str(caught.exception), "symbolic links outside the declared folders: content/shop-link.json")
        (app / "content" / "shop-link.json").unlink()
        shutil.rmtree(app / "src" / "generated")
        with self.assertRaises(T.Step) as caught:
            T.kept_folders(app)
        self.assertEqual(str(caught.exception), "not in place after the build: src/generated")


class Declared(unittest.TestCase):
    """The folders .clod/assembly.json records: the recipe's, and filesystem-objects' own when it fills the files slot."""

    def install(self, answer_set):
        app = temporary(self) / "app"
        app.mkdir()
        fake_install(app, definition_for(answer_set))
        return app

    def test_the_recipe_s_folders_and_filesystem_objects_own_when_it_keeps_the_files(self):
        recipe_only = T.declared_folders(self.install("shop-on-own-machine"))
        self.assertEqual(recipe_only, {item["destination"]: item["purpose"] for item in DECLARED})
        self.assertEqual(recipe_only["data"], "runtime")
        self.assertEqual({path for path, purpose in recipe_only.items() if purpose == "runtime"}, {"data"})
        with_files = T.declared_folders(self.install("members-and-mongodb-on-own-machine"))
        self.assertEqual(with_files, {**recipe_only, "components/files/data": "runtime"})

    def test_an_assembly_of_format_2_or_other_folders_fails(self):
        app = self.install("shop-on-own-machine")
        assembly = json.loads((app / ".clod" / "assembly.json").read_text())
        (app / ".clod" / "assembly.json").write_text(json.dumps({**assembly, "format": 2}))
        with self.assertRaises(T.Step) as caught:
            T.declared_folders(app)
        self.assertEqual(str(caught.exception), ".clod/assembly.json is format 2, not 3: the recipe declares no folders")
        (app / ".clod" / "assembly.json").write_text(json.dumps({**assembly, "mutableDirectories": assembly["mutableDirectories"][1:]}))
        with self.assertRaises(T.Step) as caught:
            T.declared_folders(app)
        self.assertIn(".clod/assembly.json records", str(caught.exception))


class Steps(unittest.TestCase):
    """run_design with clod, npm and next answering from scripts: which steps run in each mode, and what the summary says."""

    def setUp(self):
        self.work = temporary(self)
        no_processes_left(self)
        (self.work / "server.py").write_text(SERVER)
        self.store_step = {"step": "store", "shared": True, "ok": True, "seconds": 1.0, "result": {}}
        self.calls, self.commands, self.refusals = [], [], {}
        self.bind = "127.0.0.1"

    def options(self, **changes):
        import argparse
        return argparse.Namespace(**{"env": {}, "mongod": None, "port": T.free_port(), "verify": True, "build_check": False, "keep": False, **changes})

    def clod(self, args, work, name, timeout=1800):
        command = args[0]
        self.calls.append(command)
        if command in self.refusals:
            return self.refusals[command]
        if command == "questions":
            return {"ok": True, "result": {"questions": [1, 2], "toAsk": [], "followUps": []}}
        if command == "design":
            self.answered = json.loads(Path(args[args.index("--answers") + 1]).read_text())
            definition = definition_for(self.answer_set, self.answered)
            Path(args[args.index("--out") + 1]).write_text(json.dumps(definition))
            return {"ok": True, "result": {"components": len(definition["components"]), "digest": "d" * 64}}
        if command == "resolve":
            Path(args[args.index("--out") + 1]).write_text(json.dumps({"packages": [{"name": RECIPE_NAME, "digest": RECIPE_DIGEST}]}))
            return {"ok": True, "result": {}}
        if command == "install":
            target = Path(args[args.index("--target") + 1])
            fake_install(target, json.loads((target.parent / "definition.json").read_text()))
            return {"ok": True, "result": {}}
        if command == "verify":
            return {"ok": True, "result": {"suites": [{"id": "web", "scope": "required-local", "status": "passed"}], "summary": {"required-local": "passed"}}}
        raise AssertionError(f"unexpected clod {command}")

    def checked(self, argv, log, what, cwd=None, env=None, timeout=900):
        self.commands.append(" ".join(argv))
        if argv[:2] == ["npm", "ci"]:
            (Path(cwd) / "node_modules" / ".bin").mkdir(parents=True)
            (Path(cwd) / "node_modules" / ".bin" / "next").symlink_to("../next/dist/bin/next")
        if argv[:3] == ["npm", "run", "content"]:
            (Path(cwd) / "src" / "generated").mkdir(parents=True, exist_ok=True)
            (Path(cwd) / "src" / "generated" / "catalogue.ts").write_text("export {};\n")
        if argv[:3] == ["npm", "run", "build"]:
            self.build_env = env
            (Path(cwd) / ".next").mkdir(exist_ok=True)
            (Path(cwd) / ".next" / "BUILD_ID").write_text("build-1\n")

    def design(self, answer_set, options):
        self.answer_set = answer_set
        original = T.Launched
        folder, test = self.work, self

        class Served(original):
            def __init__(self, argv, cwd, env, log):
                if [str(item) for item in argv[:4]] == ["npm", "start", "--", "--port"]:  # the shop, answered by a small server with /api/health
                    test.server_env = env
                    argv = [sys.executable, "-B", folder / "server.py", argv[4], "0", test.bind]
                super().__init__(argv, cwd, env, log)

        with mock.patch.object(T, "clod", self.clod), mock.patch.object(T, "checked", self.checked), mock.patch.object(T, "Launched", Served):
            return T.run_design(self.work, self.work / "store", self.work / "policy.json", RECIPE, answer_set, answers_of(answer_set),
                                self.store_step, options)

    def steps(self, summary):
        return [(step["step"], step["ok"]) for step in summary["steps"]]

    def test_a_shop_on_its_own_hardware_is_installed_built_served_at_its_address_and_tested(self):
        options = self.options()
        summary = self.design("shop-on-own-machine", options)
        self.assertTrue(summary["ok"], summary.get("error"))
        self.assertEqual(self.steps(summary), [("store", True), ("admission", True), ("questions", True), ("design", True), ("selections", True),
                                               ("install", True), ("stand-ins", True), ("declared", True), ("environment", True), ("verify", True),
                                               ("npm-ci", True), ("content", True), ("database", True), ("build", True), ("start", True), ("listener", True),
                                               ("e2e", True), ("stop", True), ("folders", True), ("reverify", True)])
        self.assertEqual(self.calls, ["questions", "design", "resolve", "install", "verify", "verify"])
        self.assertEqual(self.commands, ["npm ci", "npm run content", "npm run build"])
        self.assertEqual(self.answered["siteAddress"], f"http://localhost:{options.port}")
        self.assertEqual(summary["siteAddress"], {"design": f"http://localhost:{options.port}", "answered": "http://localhost:3000",
                                                  "replacedWith": f"http://localhost:{options.port}"})
        self.assertEqual((summary["mode"], summary["live"]), ("install-and-run", False))
        result = {step["step"]: step.get("result") for step in summary["steps"]}
        self.assertEqual([(item["file"], item["exit"], item["passed"]) for item in result["e2e"]["results"]], [("tests/gift-cards.e2e.test.ts", 0, 1)])
        self.assertEqual(result["start"]["health"], {"ok": True})
        self.assertEqual(result["listener"]["addresses"], ["127.0.0.1"])
        self.assertEqual(result["stop"], {f"{sys.executable} -B {self.work / 'server.py'} {options.port}": "stopped"})
        self.assertEqual(result["content"], {"copied": 2, "imagesCopied": 0, "currency": "EUR", "pricesRewritten": None, "shop": {"name": "Example Shop", "email": "hello@example.com", "phone": "", "address": None, "geo": None, "timeZone": "Europe/London"}, "markersRemoved": None, "built": None})
        self.assertEqual(result["declared"], {item["destination"]: item["purpose"] for item in DECLARED})
        self.assertEqual({name for name, present in result["folders"]["present"].items() if present}, {"node_modules", ".next", "src/generated"})
        self.assertEqual((result["folders"]["linksInside"], result["folders"]["linksOutside"]), ({"node_modules": 1}, 0))
        self.assertEqual((result["reverify"]["contentFiles"], result["reverify"]["kept"]),
                         (2, {"node_modules": True, ".next": True, "src/generated": True, "data": False}))
        self.assertEqual(sorted(path.name for path in Path(summary["app"]).iterdir()),
                         [".clod", ".next", "components", "content", "examples", "node_modules", "package-lock.json", "src", "tests"])
        self.assertEqual(result["environment"], {"set": ["ADMIN_PIN", "CALENDAR_FEED_TOKEN", "STAFF_PIN", "STAFF_SESSION_SECRET"], "given": []})
        self.assertEqual(self.server_env["CALENDAR_FEED_TOKEN"], self.build_env["CALENDAR_FEED_TOKEN"])
        self.assertRegex(self.server_env["ADMIN_PIN"], r"^[0-9a-f]{16}$")
        self.assertTrue(T.port_free(options.port))

    def test_a_shop_in_another_currency_gets_the_example_prices_in_it_before_the_content_is_checked(self):
        summary = self.design("home-visits", self.options(build_check=True))
        self.assertTrue(summary["ok"], summary.get("error"))
        result = {step["step"]: step.get("result") for step in summary["steps"]}
        self.assertEqual(result["content"], {"copied": 2, "imagesCopied": 0, "currency": "CHF", "pricesRewritten": {"files": 1, "prices": 3}, "built": None, "markersRemoved": None,
                                             "shop": {"name": "Example Shop", "email": "hello@example.com", "phone": "", "address": None,
                                                      "geo": {"lat": 47.3769, "lng": 8.5417}, "timeZone": "Europe/London"}})
        item = Path(summary["app"]) / "content" / "catalogue" / "Example category 1" / "Example service 1.de.md"
        self.assertEqual(item.read_text(), EXAMPLE_ITEM.replace(",00 €", ",00 CHF"))
        self.assertEqual((Path(summary["app"]) / "examples" / "content" / "catalogue" / "Example category 1" / "Example service 1.de.md").read_text(), EXAMPLE_ITEM)
        self.assertEqual(self.commands.index("npm run content") + 1, self.commands.index("npm run typecheck"))

    def test_a_shop_in_euros_keeps_the_example_prices(self):
        summary = self.design("shop-on-own-machine", self.options(build_check=True))
        result = {step["step"]: step.get("result") for step in summary["steps"]}
        self.assertEqual(result["content"], {"copied": 2, "imagesCopied": 0, "currency": "EUR", "pricesRewritten": None, "shop": {"name": "Example Shop", "email": "hello@example.com", "phone": "", "address": None, "geo": None, "timeZone": "Europe/London"}, "markersRemoved": None, "built": None})
        self.assertEqual((Path(summary["app"]) / "content" / "catalogue" / "Example category 1" / "Example service 1.de.md").read_text(), EXAMPLE_ITEM)

    def test_a_live_answer_set_stops_at_the_health_answer(self):
        options = self.options(env={"MONGODB_URI": "mongodb://127.0.0.1:1"})
        summary = self.design("spanish-on-netlify", options)
        self.assertTrue(summary["ok"], summary.get("error"))
        self.assertEqual(self.steps(summary)[-8:], [("database", True), ("build", True), ("start", True), ("listener", True), ("e2e", None),
                                                    ("stop", True), ("folders", True), ("reverify", True)])
        result = {step["step"]: step.get("result") for step in summary["steps"]}
        self.assertEqual(result["e2e"], "not run: live answer set")
        self.assertEqual(result["database"], {"records": "pkg:clod/com.clodhub/mongodb-records", "MONGODB_URI": "given"})
        self.assertEqual(summary["siteAddress"], {"design": "https://www.example-shop.es"})
        self.assertTrue(summary["live"])

    def test_a_shop_that_listens_on_every_interface_fails_at_the_listener_step_and_is_stopped(self):
        self.bind = "::"
        options = self.options()
        summary = self.design("shop-on-own-machine", options)
        self.assertFalse(summary["ok"])
        self.assertEqual(self.steps(summary)[-4:], [("build", True), ("start", True), ("listener", False), ("stop", True)])
        listener = next(step for step in summary["steps"] if step["step"] == "listener")
        self.assertIn(f"listens beyond this machine on port {options.port}: *", listener["error"])
        self.assertEqual([item["address"] for item in listener["result"]["listeners"]], ["*"])
        self.assertTrue(T.port_free(options.port))

    def test_a_design_in_mongodb_without_a_database_fails_before_the_server_starts(self):
        summary = self.design("members-and-mongodb-on-own-machine", self.options())
        self.assertFalse(summary["ok"])
        self.assertEqual(self.steps(summary)[-1], ("database", False))
        self.assertIn("set MONGODB_URI with --env, or give --mongod PATH", summary["error"])
        self.assertEqual(self.commands, ["npm ci", "npm run content"])

    @unittest.skipUnless(Path(MONGOD).is_file(), f"no mongod at {MONGOD}")
    def test_a_design_in_mongodb_gets_a_mongod_of_its_own_that_is_stopped_after(self):
        summary = self.design("members-and-mongodb-on-own-machine", self.options(mongod=MONGOD))
        self.assertTrue(summary["ok"], summary.get("error"))
        database = next(step for step in summary["steps"] if step["step"] == "database")["result"]
        self.assertEqual(database["records"], "pkg:clod/com.clodhub/mongodb-records")
        self.assertRegex(database["MONGODB_URI"], r"^mongodb://127\.0\.0\.1:\d+$")
        self.assertEqual(self.server_env["MONGODB_URI"], database["MONGODB_URI"])
        self.assertEqual(self.build_env["MONGODB_URI"], database["MONGODB_URI"])
        self.assertEqual(sorted(next(step for step in summary["steps"] if step["step"] == "stop")["result"].values()), ["stopped", "stopped"])
        self.assertTrue(T.port_free(int(database["MONGODB_URI"].rsplit(":", 1)[1])))
        self.assertTrue((self.work / "designs" / "members-and-mongodb-on-own-machine" / "mongodb").is_dir())
        T.release(self.work, summary, keep=False)
        self.assertFalse((self.work / "designs" / "members-and-mongodb-on-own-machine" / "mongodb").exists())

    def test_the_build_check_installs_and_builds_and_lists_the_stand_ins(self):
        summary = self.design("brochure-only", self.options(build_check=True))
        self.assertTrue(summary["ok"], summary.get("error"))
        self.assertEqual(self.steps(summary), [("store", True), ("admission", True), ("questions", True), ("design", True), ("selections", True),
                                               ("install", True), ("stand-ins", True), ("declared", True), ("environment", True), ("npm-ci", True),
                                               ("content", True), ("database", True), ("typecheck", True), ("build", True)])
        self.assertEqual(self.calls, ["questions", "design", "resolve", "install"])
        self.assertEqual(self.commands, ["npm ci", "npm run content", "npm run typecheck", "npm run build"])
        self.assertEqual(self.answered["siteAddress"], "http://localhost:3000")
        self.assertEqual(summary["siteAddress"], {"design": "http://localhost:3000"})
        stand_ins = {step["step"]: step.get("result") for step in summary["steps"]}["stand-ins"]
        self.assertEqual(stand_ins["standIns"], {"src/features/booking.ts": ["calendar", "reservations"], "src/features/gift-cards.ts": ["gift-cards"],
                                                 "src/features/member-pricing.ts": ["member-pricing"]})
        self.assertEqual(stand_ins["e2eTests"], [])
        self.assertEqual(summary["mode"], "build-check")

    def test_the_build_check_of_a_mongodb_design_without_a_database_builds_without_one(self):
        summary = self.design("members-and-mongodb-on-own-machine", self.options(build_check=True))
        self.assertTrue(summary["ok"], summary.get("error"))
        self.assertEqual(self.steps(summary)[-5:], [("npm-ci", True), ("content", True), ("database", None), ("typecheck", True), ("build", True)])
        self.assertEqual(summary["steps"][-3]["result"], "not run: no MONGODB_URI or --mongod: the build runs without a database")
        self.assertNotIn("MONGODB_URI", self.build_env)
        self.assertEqual(self.commands, ["npm ci", "npm run content", "npm run typecheck", "npm run build"])

    def test_a_refused_design_ends_the_answer_set(self):
        self.refusals["design"] = {"ok": False, "errors": [{"code": "unanswered", "path": "answers.hosting"}]}
        summary = self.design("shop-on-own-machine", self.options())
        self.assertEqual(self.calls, ["questions", "design"])
        self.assertFalse(summary["ok"])
        self.assertEqual(self.steps(summary), [("store", True), ("admission", True), ("questions", True), ("design", False)])
        self.assertEqual(summary["steps"][2]["result"], {"questions": 2, "toAsk": [], "followUps": []})
        self.assertEqual(summary["error"], 'design: clod design refused: [{"code": "unanswered", "path": "answers.hosting"}]')
        self.assertEqual(summary["app"], str(self.work / "designs" / "shop-on-own-machine" / "app"))

    def test_an_install_clod_refuses_is_reported_with_clod_s_error(self):
        self.refusals["install"] = {"ok": False, "error": {"code": "untrusted-package", "path": "guardian"}}
        summary = self.design("shop-on-own-machine", self.options())
        self.assertEqual(self.calls, ["questions", "design", "resolve", "install"])
        self.assertEqual(self.steps(summary)[-3:], [("design", True), ("selections", True), ("install", False)])
        self.assertEqual(summary["error"], 'install: clod install refused: {"code": "untrusted-package", "path": "guardian"}')

    def test_a_passing_design_releases_its_application_at_once_and_a_failing_one_keeps_it(self):
        passed = self.design("shop-on-own-machine", self.options())
        T.release(self.work, passed, keep=False)
        self.assertFalse(Path(passed["app"]).exists())
        self.assertTrue((self.work / "designs" / "shop-on-own-machine" / "answers.json").is_file())
        self.refusals["verify"] = {"ok": False, "error": {"code": "untrusted-package-execution", "path": "policy"}}
        failed = self.design("brochure-only", self.options())
        T.release(self.work, failed, keep=False)
        self.assertTrue(Path(failed["app"]).is_dir())
        self.assertEqual(failed["error"], 'verify: clod verify refused: {"code": "untrusted-package-execution", "path": "policy"}')


class Tidy(unittest.TestCase):
    def setUp(self):
        self.work = temporary(self)
        no_processes_left(self)
        for folder in ("store", "identities", "logs", "designs/a/app/node_modules", "designs/a/mongodb", "designs/b/app"):
            (self.work / folder).mkdir(parents=True)

    def summaries(self, a_ok, b_ok):
        return [{"answerSet": name, "ok": ok, "app": str(self.work / "designs" / name / "app")} for name, ok in (("a", a_ok), ("b", b_ok))]

    def test_a_passing_run_leaves_only_the_logs_and_the_answers(self):
        summaries = self.summaries(True, True)
        T.tidy(self.work, summaries, True, False)
        self.assertEqual([s["kept"] for s in summaries], [[str(self.work / "logs")]] * 2)
        self.assertFalse((self.work / "store").exists())
        self.assertFalse((self.work / "designs/a/mongodb").exists())
        self.assertTrue((self.work / "designs/a").is_dir())

    def test_a_failure_keeps_its_application_and_the_store(self):
        summaries = self.summaries(True, False)
        T.tidy(self.work, summaries, True, False)
        self.assertFalse((self.work / "designs/a/app").exists())
        self.assertEqual(summaries[1]["kept"], [str(self.work / "designs/b/app"), str(self.work / "store"), str(self.work / "identities"), str(self.work / "logs")])
        self.assertIn(str(self.work / "store"), summaries[0]["kept"])

    def test_keep_and_a_process_left_running_keep_everything(self):
        summaries = self.summaries(True, True)
        T.tidy(self.work, summaries, True, True)
        self.assertTrue((self.work / "designs/a/app/node_modules").is_dir())
        T.LEFT.append({"pgid": 1, "command": "next start", "reason": "not stopped"})
        summaries = self.summaries(True, True)
        T.tidy(self.work, summaries, True, False)
        self.assertTrue((self.work / "store").is_dir())
        self.assertEqual(summaries[0]["processesLeft"], [{"pgid": 1, "command": "next start", "reason": "not stopped"}])


@unittest.skipUnless((COMPONENTS / "booking-policy" / "component.json").is_file() and (COMPONENTS / "money" / "component.json").is_file(),
                     "booking-policy and money are not built")
class Store(unittest.TestCase):
    """The store step with the workspace's clod: pack, release, review (own and class suites), guardian statement."""

    @staticmethod
    def key(name):
        return f"pkg:clod/com.clodhub/{name}@{json.loads((COMPONENTS / name / 'component.json').read_text())['identity']['version']}"

    def setUp(self):
        self.work = temporary(self)
        no_processes_left(self)

    def test_packages_are_released_reviewed_and_signed(self):
        store, policy, refs, fetched, reviews = T.prepare_store(self.work, [COMPONENTS / "booking-policy", COMPONENTS / "money"])
        self.assertEqual(fetched, [])
        self.assertEqual(sorted(reviews), [self.key("booking-policy"), self.key("money")])
        for key, review in reviews.items():
            self.assertEqual((review["requiredLocal"], review["guardian"], review["attempts"]), ("passed", "signed", ["passed"]), key)
            self.assertEqual(set(review["suites"].values()), {"passed"})
            self.assertIn("web", review["suites"])
            self.assertTrue(any(name.startswith("class pkg:clod/com.clodhub/") for name in review["suites"]), review["suites"])
        from clod.trust import verify_package
        for ref in refs:
            verify_package(ref, store, policy)
        self.assertEqual(sorted(json.loads(policy.read_text())["trustedExecution"]), sorted(ref["digest"] for ref in refs))
        self.assertEqual(sorted(json.loads(policy.read_text())["keys"]), ["guardian", "owner", "release"])
        level_n = json.loads(T.LEVEL_N_POLICY.read_text())["keys"]
        self.assertEqual([json.loads(policy.read_text())["keys"][role][1:] for role in ("release", "guardian")], [level_n["release"], level_n["guardian"]])

    def test_a_package_whose_suite_fails_is_not_signed(self):
        broken = self.work / "sources" / "booking-policy"
        shutil.copytree(COMPONENTS / "booking-policy", broken, ignore=shutil.ignore_patterns(".git", "node_modules"))
        with open(broken / "tests" / "web.test.ts", "a") as tests:
            tests.write('\ntest("broken on purpose", () => { throw new Error("broken on purpose"); });\n')
        store, policy, refs, fetched, reviews = T.prepare_store(self.work, [broken])
        review = reviews[self.key("booking-policy")]
        self.assertEqual((review["requiredLocal"], review["guardian"], review["attempts"]), ("failed", "not signed", ["failed", "failed"]))
        self.assertEqual(review["suites"]["web"], "failed")
        self.assertFalse((store / "statements" / refs[0]["digest"] / "guardian.dsse.json").exists())
        self.assertTrue((store / "statements" / refs[0]["digest"] / "release.dsse.json").is_file())


if __name__ == "__main__":
    unittest.main()
