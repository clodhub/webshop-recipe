# Theme 2.0 on webshop 0.5.0

Partial. Acceptance requires every requested proof to pass, including verification after build and end-to-end tests with declared folders kept.

- Accent rendering passed, but its final verification was blocked by insufficient disk space.
- The supplied substitution scripts verify updated shops after build but before the final end-to-end tests. Initial substitution installs have no post-test verification.
- No proof was rerun to replace either gap. The shell runner's final zero exit status does not mean acceptance passed.

## Paths and commits

All relative proof paths below start at `/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/`.

- Recipe: `webshop-theme-rehearsal/recipes/webshop`, branch `theme-2.0`, tested commit `13397f0`.
- Merge of `main` at `ca368e1`: `ae5b009`; merge of `app-payments` at `d71f5eb`: `a913a65`.
- `72a04b8`: declares `public/theme-fonts`, updates DESIGN.md and the requested recovery wording, and regenerates the instructions and manifest.
- `13397f0`: rehearsal build reproduction record.
- Store: `foundations/final-theme050f-install/store`. The theme swap and accent check use copies of it; night is added to the swap's copy.
- Run: 2 December 2026 at 21:45 to 3 December at 00:44, local time.
- Detailed results: `theme-final/final-theme050f/summary.txt` and `theme-final/final-theme050f/evidence.json`.

## Archive and installer

- Recipe 0.5.0 archive: `31d09077c2399e6bb9b683e27341ca9ec8022db7178f7b440b02601314cc210e`.
- Frozen installer: `webshop-theme-rehearsal/clod`, tree digest `a25b3e0cfb199ebe6433d05a2a7202e65c4e7e5e0f3eb16916d2564328daa00f`, 148 files.
- The installer digest was checked before and after each wrapped command and is unchanged. Each proof's report or containing log names its path.
- The live `clod/clod/update.py` differed when the run started: `a0e57dfdfff1d43969b9396a8dbc03dfb860bfd1b260fdbe7802c68ff7b34066`; the frozen file is `83e04295f1b4bdf56d92fb7b3d09e925cb8aeda5d625759a0341a581c0b375b2`.
- The live recovery change was not imported or accepted by this run.
- Stripe payments 0.3.0: `f1676c43907960d269e6cbed4765bfd2caa50ded19bb675fcc5916cf7e1c6821`, source commit `3fe71f1`.

## Proof folders and results

Each install folder below is under `foundations/final-theme050f-install/designs/` and contains `app/`. All ten passed their build, applicable tests and final verification with folders kept.

| Answer set | Result |
| --- | --- |
| `shop-on-own-machine` | Passed |
| `spanish-on-netlify` | Passed |
| `practice-on-vercel-medium` | Passed |
| `brochure-only` | Passed |
| `gift-cards-only` | Passed |
| `home-visits` | Passed |
| `members-and-mongodb-on-own-machine` | Passed |
| `large-on-vercel` | Passed |
| `no-deposit` | Passed |
| `files-on-netlify-trial` | Passed |

Install tests: 707 passed, 788 skipped, zero failed. The three live answer sets have no end-to-end test files run; the report records this rather than counting them as tested.

| Proof folder | Script result |
| --- | --- |
| `foundations/proof-forms-theme050f` | Passed, 17 steps |
| `foundations/proof-files-theme050f` | Passed, 29 steps |
| `foundations/proof-kept-theme050f` | Passed, 9 steps; uses the files proof's first shop |
| `foundations/proof-mail-theme050f` | Passed, 24 steps |
| `foundations/proof-icons-theme050f` | Passed, 16 steps |
| `theme-final/final-theme050f/swap` | Passed: noir to ivory to night, files enabled |
| `theme-final/final-theme050f/accent` | Rendering passed; final verification blocked |

The five substitution script results do not close the post-test verification gap stated above.

- Seven completed updates record their folder transfers and retained `finish-update` reports. Present folders were moved, not copied.
- Filesystem objects to object storage is refused in place with `storage-migration-required`, as the script expects; it then installs the substituted design separately. The reverse update and kept-files update pass.
- The theme swap verifies after the tests at all three stages. Only theme files and clod records changed across its updates.
- Theme fonts were moved through both updates, then rewritten by the next build: noir has Inter and Playfair Display, ivory has Cormorant Garamond and Lato, and night has no public font files. Old font files do not survive.
- Mail: 92 messages from each provider compare equal after the recorded substitutions. All 22 square barcode attachments pass; four mutations are refused. The strengthened connection guard test passes with 105 recorded refusals and no outside target reached beneath the guard. Its protection applies to the guarded Node processes, not the whole machine.
- All 51 checked locks name the one recipe digest. Every present bound look and Stripe package matches its required digest.
- Storage resolution passes for all 11 designs, including the default. Each matches `theme-final/storage-designs-expected.json`, which adds `public/theme-fonts` to the forms builder's expected list.
- All 17 assemblies match those resolved declarations: 12 recipe folders, plus `components/files/data` where filesystem objects is installed.

## Accent verification block

The accent shop serves `#d4a843`; its primary button draws as `rgb(212, 168, 67)`. Apple and Android installed settings contain the accent, and literal substitution sentinels remain intact.

`theme-final/final-theme050f/accent/logs/verify.log` records one blocked required check, `theme-class:kotlin-values`, with reason `insufficient-space`:

- Free bytes: `26266214400`.
- Required bytes: `16111931392`, plus safety margin `10737418240`.
- Shortfall: `583135232` bytes.
- No check process started for that blocked suite. The final accent verification is not a pass.

## Reviewed packages and copied candidates

Review record: `/Users/george/Projects/com/my/classes/proof/theme-outline-package-serial-reviews.json`. Archive bytes were hashed independently of the catalogue.

| Look | Reviewed archive digest | Store archive digest |
| --- | --- | --- |
| Noir | `32393eb9ab1a9e1020791ff83d0b5d9e0ec4b4eefa9e879be6367b5f0b8cc9bc` | `32393eb9ab1a9e1020791ff83d0b5d9e0ec4b4eefa9e879be6367b5f0b8cc9bc` |
| Ivory | `7c598c7c6bd03f6a7136de40ced7963afa1a6a78641a8e2ffd150c8c8f5f020e` | `7c598c7c6bd03f6a7136de40ced7963afa1a6a78641a8e2ffd150c8c8f5f020e` |
| Sage | `1b22310d8d82c41c46f393ff39797f00385a3e8e6b65b75a5d8ba67e7fb284f7` | `1b22310d8d82c41c46f393ff39797f00385a3e8e6b65b75a5d8ba67e7fb284f7` |
| Night | `8d2d4fa5d729fd362b7baa8b906f0d9ddf762b7a43ac2c881b8edf6138a42681` | `8d2d4fa5d729fd362b7baa8b906f0d9ddf762b7a43ac2c881b8edf6138a42681` |

| Authority | Reviewed descriptor digest | Stored descriptor digest |
| --- | --- | --- |
| Theme class 2.0.0, in all four looks | `d0731c74e4d96841cf1a0666bcad4c4a5915097b8076cc57c31c22a57aaa2510` | `d0731c74e4d96841cf1a0666bcad4c4a5915097b8076cc57c31c22a57aaa2510` |

Candidate root: `foundation-theme-outline-packages-b1_4nrop/candidates`. Each copied tree equals its candidate, using `theme-final/tree_digest.py`:

| Candidate | Candidate and copied tree digest |
| --- | --- |
| `components/theme-noir` | `f5458f362efd0227ff4b60941e356550563db2eef74e6cd7227dd62e2f8ad7a7` |
| `components/theme-ivory` | `5acba4b79edba02fd90e3ffb5ac902175aa026f73be19fcf80ecb1ad134b76ec` |
| `components/theme-sage` | `9db76c4260e9c2e0de7d7ba57e892260926a30a37261cc4794b3df1c21d85814` |
| `components/theme` | `47e887fd71ec07ad216b1960183455f1156b5bed375789ad319740d6edf162c3` |
| `classes/theme-class` | `a83fa53cc3fa348cefac1ea6b7e3e45ede121dae8ce67d08a2c112a2019df428` |
| `classes/animated-background-class` | `583b4a78394a62b6be9427bd3b667dac069e5aca44016965ef6cdc17755fbb75` |

The copied animated background class descriptor is `ebac1cd9744fd799ba2d0b1dfe36dea27ea4e00b9b1a7a1e8e2a00c025a6f869`; this recipe does not consume that class.

## Other checks and safeguards

- Every recipe check passes in `theme-final/recipe-checks-fonts-wording.log`.
- Rehearsal build passes in `theme-final/rehearsal-build-2/build.log`; only the excluded reproduction proof changed.
- Vulnerability checks after the final run report zero advisories for the recipe, looks, night and Stripe payments. The recipe lists 670 upstream package references.
- Screenshots were taken before packing. The declaration and wording changes do not change a page; the last retake was byte-identical.
- The only answer set with an accent uses noir, which accepts it; ivory and sage answer sets have no accent.
- The theme swap runs only site, icons and files tests, spending zero wrong administrator codes. Forms runs the access and forms files twice, spending 22, below the hourly limit of 30. Mail runs access twice; files runs it once. No shop runs access or forms more than twice, so no access run was omitted.
- Generated native sources and `apple/Shop.xcodeproj` remain unmanaged. `public/theme-fonts` is declared as a build folder under the recipe author's instruction.
- All 17 transaction folders found in this run remain in place. No transaction folder was manually deleted. Final proof service ports are free.
- The three explicitly approved folders from the stopped `theme050d` run were deleted after checks found no transactions; `theme-final/final-all.log` and `theme-final/final-all-050d.log` remain.
- Nothing was pushed or posted.

## Remaining work

- Provide disk space and complete the blocked accent verification on its existing shop with the frozen installer and original archive.
- Complete post-test verification of the substitution shops; their current script results are not evidence of that ordering.
- ClodHub: publish the reviewed theme class and looks, accept its recovery fix separately, and address the process-cleanup fault.
- Before Android release, replace the unreleased Android host and move Stripe Android to 23.23.0 or later as the payment design requires.
- Classes pull request: `theme-final/upstream-for-pr.txt` lists 70 upstream entries. It includes `swift/stripe-ios-spm/27.0.0/provided`; its source is the recipe's ignored `upstream/swift/stripe-ios-spm/27.0.0/`, with `LICENSE` and `provided/`. The remaining entries cover Android support libraries and Stripe Android 22.8.1 and its dependencies. No pull request was opened.

## Supplementary results

Still partial. The original run and its insufficient-space result above are unchanged; these are additional attempts, not replacement results.

Evidence folder: `theme-final/supplement/`. Committed script and evidence copies are beside this report in `theme-050-supplement/`.

- `prepare_supplement.py` creates corrected substitution script copies. Every started stage is stopped after its end-to-end tests, then verified with its declared folders retained. Earlier pre-test verification calls are removed. A retained folder changing identity fails the proof.
- The mail proof reuses the already signed and reviewed archive instead of packing or reviewing a package. Reconstruction binds every package in the original catalogue, including the recipe.
- Both final shell runners use `set -euo pipefail`. The installer wrapper also fails if its final digest differs. Script syntax, post-test call ordering and failure propagation checks pass in `script-checks.json`; the reconstructed proofs themselves have not run.

### Retained-state checks

Each result applies only to the named shop's current state after its original tests, not to an earlier state. All six attempts were blocked by `insufficient-space` in `theme-class:kotlin-values`; none closes the verification gap.

| Result file under the evidence folder | Current shop | Other suites passed | Declared folders retained |
| --- | --- | --- | --- |
| `current-forms.json` | Forms with base forms | 54 | Yes |
| `current-files-kept.json` | First files shop, after kept-files update | 54 | Yes |
| `current-files-back.json` | Second files shop, back on filesystem objects | 54 | Yes |
| `current-mail.json` | Mail with Postmark | 52 | Yes |
| `current-icons.json` | Icons with Tabler | 52 | Yes |
| `current-accent.json` | Existing accent shop | 57 | Yes |

`current-checks.json` indexes the six results and their separate logs. The original accent failure remains in `theme-final/final-theme050f/accent/`; `current-accent.json` appends an unsuccessful completion attempt without changing it.

Earlier states require reconstruction under the original acceptance criterion of verification after build and tests at every installed stage. A successful current-state verification would not establish those earlier states. `reconstruction.json` records forms, files, kept-files, mail and icons as the affected proofs; their reconstruction was not started because of the disk blocker.

### Disk cleanup

`theme-final/supplement-cleanup.json` inventories exact paths before removal and records every removal. Eight superseded `.next` build-output folders and the Gradle cache of a completed, superseded verification copy were removed. No final proof shop, data, store, report, source, test result or transaction folder was removed.

The eight build-output removals changed reported free space from `26168901632` to `26170224640` bytes. Removing the old Gradle cache also recovered no usable space; free space was then `26154344448` bytes. Shared clones prevent their allocated sizes from becoming equivalent free space.

The reconstruction preflight recorded `26151198720` bytes free against the last check's unchanged `26849349632` bytes including its safety margin. No reserve was lowered.

### Integrity and remaining gaps

- Supplementary checks of all 51 lock bindings and all 17 assemblies pass.
- The original recipe archive remains `31d09077c2399e6bb9b683e27341ca9ec8022db7178f7b440b02601314cc210e`; all 1584 packaged files match the source, accounting for the source-tree digest filled during packing.
- The frozen installer remains `a25b3e0cfb199ebe6433d05a2a7202e65c4e7e5e0f3eb16916d2564328daa00f`. No package was repacked or re-reviewed.
- Every supplementary attempt preserves its existing declared folders. Original reports and transaction folders remain untouched.
- Remaining: enough actual disk space, successful current-state and accent verification, and reconstruction of earlier substitution stages in new folders using the original signed store. Nothing is pushed or posted.
