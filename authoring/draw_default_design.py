#!/usr/bin/env python3.12
"""Draws the Web Shop design for the default answers: page/diagram.{svg,png} (every slot by name, grouped, with the
connections between components) and page/diagram-full.svg (clod's diagram generator: every port and setting).

The design comes from clod's evaluator applied to recipe.json `tests.defaultAnswers`; this script only draws it.
Needs graphviz `dot` on the path. Usage: python3.12 -B authoring/draw_default_design.py
"""
import copy
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
WORKSPACE = ROOT.parent.parent
COMPONENTS = WORKSPACE / "components"
sys.path.insert(0, os.environ.get("CLOD_CHECKOUT") or str(WORKSPACE / "clod"))
from clod import recipe as evaluator  # noqa: E402
from clod.diagram import generate as diagram  # noqa: E402
from clod.model import short_name  # noqa: E402

GROUPS = [
    ("Site", ["site-host", "site-theme", "icons", "forms", "site-metadata", "translations", "cookie-consent", "staff-access"]),
    ("Catalogue", ["shop-catalogue", "money", "basket"]),
    ("Booking", ["opening-hours", "appointment-slots", "booking-policy", "reservations", "home-visits", "calendar"]),
    ("Selling", ["payments", "mail", "gift-cards", "voucher-codes", "fair-shuffle", "email-verification", "promotions", "member-pricing"]),
    ("Records and files", ["records", "files"]),
]
BACKGROUND, TEXT, MUTED = "#101722", "#e8eef7", "#9fb0c6"
CONDITIONS = {"home-visits": "with home visits", "member-pricing": "with member prices", "files": "with files"}


def read(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def evaluated():
    recipe = read(ROOT / "recipe.json")
    world = evaluator.World.from_directories(ROOT, COMPONENTS)
    result = evaluator.evaluate(world, recipe["tests"]["defaultAnswers"])
    if not result["ok"]:
        raise SystemExit(f"the default answers do not evaluate: {result['errors']}")
    return recipe, result["design"]


def drawing(design):
    definitions, instances = [], []
    for component in design["components"]:
        visual = read(COMPONENTS / short_name(component["name"]) / "visual" / "definition.json")
        definitions.append(visual)
        instances.append({"id": component["id"], "name": f"{component['id']}: {visual['name']}", "definition": visual["id"],
                          "configuration": component["configuration"]})
    own = read(ROOT / "visual" / "definition.json")
    definitions.append(own)
    instances.append({"id": "application", "name": design["title"], "definition": own["id"], "configuration": design["configuration"]})
    return {"schemaVersion": 1, "id": "webshop-default", "title": "Web Shop: default answers", "status": "example", "view": "application",
            "definitions": definitions, "instances": instances, "connections": design["design"]["connections"]}


def publishable(text):
    """The catalogue refuses an SVG with a DOCTYPE line."""
    return re.sub(r"<!DOCTYPE[^>]*>\s*", "", text)


def overview(design, version, count):
    chosen = {c["id"]: short_name(c["name"]) for c in design["components"]}
    lines = [
        "digraph recipe {",
        f'  graph [rankdir=LR, bgcolor="{BACKGROUND}", fontname="Helvetica", fontcolor="{TEXT}", compound=true, nodesep=0.18, ranksep=0.7, pad=0.4, '
        f'labelloc=t, fontsize=26, label=<<b>Web Shop {version}: the {count} slots of the recipe</b><br/>'
        f'<font point-size="15" color="{MUTED}">Each box is one slot and the component that fills it under the default answers. An arrow runs from the component that provides an interface to the one that uses it.</font>>];',
        f'  node [shape=box, style="rounded,filled", fontname="Helvetica", fontsize=15, fontcolor="{TEXT}", fillcolor="#1d2a3d", color="#5b7aa3", penwidth=1.3, margin="0.18,0.08", height=0.42];',
        '  edge [color="#62c6f2", arrowsize=0.7, penwidth=1.1];',
        f'  application [label=<<b>Storefront (application-specific component)</b><br/><font point-size="13" color="{MUTED}">pages, routes, emails, texts in four languages,<br/>example content, stand-ins and end-to-end tests</font>>, '
        'fillcolor="#3b2a5c", color="#9a7ed1", penwidth=1.8, margin="0.3,0.15"];',
    ]
    for index, (name, slots) in enumerate(GROUPS):
        lines.append(f"  subgraph cluster_{index} {{")
        lines.append(f'    label=<<b>{name} ({len(slots)})</b>>; fontsize=17; fontcolor="{TEXT}"; style="rounded"; color="#5b7aa3"; penwidth=1.5;')
        for slot in slots:
            if slot in chosen:
                below = chosen[slot] if chosen[slot] != slot else ""
                label = f'<{slot}<br/><font point-size="11" color="{MUTED}">{below}</font>>' if below else f'"{slot}"'
                lines.append(f'    "{slot}" [label={label}];')
            else:
                lines.append(f'    "{slot}" [style="rounded,filled,dashed", label=<{slot}<br/><font point-size="11" color="{MUTED}">only {CONDITIONS.get(slot, "for some answers")}</font>>];')
        lines.append("  }")
    for index, (_, slots) in enumerate(GROUPS):
        lines.append(f'  application -> "{slots[0]}" [lhead=cluster_{index}, color="#9a7ed1", style=dashed, dir=back];')
    seen = set()
    for connection in design["design"]["connections"]:
        pair = (connection["source"]["instance"], connection["target"]["instance"])
        if "application" in pair or pair in seen:
            continue
        seen.add(pair)
        lines.append(f'  "{pair[0]}" -> "{pair[1]}";')
    lines.append("}")
    return "\n".join(lines) + "\n"


def main():
    recipe, design = evaluated()
    slots = [component["id"] for component in recipe["components"]]
    grouped = [slot for _, members in GROUPS for slot in members]
    if sorted(grouped) != sorted(slots):
        raise SystemExit(f"GROUPS and recipe.json slots differ: {sorted(set(grouped) ^ set(slots))}")
    page = ROOT / "page"
    page.mkdir(exist_ok=True)
    out = ROOT / "authoring" / "designs"
    out.mkdir(parents=True, exist_ok=True)
    full = drawing(design)
    diagram.validate_design(copy.deepcopy(full))
    (out / "default.json").write_text(json.dumps(full, indent=2) + "\n", encoding="utf-8")
    svg = diagram.run_renderer(diagram.resolve_dot(), "svg", diagram.to_dot(copy.deepcopy(full))).decode()
    (page / "diagram-full.svg").write_text(publishable(svg), encoding="utf-8")
    source = overview(design, recipe["version"], len(slots))
    svg = subprocess.run(["dot", "-Tsvg"], input=source.encode(), capture_output=True, check=True).stdout.decode()
    (page / "diagram.svg").write_text(publishable(svg), encoding="utf-8")
    (page / "diagram.png").write_bytes(subprocess.run(["dot", "-Tpng", "-Gdpi=110"], input=source.encode(), capture_output=True, check=True).stdout)
    print(f"page/diagram.svg, page/diagram.png and page/diagram-full.svg: {len(design['components'])} components, "
          f"{len(design['design']['connections'])} connections under the default answers")
    return 0


if __name__ == "__main__":
    sys.exit(main())
