#!/usr/bin/env python3.12
"""Fills the generated parts of INSTRUCTIONS.md between their markers:
- `questions`: what each answer changes, from recipe.json (effects and includedWhen) and the scale bands;
- `deploy`: authoring/instructions/deploy.md, one heading level down;
- `install`: authoring/instructions/install.md.

Run after authoring/make_recipe.py. Usage: python3.12 -B authoring/write_instructions.py [--check]
--check fails when INSTRUCTIONS.md is not what this script would write.
"""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent
PARTS = ROOT / "authoring" / "instructions"
# Answers the agent writes into the shop's content files instead of settings.
CONTENT = {"shopName", "contactEmail", "phone", "address", "position", "timeZone"}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def names(condition):
    return set(re.findall(r"[A-Za-z_][A-Za-z0-9_]*", condition or ""))


def form(value):
    if value == "$answer":
        return "the answer"
    if isinstance(value, dict) and "map" in value:
        return "the answer, mapped (" + ", ".join(f"{k} to {v}" for k, v in list(value["map"].items())[:3]) + ", ...)"
    if isinstance(value, dict) and "ref" in value:
        return "the secret reference"
    return f"`{json.dumps(value)}`"


def questions_part(recipe):
    slots = {c["id"]: c["includedWhen"] for c in recipe["components"]}
    jobs = {}
    for job in recipe["jobs"]:
        for key in names(job.get("overrideQuestion")):
            jobs.setdefault(key, []).append(job["id"])
        for candidate in job["candidates"]:
            for key in names(candidate.get("includedWhen")):
                jobs.setdefault(key, []).append(job["id"])
    lines = ["### What each answer changes", "",
             "| Answer | Asked | Components it brings in | Settings it sets |", "|---|---|---|---|"]
    for q in recipe["questions"]:
        included = sorted(slot for slot, condition in slots.items() if q["id"] in names(condition))
        chosen = sorted(set(jobs.get(q["id"], [])))
        if q["id"] == recipe["scale"]["question"]:
            chosen = sorted(job["id"] for job in recipe["jobs"])
        components = ", ".join(f"`{slot}`" for slot in included)
        if chosen:
            components = (components + "; " if components else "") + "chooses the candidate in the " + ", ".join(f"`{job}`" for job in chosen) + \
                (" jobs" if len(chosen) > 1 else " job")
        sets = [f"`{target}` to {form(value)}" for effect in q.get("effects", []) for target, value in effect.get("sets", {}).items()]
        if not sets:
            sets = ["none: the agent writes it into `content/shop.json` (part 1)" if q["id"] in CONTENT else "none"]
        asked = q["ask"] + (f", when `{q['askWhen']}`" if q.get("askWhen") else "")
        lines.append(f"| `{q['id']}` | {asked} | {components or 'none'} | {'; '.join(sets)} |")
    lines += ["", "A slot is in the design only through its `includedWhen`:", ""]
    for slot, condition in slots.items():
        if condition:
            lines.append(f"- `{slot}`: `{condition}`")
    lines += ["", "### Scale", "",
              "The `scale` answer picks a band; each job then takes the lowest-cost candidate whose declared limits cover the band "
              "(a limit a profile does not declare counts as no limit). Records kept in a file (memory-records) cover the small band only.", "",
              "| Band | People at once | Requests a day | Stored MB |", "|---|---|---|---|"]
    for band in recipe["scale"]["bands"]:
        load = band["load"]
        lines.append(f"| {band['label']} | {load['concurrentPeople']:,} | {load['requestsPerDay']:,} | {load['storedMegabytes']:,} |")
    return "\n".join(lines)


def demoted(text):
    """A part file's own headings, one level down, without its title."""
    out = []
    for line in text.splitlines():
        if line.startswith("# "):
            continue
        out.append("#" + line if line.startswith("#") else line)
    return "\n".join(out).strip("\n")


def filled(document, marker, body):
    pattern = re.compile(rf"<!-- {marker} -->\n.*?<!-- /{marker} -->", re.S)
    if not pattern.search(document):
        raise SystemExit(f"INSTRUCTIONS.md has no <!-- {marker} --> markers")
    return pattern.sub(lambda _: f"<!-- {marker} -->\n{body}\n<!-- /{marker} -->", document)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true")
    arguments = parser.parse_args()
    path = ROOT / "INSTRUCTIONS.md"
    before = path.read_text(encoding="utf-8")
    after = filled(before, "questions", questions_part(read(ROOT / "recipe.json")))
    after = filled(after, "deploy", demoted((PARTS / "deploy.md").read_text(encoding="utf-8")))
    after = filled(after, "install", (PARTS / "install.md").read_text(encoding="utf-8").strip("\n"))
    if "\u2014" in after:
        raise SystemExit("INSTRUCTIONS.md would contain an em dash")
    if arguments.check:
        if after != before:
            print("INSTRUCTIONS.md is out of date: run authoring/write_instructions.py")
            return 1
        print("INSTRUCTIONS.md is up to date")
        return 0
    path.write_text(after, encoding="utf-8")
    print(f"INSTRUCTIONS.md: {len(after.splitlines())} lines")
    return 0


if __name__ == "__main__":
    sys.exit(main())
