"""Reconstruct missing stages from existing signed packages, subject to unchanged space requirements."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time

T = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode")
X = T / "theme-final"
O = X / "supplement"
R = T / "webshop-theme-rehearsal"
W = T / "foundations/final-theme050f-install"
recipe = "31d09077c2399e6bb9b683e27341ca9ec8022db7178f7b440b02601314cc210e"
entries = json.loads((W / "store/catalogue.json").read_text())["entries"]
assert next(e["digest"] for e in entries if e["name"].endswith("/webshop-recipe")) == recipe
for entry in entries:
    with (W / "store/objects" / (entry["digest"] + ".tar")).open("rb") as stream:
        assert hashlib.file_digest(stream, "sha256").hexdigest() == entry["digest"]
binds = [arg for e in entries for arg in ("--bind", e["name"] + "=" + e["digest"])]
free = os.statvfs(T).f_bavail * os.statvfs(T).f_frsize
required, margin = 16111931392, 10737418240
plan = {"time": time.time(), "recipe": recipe, "store": str(W / "store"), "free": free,
        "lastRequired": required, "margin": margin, "packages": entries,
        "reconstruction": ["forms", "files", "kept", "mail", "icons"],
        "reason": "Earlier initial and updated states lack post-test verification; current-state checks cannot establish them."}
if free < required + margin:
    plan["status"] = "blocked-insufficient-space"
    (O / "reconstruction.json").write_text(json.dumps(plan, indent=2) + "\n")
    print(f"Reconstruction blocked: {free} free, last check needs {required + margin}.")
    sys.exit(1)
plan["status"] = "running"
(O / "reconstruction.json").write_text(json.dumps(plan, indent=2) + "\n")
common = ["--store", str(W / "store"), "--policy", str(W / "identities/policy.json"),
          "--owner-key", str(W / "identities/owner.pem"), "--port", "3311",
          "--workspace", str(R), "--recipe", str(R / "recipes/webshop"), *binds]
for name in plan["reconstruction"]:
    work = O / f"proof-{name}"
    extra = []
    if name == "mail":
        extra = ["--identities", str(W / "identities")]
    if name == "kept":
        first = O / "proof-files"
        extra = ["--app", str(first / "files-app"), "--answers", str(first / "files-answers.json"),
                 "--exported", str(first / "files-1.ndjson")]
    run = subprocess.run(["zsh", str(X / "frozen.sh"), str(O / f"rerun-{name}.log"),
                          sys.executable, "-B", str(O / "prove_substitution.py"), name,
                          "--work", str(work), *common, *extra],
                         env={**os.environ, "TMPDIR": str(T / "generic-shop/tmp") + "/"})
    if run.returncode:
        raise SystemExit(run.returncode)
