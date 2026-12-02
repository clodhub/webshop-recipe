Needs Python 3.12, Node 26.5 and git. clod is the installer: `git clone https://github.com/clodhub/clod`, then define the command for this shell (bash or zsh):

```
CLOD="$PWD/clod"
clod() { PYTHONPATH="$CLOD" python3 -B -m clod "$@"; }
```

STORE, POLICY and APP below are absolute paths of your choosing: STORE a folder for downloaded packages, POLICY the owner's policy file, APP the application folder `clod install` creates (it must not exist yet). `<version>` is the recipe version the catalogue lists (this file belongs to 0.4.0).

1. Fetch the recipe and every component it names, with their release and guardian attestations:
   ```
   clod fetch webshop-recipe@<version> --with-dependencies --store STORE
   ```
2. Read the questions (id, wording, type, options or range, default, askWhen):
   ```
   clod questions webshop-recipe@<version> --store STORE --answers PARTIAL
   ```
   PARTIAL holds the answers the request settles. Ask everything in `toAsk` in one round, with the follow-ups as conditional questions (part 1).
3. Write `answers.json`, an object from question id to answer, for example:
   ```
   {"shopName": "Example Shop", "languages": ["en", "es"], "currency": "EUR", "booking": true, "scale": "small",
    "hosting": "own-hardware", "live": false, "contactEmail": "hello@example.com", "address": "Calle Ejemplo 1, 28001 Madrid",
    "timeZone": "Europe/Madrid"}
   ```
   Unanswered questions take their defaults; `shopName` and `hosting` have none and must be answered. A secret reference question is asked only when its condition holds; answer it with a name in your secret store, never the secret.
4. Evaluate the design, and check this machine's tools for it:
   ```
   clod design webshop-recipe@<version> --store STORE --answers answers.json --out definition.json
   clod doctor webshop-recipe@<version> --store STORE --answers answers.json
   ```
   A refusal lists each error as `{code, path}`; fix the answer and run it again. `uncovered` on the records job means the scale is too large for records kept in a file: answer `database` with `mongodb`.
5. Lock the exact packages:
   ```
   clod resolve definition.json --catalogue STORE/catalogue.json --out lock.json
   ```
6. Make the owner's policy (once). It names whose signatures clod accepts: Level N's release and guardian keys, which sign every published package, and the owner's own key. For trying the recipe, make a disposable owner key:
   ```
   PYTHONPATH="$CLOD" python3 -B -m clod.test_identities "$PWD/identities"
   curl -fsSL https://clodhub.com/policy/levelnpolicy.json -o levelnpolicy.json
   python3 - <<'POLICY'
   import json
   level_n = json.load(open("levelnpolicy.json"))
   mine = json.load(open("identities/policy.json"))
   policy = {"format": 1, "keys": {"release": level_n["keys"]["release"], "guardian": level_n["keys"]["guardian"], "owner": mine["keys"]["owner"]}, "trustedExecution": sorted(x["digest"] for x in json.load(open("lock.json"))["packages"])}
   json.dump(policy, open("policy.json", "w"), indent=2)
   POLICY
   ```
   Keep `identities/owner.pem` (it approves updates), delete the other two private keys, and keep the folder outside STORE and APP. POLICY is the resulting `policy.json`; its `trustedExecution` lists every package in `lock.json`, whose checks `clod verify --trusted` may run.
7. Install:
   ```
   clod install definition.json --lock lock.json --store STORE --policy POLICY --target APP
   ```
   clod checks every package's signatures against POLICY, places the files, renders each setting into the files that name it, installs either each feature's adapter or its stand-in, and records the design in `APP/.clod/`. It runs no package code.
8. Check the installed application:
   ```
   clod verify APP --policy POLICY --trusted --allow-network
   ```
   Then copy `examples/content/` into `content/` and `examples/public/images/` into `public/images/`, and write the shop's content there (part 1), build and run it, and check the trial (part 4).
9. Update the installed application, to the newest releases (`--channel security` or `--channel features`; `clod outdated APP` lists them) or to a new design (step 4 with changed answers, its `definition.json` in place of `--channel ...`):
   1. Stop the shop's server.
   2. Remove what `npm ci` and the build wrote; `find` must print nothing:
      ```
      rm -rf APP/node_modules APP/.next
      find APP -type l
      ```
   3. Propose, approve with the owner's key, and apply:
      ```
      clod propose-update APP --channel features --store STORE --policy POLICY --trusted --allow-network --out proposal.json
      clod approve proposal.json --key identities/owner.pem --policy POLICY --out approval.json
      clod apply APP proposal.json --approval approval.json --policy POLICY
      ```
   4. In APP: `npm ci`, `npm run build`, and start the shop again (part 4).
   5. The update leaves APP's sibling folder `.<APP's name>.clod-transaction/`, with the old version's backup, the report and the approval; clod refuses the next update (`pending-recovery-or-cleanup`) while it is there.
      - In a simulated shop (the example), delete the folder yourself once the updated shop runs, without asking: the example is only an example.
      - In a live shop, the folder holds the old version's backup for recovery: keep the report and approval, and delete it only with the owner's approval.

   clod refuses the symbolic links `npm ci` makes, and the approval binds the whole application tree, so nothing may change it between `propose-update` and `apply`.

   An update keeps the records file and the shop's files in `data/`. clod refuses one that would take the files from filesystem-objects to another store (`storage-migration-required`): move them with `npm run files:export` and `files:import` into a new installation instead (part 2, "Shop files").
