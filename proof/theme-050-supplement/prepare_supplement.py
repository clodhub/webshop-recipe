"""Prepare local proof scripts without changing the original reports or packages."""
from pathlib import Path
import ast

T = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode")
X = T / "theme-final"
out = X / "supplement"
out.mkdir(exist_ok=True)
source = T / "foundations/declared"
text = (source / "prove_substitution.py").read_text()
text = text.replace('self.steps, self.running = [], []', 'self.steps, self.running, self.to_verify = [], [], []')
text = text.replace('self.running.append(launched)', 'self.running.append(launched)\n        self.to_verify.append(app)')
text = text.replace('        return "stopped"', '''        pending, self.to_verify = self.to_verify, []
        for app in pending:
            label = f"after-tests-{len(self.steps)}"
            self.step(f"verify after tests: {app.name}", lambda: self.verified(app, label))
        return "stopped"''')
text = "\n".join(line for line in text.splitlines() if not ('proof.step("clod verify' in line)) + "\n"
text = text.replace('lambda: add_package(proof, identities, COMPONENTS / "postmark-mail")',
                    'lambda: reuse_package(proof, "postmark-mail")')
text = text.replace('pack postmark-mail into the store, signed and reviewed',
                    'reuse the signed and reviewed postmark-mail archive')
marker = '        attempts = []\n        for attempt in (1, 2):\n            report = self.clod(["verify"'
replacement = '''        declared = T.load(app / ".clod" / "assembly.json")["mutableDirectories"]
        kept = {item["path"]: (app / item["path"]).stat().st_ino for item in declared if (app / item["path"]).is_dir()}
        attempts = []
        for attempt in (1, 2):
            report = self.clod(["verify"'''
assert text.count(marker) == 1
text = text.replace(marker, replacement)
marker = '            if report["summary"]["required-local"] == "passed":\n'
replacement = '''            if any(not (app / path).is_dir() or (app / path).stat().st_ino != inode for path, inode in kept.items()):
                raise T.Step("verification changed or removed a retained declared folder")
            if report["summary"]["required-local"] == "passed":
'''
assert text.count(marker) == 1
text = text.replace(marker, replacement)
at = text.index("def add_package(")
text = text[:at] + '''def reuse_package(proof, name):
    entries = T.load(proof.store / "catalogue.json")["entries"]
    reference = next(item for item in entries if item["name"].endswith("/" + name))
    expected = proof.binds[reference["name"]]
    archive = proof.store / "objects" / (expected + ".tar")
    if reference["digest"] != expected or hashlib.sha256(archive.read_bytes()).hexdigest() != expected:
        raise T.Step(f"existing package does not match {name}={expected}")
    return {"reused": reference, "packed": False, "reviewed": False}


''' + text[at:]
ast.parse(text)
(out / "prove_substitution.py").write_text(text)
for name in ("qr-check.mjs", "no-egress.mjs", "guard-spy.mjs", "guard-test.mjs", "loopback-s3.mjs"):
    (out / name).write_bytes((source / name).read_bytes())
for name in ("final-all.sh", "final-runs-theme.sh"):
    path = X / name
    content = path.read_text()
    content = content.replace("set -u\n", "set -euo pipefail\n").replace("set -eu\n", "set -euo pipefail\n")
    if name == "final-runs-theme.sh":
        content = content.replace("$D/prove_substitution.py", "$T/theme-final/supplement/prove_substitution.py")
    path.write_text(content)
print(out)
