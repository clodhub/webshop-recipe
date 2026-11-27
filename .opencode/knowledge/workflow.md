# Local workflow

Repository: `clodhub/webshop-recipe`. Python 3.12 with `-B`; Node 26.5. Local commits on `work/webshop` are allowed (George, 26 November); no pushes, repositories or publishing without George's go.

- Components: from the workspace root, `python3.12 -B recipes/webshop/authoring/build_shared.py [NAME ...]` (ClodHub's commands in its order, with `CLOD_LIBRARY` and `CLOD_UPSTREAM_CACHE=recipes/webshop/upstream`, guarded; the classes checks' proofs go to `proof/`); `--workspace DIR --prepare` runs everything in a copy.
- The storefront's own component: `python3.12 -B scripts/make_component.py --render --check` (needs `images/` from `authoring/take_screenshots.py`); it runs ClodHub's `classes/generate.py`, which bundles the slots' classes and writes the foundations because `library.json` lists the recipe.
- The recipe, in this order (clod's evaluator reads the classes bundled in `component.json`): `scripts/make_component.py`, `authoring/make_recipe.py`, `authoring/write_instructions.py` (INSTRUCTIONS.md's generated parts), `authoring/draw_default_design.py` (`page/diagram*`), then `scripts/make_component.py --render --check` so the package lists the new files and packs.
- A changed class changes its digest: rebuild every component that implements or requires it (their `interfaces/required-*.json` copies), then the recipe as above.
- The design of every test answer set: clod's evaluator (`clod.recipe.World.from_directories(ROOT, components)` with the workspace's `components/`, `clod.recipe.evaluate`); the install proof: `authoring/try_install.py`.
- Package suite: `node --test tests/portable.test.ts`.
- A runnable shop, with `APPS=/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps`: `python3.12 -B authoring/assemble_local.py --out $APPS/app-NAME --node-modules $APPS/app/node_modules [--use records=memory-records]` (the example content goes to `examples/content/` and is copied into `content/`, as the installing agent does), then in that folder `npm run typecheck`, `npm run build`, `npx next start -p PORT`. Never run `npm install` in `$APPS/app` while others use it.
