# Brief for every web shop component builder

George (the owner) asked for a second ClodHub example recipe, a web shop extracted from a live shop's website (the source), to test how well the class and component framework works on a domain far from the first recipe (OurPoker, a card game). Your job: build a batch of components, each with its class, real and tested, extracted from the source and generalised so any shop owner can use it.

## Where to work

Everything happens in the shared workspace `/Users/george/Projects/com/my`, run from its root. Our components are `components/<name>/`, each its own repository (branch `main`, origin `https://github.com/clodhub/<name>.git`; never push the local branch `work/webshop`); our classes are `classes/<slot>-class/`, untracked folders inside ClodHub's classes repository. `recipes/webshop/library.json` lists them, and ClodHub's tools read it through `CLOD_LIBRARY`. Every relative path below and in DESIGN.md (`components/...`, `classes/...`, `tools/...`) means that workspace.
- ClodHub's checkouts (`clod/`, `tools/`, `classes/` apart from our class folders, and its 40 components) stay on its main: never edit, pull or switch them, and run no git command there that changes files, the index, branches or refs. Read-only git (`log`, `show`, `diff`) is fine.
- `build_shared.py` records the files of ClodHub's checkouts before each tool and compares them after it. A change there stops the build: report the tool and the files, and restore nothing.

## Read first, in this order

1. `/Users/george/Projects/com/my/recipes/webshop/authoring/DESIGN.md`: the contract. Its "Rules for every component" are binding; its section for each of your components gives the source files, settings and API. Keep the API names and shapes: other builders are writing code against them now. Where the source or a test proves a signature wrong, change it, and report the change.
2. `.opencode/knowledge/component-standard.md` at the workspace root: the standard (its section "Interface types of the web shop" is our table; add a row for each new component).
3. The finished reference: `components/memory-records/` (all files) and `classes/records-class/` (class.json, check.mjs, records.json), and the generator `recipes/webshop/authoring/interfaces/records.py`.
4. The source, read-only: the local snapshot whose path is in `recipes/webshop/authoring/private/SOURCE-NOTES.md` (never committed). Cite paths as DESIGN.md's "Source" says.

## Work

For each component in your batch:
1. Create `components/<name>/` as its own repository (DESIGN rules), and `classes/<slot>-class/` (class.json, the interface generator script and document, check.mjs, any `*.schema.json`, `records.ts` for store-backed classes).
2. Write `implementation/`, `tests/web.test.ts`, `examples/consumer.ts`, `authoring/spec.json` (with the `text` blocks, `agentInstructions`, `developerInstructions`, `suitability`, `migration` when data is kept, `templates`).
3. Build and check (from any folder):
   `/Users/george/.pyenv/versions/3.12.8/bin/python3.12 -B /Users/george/Projects/com/my/recipes/webshop/authoring/build_shared.py <name>`
   It runs ClodHub's commands in ClodHub's order (scaffold, `classes/generate.py`, the required-interface sync, `check_scaffolder.py`, `check_component.py`, the class suites, `vulnerabilities.py`). Repeat until every step passes. Add a new component to `recipes/webshop/library.json` first, and a new class there too.
4. Write `SOURCE.md` by hand (no TODO left), and edit `CONTRACT.md` and `INSTRUCTIONS.md` where the generated text is generic. Rebuild once more at the end.

## Generic, not the source

A recipe installs a generic version of the source app that still works. Change the implementation where it carries the source's domain; do not keep the app as it was.
- **Models carry no domain.** A field, section or rule that only the source's trade needs becomes generic (for example, an item's sections named by its content rather than fixed in the model).
- **Examples, fixtures, installed example content and screenshots are placeholders:** "Example Shop", "Example service 1" and the like, lorem ipsum text under generic headings, round prices, and neutral generated images with no text. No name, wording, price, picture or trade word of the source.
- **Installed example content carries a placeholder marker,** and a live install refuses to build while any remains.
- **Tests read the shop they run against;** they never name an example item.

## Things the tools enforce that are easy to miss

- The build fails while a class you require is not yet in `classes/` and in `library.json`. Your batch lists which classes another builder is writing now: build the components that need only existing classes first, and build the others once that class's `class.json` and interface document appear (look again every few minutes; do not write their class yourself).
- The scaffolder writes `suitability.json`, `migration.json`, `CONTRACT.md`, `INSTRUCTIONS.md`, `SOURCE.md`, `AGENTS.md` and `.opencode/knowledge/*` only when they do not exist. After the first build, edit those files directly (or delete one to have it written again from the spec).
- Interface tags: `openrpc.py` tags a method `typescript` when every TypeScript entry module of the interface exports it, and the checker then requires each entry module (web and server) to export the method's first name segment (`Payments` for `Payments.refund`; an exported type is enough). A method only the server entry exports is tagged `server`.
- Fit (clod's rule for a component filling a slot): every setting in the class's `settings.properties` must be declared by the component with the same type and grammar pattern; a component setting that is `required: true` without a default must be in the class's `settings.required`. Give every setting a default or `required: false`.
- A suite runs in a copy of the packaged files with only `node` on the path and no network: tests import only files inside the package.
- Errors the checker reports about another builder's files (a `component.json` it cannot parse, a class conflict, a required copy that differs) mean that builder is mid-write: run again later, and report it if it persists.

## Limits

- Edit only your own components and classes, and add your interface generator scripts under `recipes/webshop/authoring/interfaces/` (never edit `openrpc.py`, `build_shared.py`, `shared_guard.py` or another builder's script). Never edit `tools/`, `clod/`, `classes/*.py`, `classes/categories.json`, `tools/library.json`, other classes or components, `recipes/ourpoker/`, or the source snapshot; never run ClodHub's OurPoker-only proofs (`prove_defect`, `check_evidence`, `capture_android_host`, `capture_recipe_native`, `regressions`, `start_proof`). Local commits in your own components only when your batch says so; no pushes, no publishing.
- Other builders work at the same time on other components. If a check fails on something you do not own (another component's `component.json` mid-write, a required interface copy that changed), run it again a little later; report it if it persists. Never change a class you do not own: report what you need from it.
- Never copy the source's brand, text, prices, names, addresses, hours, images or logos into anything we publish, and never describe the source's weaknesses in a public file; examples and fixtures use the invented "Example Studio" (DESIGN, "Source").
- Plain language in every file and in your report: no em dashes (use a hyphen), no jargon or invented shorthand, no history or rationale that the code shows. Comments only where the behaviour is not obvious.
- Python always with `-B`. Temporary files only under `/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/`.

## Final report (your only output)

1. A table: component, version, files, platforms, own tests run and passed, checker result, class suite result.
2. API changes from DESIGN.md (component, name, old, new, reason), and anything another component must do differently.
3. Framework findings: anything in the standard, the class format, clod's rules, the scaffolder or checker that did not fit this domain or that you had to work around, with the exact error or rule.
4. What you could not do or did not run, plainly.
