"""Verify retained states without replacing their earlier proof results."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time

T = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode")
X = T / "theme-final"
O = X / "supplement"
W = T / "foundations/final-theme050f-install"
apps = [
    ("forms", T / "foundations/proof-forms-theme050f/forms-app", W / "identities/policy.json"),
    ("files-kept", T / "foundations/proof-files-theme050f/files-app", W / "identities/policy.json"),
    ("files-back", T / "foundations/proof-files-theme050f/files-s3-app", W / "identities/policy.json"),
    ("mail", T / "foundations/proof-mail-theme050f/mail-app", W / "identities/policy.json"),
    ("icons", T / "foundations/proof-icons-theme050f/icons-app", W / "identities/policy.json"),
    ("accent", X / "final-theme050f/accent/app", X / "final-theme050f/accent/identities/policy.json"),
]
if len(sys.argv) > 1:
    app, policy, output = map(Path, sys.argv[1:])
    assembly = json.loads((app / ".clod/assembly.json").read_text())
    paths = [app / row["path"] for row in assembly["mutableDirectories"]]
    before = {str(p): p.stat().st_ino for p in paths if p.is_dir()}
    run = subprocess.run([sys.executable, "-B", "-m", "clod", "verify", str(app),
                          "--policy", str(policy), "--trusted", "--allow-network"],
                         capture_output=True, text=True)
    print(run.stdout, end="")
    print(run.stderr, end="", file=sys.stderr)
    report = json.loads(run.stdout)
    kept = all(p.is_dir() and p.stat().st_ino == inode for name, inode in before.items() for p in [Path(name)])
    result = report.get("result", {})
    ok = run.returncode == 0 and result.get("summary", {}).get("required-local") == "passed" and kept
    output.write_text(json.dumps({"time": time.time(), "app": str(app), "scope": "current retained state only",
                                 "ok": ok, "kept": kept, "folders": before, "report": report}, indent=2) + "\n")
    sys.exit(0 if ok else 1)

rows = []
for name, app, policy in apps:
    output, log = O / f"current-{name}.json", O / f"current-{name}.log"
    if output.exists():
        raise SystemExit(f"would overwrite {output}")
    env = {**os.environ, "TMPDIR": str(T / "generic-shop/tmp") + "/"}
    run = subprocess.run(["zsh", str(X / "frozen.sh"), str(log), sys.executable, "-B", __file__,
                          str(app), str(policy), str(output)], env=env)
    rows.append({"name": name, "app": str(app), "exit": run.returncode, "result": str(output), "log": str(log)})
    (O / "current-checks.json").write_text(json.dumps(rows, indent=2) + "\n")
    print(name, run.returncode, flush=True)
sys.exit(1 if any(row["exit"] for row in rows) else 0)
