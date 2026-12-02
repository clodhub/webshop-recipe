#!/usr/bin/env python3.12
"""Rename site-theme's colour names in the storefront to theme 2.0.0's, by the table in authoring/theme-2.0/README.md, section 2.2:
Tailwind classes (`bg-shop-accent` to `bg-action-primary`, `text-shop-text-soft` to `text-text-secondary`, with any variant and
opacity) and CSS variables (`--colour-accent` to `--colour-action-primary`, also `-rgb`; `--colour-scheme` to `--scheme`).
Running it again changes nothing, so pages added meanwhile can be renamed at merge time.

Usage: python3.12 -B recipes/webshop/authoring/rename_theme_classes.py [--check] [PATH ...]

PATHs default to the storefront's sources: implementation/src, implementation/tailwind.config.ts and stand-ins/. Every .ts, .tsx,
.css, .mjs and .md file below them is read. --check changes nothing and fails when a file would change.
"""
import argparse
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
RECIPE = Path(__file__).resolve().parent.parent
DEFAULT = [RECIPE / "implementation" / "src", RECIPE / "implementation" / "tailwind.config.ts", RECIPE / "stand-ins"]
SUFFIXES = {".ts", ".tsx", ".css", ".mjs", ".md"}
# site-theme's colour name -> theme 2.0.0's path below colour, as Tailwind names it (README 2.2).
COLOURS = {
    "background": "surface-base", "surface": "surface-default", "raised": "surface-raised",
    "text-soft": "text-secondary", "text": "text-primary", "muted": "text-muted",
    "accent-light": "action-primary-hover", "accent-dark": "action-primary-pressed", "on-accent": "action-on-primary",
    "border-accent": "action-primary", "accent": "action-primary", "border": "border-default",
    "success": "status-success", "error": "status-error", "warning": "status-warning", "info": "status-info",
}
# Longest names first, so text-soft is not read as text.
NAMES = "|".join(sorted(map(re.escape, COLOURS), key=len, reverse=True))
CLASS = re.compile(rf"(?<![A-Za-z0-9_])((?:[a-z][a-z0-9-]*:)*!?-?[a-z]+(?:-[a-z]+)*?)-shop-({NAMES})(?![A-Za-z0-9_-])")
VARIABLE = re.compile(rf"--colour-({NAMES})(-rgb)?(?![A-Za-z0-9_-])")


def rename(text):
    text = CLASS.sub(lambda m: f"{m.group(1)}-{COLOURS[m.group(2)]}", text)
    text = VARIABLE.sub(lambda m: f"--colour-{COLOURS[m.group(1)]}{m.group(2) or ''}", text)
    return text.replace("--colour-scheme", "--scheme")


def files(paths):
    for path in paths:
        if path.is_file():
            yield path
        elif path.is_dir():
            yield from (item for item in sorted(path.rglob("*")) if item.is_file() and item.suffix in SUFFIXES
                        and "node_modules" not in item.parts and "generated" not in item.parts)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("paths", nargs="*", type=Path)
    parser.add_argument("--check", action="store_true")
    arguments = parser.parse_args()
    changed = []
    for path in files([path.resolve() for path in arguments.paths] or DEFAULT):
        text = path.read_text(encoding="utf-8")
        new = rename(text)
        if new != text:
            changed.append(path)
            if not arguments.check:
                path.write_text(new, encoding="utf-8")
    for path in changed:
        print(("would rename in " if arguments.check else "renamed in ") + str(path.relative_to(RECIPE) if path.is_relative_to(RECIPE) else path))
    print(f"{len(changed)} files {'to change' if arguments.check else 'changed'}")
    return 1 if arguments.check and changed else 0


if __name__ == "__main__":
    sys.exit(main())
