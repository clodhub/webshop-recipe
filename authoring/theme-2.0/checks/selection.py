"""Runs examples/recipe-selection.json's fragments through clod's evaluator (World, select, settings) and compares the outcomes.
The fit check is left out: theme-class 2.0.0 is a draft, so no package carries its descriptor yet. Reads only; prints a line per
outcome and exits with 1 when any differs."""
import json
from pathlib import Path
import sys

DRAFTS = Path(__file__).resolve().parents[1]
ROOT = DRAFTS.parents[3]
sys.path.insert(0, str(ROOT / "clod"))
import clod.recipe as R  # noqa: E402

R._fit = lambda *args, **kwargs: []
SELECTION = json.loads((DRAFTS / "examples" / "recipe-selection.json").read_text())
SCALE = {"question": "scale", "bands": [{"id": "small", "label": "small", "load": {"concurrentPeople": 20, "requestsPerDay": 5000, "storedMegabytes": 100}}]}
SCALE_QUESTION = {"id": "scale", "ask": "default", "question": "How busy?", "type": "choice", "options": ["small"], "default": "small", "effects": []}


class Package:
    def __init__(self, name, version, collect):
        self.name, self.version = name, version
        self.manifest = {"identity": {"name": name, "version": version}, "collect": collect, "requires": [], "provides": [], "files": []}
        self.suitability = SELECTION["suitability"]


def setting(sid, grammar=None, kind="string", default=None):
    item = {"id": sid, "type": kind, "required": False, "secret": False, "grammar": grammar or kind}
    if default is not None:
        item["default"] = default
    return item


THEME_COLLECT = [setting("primaryColour", "label", default="none")]
BACKGROUND_COLLECT = [setting("style", "slug", default="rising"), setting("density", kind="integer", default=100), setting("speed", kind="integer", default=100)]


def world(fragment, substitutes=None):
    recipe = {"format": 3, "name": "pkg:clod/com.clodhub/example", "version": "1.0.0", "title": "Example", "scale": SCALE,
              "questions": fragment["questions"] + [SCALE_QUESTION], "components": [], "jobs": fragment["jobs"], "connections": []}
    packages = {}
    extra_questions = []
    for slot in fragment["components"]:
        recipe["components"].append(slot)
        collect = BACKGROUND_COLLECT if slot["class"]["name"].endswith("/animated-background-class") else THEME_COLLECT
        packages[(slot["preferred"]["name"], slot["preferred"]["version"])] = Package(slot["preferred"]["name"], slot["preferred"]["version"], collect)
    for job in fragment["jobs"]:
        for candidate in job["candidates"]:
            packages[(candidate["component"], candidate["version"])] = Package(candidate["component"], candidate["version"], THEME_COLLECT)
    for slot, (name, version) in (substitutes or {}).items():
        packages[(name, version)] = Package(name, version, THEME_COLLECT)
    # Effects that name slots outside the fragment (card-graphics, application) are dropped here; they are the recipe's own.
    known = {slot["id"] for slot in recipe["components"]}
    for q in recipe["questions"]:
        for effect in q.get("effects", []):
            effect["sets"] = {k: v for k, v in effect["sets"].items() if k.split(".")[0] in known}
    application = {"identity": {"name": "pkg:clod/com.clodhub/example", "version": "1.0.0"}, "collect": [], "requires": [], "provides": [], "files": []}
    return R.World(recipe, application, packages, substitutes), extra_questions


failures = 0
for outcome in SELECTION["outcomes"]:
    fragment = json.loads(json.dumps(SELECTION[outcome["recipe"]]))
    substitutes = {slot: tuple(ref.rsplit("@", 1)) for slot, ref in outcome.get("substitute", {}).items()}
    w, _ = world(fragment, substitutes)
    evaluation = R._Evaluation(w, dict(outcome["answers"]), None)
    for q in w.recipe["questions"]:
        evaluation.resolve(q["id"])
    evaluation.targets = {"web"}
    evaluation.order = [c["id"] for c in w.recipe["components"]] + [R.APPLICATION]
    selections, writes = evaluation.select(set(evaluation.order))
    settings = evaluation.settings(set(evaluation.order), writes)
    got = {job: {k: v for k, v in s.items() if k in ("component", "version", "profile", "reason")} for job, s in selections.items()}
    want = outcome["selections"]
    match = all(all(got.get(job, {}).get(k) == v for k, v in w_sel.items()) for job, w_sel in want.items()) and set(got) == set(want)
    settings_match = all(settings.get(slot, {}).get(k) == v for slot, values in outcome["settings"].items() for k, v in values.items())
    if evaluation.errors or not match or not settings_match:
        failures += 1
    print(json.dumps({"recipe": outcome["recipe"], "answers": outcome["answers"], "substitute": outcome.get("substitute"), "selections": selections,
                      "settings": {slot: settings[slot] for slot in outcome["settings"]}, "errors": evaluation.errors,
                      "matches": match and settings_match}))
print("all outcomes match" if failures == 0 else f"{failures} outcomes differ")
sys.exit(1 if failures else 0)
