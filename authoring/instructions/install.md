Needs Python 3.12, Node 26.5 and git. clod is the installer: `git clone https://github.com/clodhub/clod`, then define the command for this shell (bash or zsh):

```
CLOD="$PWD/clod"
clod() { PYTHONPATH="$CLOD" python3 -B -m clod "$@"; }
```

STORE, POLICY and APP below are absolute paths of your choosing: STORE a folder for downloaded packages, POLICY the owner's policy file, APP the application folder `clod install` creates (it must not exist yet). `<version>` is the recipe version the catalogue lists (this file belongs to 0.5.0).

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
   2. Finish an earlier update. An unfinished one leaves a `journal.json` in the folder `.<APP's name>.clod-transaction/` beside APP; a shop never updated has none there (finish-update says `completed-transaction-missing`). If there is one, run `clod finish-update APP --policy POLICY`, after `clod recover APP --policy POLICY` if that update's apply was interrupted (5). finish-update refuses an update whose shop changed outside the declared folders after apply, as every update made with 0.4.0's or earlier steps did by building and running the shop (`special-file`, or `transaction-tree-changed` without `node_modules`; recover says `recovery-ambiguous`). For such an update, keep the folder's `report.json`, `proposal.json` and `approval.dsse.json` if wanted, then delete the folder, which holds the earlier version's backup: without asking in a simulated shop (the example), only with the owner's approval in a live one.
   3. A shop installed before 0.5.0 (`APP/.clod/assembly.json` says `"format": 2`) keeps no declared folders, and clod refuses the links `npm ci` makes. Before its first update, remove what `npm ci` and the build wrote; `find` must then print nothing:
      ```
      rm -rf APP/node_modules APP/.next
      find APP -type l
      ```
      From 0.5.0 on, the recipe declares `node_modules`, `.next`, `src/generated`, `data` and the apps' build folders: clod leaves them out of what it checks and the owner approves, and moves them into the new version, so nothing is removed.
   4. Trust the new packages' checks. propose-update runs every package's checks, so POLICY's `trustedExecution` must list each new package's digest, as step 6 listed the first ones. The digests are clodhub.com's catalogue entries: `clod fetch` checks each archive against its entry, and clod checks each package's signed release and guardian statements against POLICY's keys before any check runs.
      - A new design: fetch the version it names (step 1), make its `definition.json` (step 4) and `lock.json` (step 5). `--channel features` installs the recipe's `features` version that `clod outdated APP` lists, with the components it pins: fetch, design and lock that version the same way, with the answers unchanged. Then add the lock's digests:
        ```
        python3 - POLICY lock.json <<'TRUST'
        import json, sys
        policy, new = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
        digests = {x["digest"] for x in new.get("packages") or new["result"]}
        policy["trustedExecution"] = sorted(set(policy["trustedExecution"]) | digests)
        json.dump(policy, open(sys.argv[1], "w"), indent=2)
        TRUST
        ```
      - `--channel security` moves each package to the `security` version `clod outdated APP` lists for it. Fetch those with `clod fetch NAME@VERSION ... --with-dependencies --store STORE > fetched.json`, and add their digests the same way, with `fetched.json` in place of `lock.json`.
   5. Propose, approve with the owner's key, apply and finish:
      ```
      clod propose-update APP --channel features --store STORE --policy POLICY --trusted --allow-network --out proposal.json
      clod approve proposal.json --key identities/owner.pem --policy POLICY --out approval.json
      clod apply APP proposal.json --approval approval.json --policy POLICY
      clod finish-update APP --policy POLICY
      ```
      finish-update keeps the update's report in `.<APP's name>.clod-reports/` beside APP and removes the earlier version's backup; until it runs, clod refuses the next update (`pending-recovery-or-cleanup`). If apply was interrupted, run `clod recover APP --policy POLICY` first: it confirms an apply that had committed, and finish-update follows; otherwise it puts the earlier version back, finish-update refuses (`transaction-unfinished`), and the folder is deleted as in 2 before this step starts again.
   6. In APP: `npm ci`, `npm run build`, and start the shop again (part 4).

   The approval binds the whole application tree except the declared folders, so nothing else may change between `propose-update` and `apply`.

   An update keeps the records file and the shop's files in `data/`. clod refuses one that would take the files from filesystem-objects to another store (`storage-migration-required`): move them with `npm run files:export` and `files:import` into a new installation instead (part 2, "Shop files").
