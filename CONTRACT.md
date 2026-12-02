# Web Shop application-specific component

## Purpose and facilities
Package `pkg:clod/com.clodhub/webshop-recipe` version 0.5.0, kind `recipe`. It is the part of the Web Shop recipe that no general component provides: the storefront, a Next.js 15 application with next-intl and Tailwind. It holds the pages, server routes, emails, texts in English, Spanish, French and German, the example content of the placeholder Example Shop with its placeholder images, the stand-ins and the end-to-end tests. Facility `application`. The recipe's page, questions and component list are in `recipe.json`; the installed shop is built from up to 27 components plus this one.

## User inputs
Eight settings, each with a default, written into `src/settings.ts` (the one template):
- `siteAddress` (address, default `http://localhost:3000`): payment return addresses, email links, canonical links and the sitemap are built from it;
- `defaultLanguage` (slug, default `en`): the language at the plain address; the others get `/<language>/`;
- `booking`, `homeVisits`, `giftCards`, `promotions`, `memberPricing` (boolean): which features the site shows;
- `live` (boolean, default false): false keeps payments on the simulated payment page and emails in the outbox.

No secret is collected. Payment, mail, database, calendar and PIN secrets are given by reference to the components that read them (stripe-payments, resend-mail, mongodb-records, google-calendar, staff-access). The shop's name, contact details, address, time zone, opening hours, catalogue and pages are content in `content/`, not settings, because no setting grammar holds them.

## Artefacts and dependencies
`component.json` maps every file of `implementation/` to the same path at the application root, and each stand-in of `stand-ins/` to the path of the adapter it replaces; none goes under `components/`. Code reaches a component only through `src/features/*.ts` and the build files (`next.config.mjs`, `tailwind.config.ts`, `scripts/build-content.ts`); `tests/portable.test.ts` refuses any other component import.

Conditional files:
- 16 feature adapters carry `component` with their slots, and 16 stand-ins at the same destinations carry `withoutComponent` with the same slots. Every design installs one of each pair, so every design compiles. Examples: `features/booking.ts` needs reservations, calendar, appointment-slots, booking-policy and basket; `features/codes.ts` needs voucher-codes and fair-shuffle; `features/mail.ts` needs mail; `features/icons.ts` needs icons, `features/files.ts` files and `features/forms.ts` forms.
- The simulated payment page and the payment routes (`simulated-checkout`, `api/payments/simulate`, `api/payments/webhook`) carry `component: "payments"` and have no stand-in: without payments they do not exist.
- Each end-to-end test is installed with its feature: `booking.e2e.test.ts` with reservations, `gift-cards.e2e.test.ts` with gift-cards, `promotions.e2e.test.ts` with promotions, `member-pricing.e2e.test.ts` with member-pricing, `files.e2e.test.ts` with files, `icons.e2e.test.ts` with icons, `forms.e2e.test.ts` with forms. `api.e2e.test.ts`, `site.e2e.test.ts` and `access.e2e.test.ts` are installed with every design.

The pages of a feature are always installed; each shows "not found" when its adapter is a stand-in or its setting is off. `package.json` and `package-lock.json` pin every npm package at an exact version; `netlify.toml` makes Netlify run `npm run build`, which builds the catalogue before Next.js. `.gitignore` keeps installed packages, builds, the records file and the shop's files (`data/`) and environment files out of the shop's repository. `dependencies` is empty: the code imports from the slots by the paths `components/<slot>/`, which exist only because the recipe's slots put a component there. Tools: node 26.5 (`tools.lock.json`).

## Provided interfaces
None. The storefront is the end of every connection.

## Required interfaces
27 ports, one per slot, each named by its class's type and described by a copy of the class's document in `interfaces/required-<port>.json`.
- Required (12): `records`, `money`, `shop-catalogue`, `language` (translations), `theme`, `site-metadata`, `site-host`, `cookie-consent`, `staff-access`, `opening-hours`, `icon-collection` (icons), `form` (forms).
- Optional (15), each exactly when its slot has an `includedWhen` in `recipe.json`: `mail`, `payments`, `calendar`, `basket`, `appointment-slots`, `booking-policy`, `reservations`, `home-visits`, `random-source` (fair-shuffle), `voucher-codes`, `gift-cards`, `email-verification`, `promotions`, `member-pricing`, `object-storage` (files).

## Integration
See `INSTRUCTIONS.md` for what to answer, install, write and deploy.
- Content: `npm run build` first runs `scripts/build-content.ts`, which builds the catalogue with shop-catalogue and money from `content/catalogue/` (stopping at a price that is not in the shop's currency, `scripts/price-rule.ts`, and at a shop that offers home visits without its map position, `scripts/position-rule.ts`), and renders `content/pages/` and `content/legal/` with the shop's details from `content/shop.json`.
- Site frame: `next.config.mjs` takes site-host's security headers, `tailwind.config.ts` the theme's preset, and the root layout the theme's CSS variables and `@font-face` rules, site-metadata's page data and the LocalBusiness data, and opening-hours' active schedule. Before each build, `scripts/theme-fonts.ts` copies the theme's web fonts and their licences to `public/theme-fonts/`, each checked against its digest.
- Payments: one webhook, `/api/payments/webhook`, sends each completed checkout on by its metadata `kind` (`reservation` or `gift`, `src/features/checkouts.ts`).
- Mail: the client is created with the shop's name as sender. The owner gets a copy only when `EMAIL_BUSINESS` holds an address. While the site is not live, `/admin/outbox` and `GET /api/admin/outbox` show the emails it would have sent.
- Icons: `src/features/icons.ts` draws the icons of the icons slot on the server (`src/ui/icon.tsx`), and pages hand them to their client components, so the collection never reaches the browser. Only the class's twelve common names are used.
- Files: `src/features/files.ts` keeps staff uploads in the files slot, in `data/files/` with a store that keeps a folder (filesystem-objects) and otherwise in the store's service, which a simulated shop replaces with memory (s3-objects with `simulate`; a live one reads `S3_` variables of the shop's own). `/admin/files` and `/api/files` upload, list and delete them for staff; `/files/<name>` serves them; `npm run files:export` and `files:import` move them between stores through the running shop, and `files:import -- --direct` straight into the store from the shop's folder. An upload holds at most 5 MB on the owner's machine and 4 MB on Netlify or Vercel, from site-host's `provider` setting; there the import takes a request of at most 4 MB, and the script refuses an export with a larger record before importing anything, pointing to `--direct`.
- Forms: `src/ui/form.tsx` mounts a form of the forms slot in an element of its own, through `src/features/forms.ts`, which loads the provider's bundle (with its own React) only then; the shop styles what the provider renders. Three forms use it: the staff PIN (`src/ui/pin-gate.tsx`, a numeric password field), the staff desk's gift card lookup (whose code's form comes from voucher-codes' settings) and the member sign-up (name and email, each with its `autocomplete`). Each submission handler returns its request's promise, so the form refuses another submission until it settles, and shows the request's errors outside the form.
- Staff: `/api/admin/login` signs in the admin or staff role with staff-access. Every route that reads or changes the shop's records for staff checks the role on the server; the staff pages ask for the PIN and render only the public catalogue and opening hours without it.
- The environment variables the shop reads are listed in `INSTRUCTIONS.md` part 2.

## Visual definition and connected examples
`visual/definition.json` maps the 27 inputs (15 optional) to the interfaces above and lists the eight settings. `visual/examples/connected.json` connects it to one stand-in for the recipe's components; the components themselves are drawn on the recipe's page (`page/diagram.svg`). Both image formats and a text description are in `visual/output/`.

## Infrastructure
This package deploys nothing and needs no account. Hosting, records, payments, email and calendars belong to site-host, the records components, stripe-payments, resend-mail and the calendar components, whose `suitability.json` files carry their limits and costs.

## Verification
`node --test tests/portable.test.ts` (required, package root) checks:
- every text area has the same keys and placeholders in every language;
- the shop's content file and opening hours are well formed;
- the content step refuses a price that is not in the shop's currency, a shop that offers home visits without its map position, and a map position that does not read;
- a page's line whose shop detail is empty is left out, with a heading left empty;
- every catalogue and page file has a title;
- components are imported only by the adapters and build files;
- every stand-in exports what its adapter exports;
- the settings template names only the eight settings;
- no em dash appears in any shown text;
- the manifest lists every packaged file.

Not run here: `tests/*.e2e.test.ts`, which need a running shop (`site.e2e.test.ts` checks that the pages show no empty contact detail, and the trial banner; `access.e2e.test.ts` that every staff and admin route refuses without its session, and the simulated-only routes on a live shop; `icons.e2e.test.ts` that each icon is drawn by the installed collection, with the menu's labels in every language; `forms.e2e.test.ts` drives the PIN, the desk's lookup and the member sign-up forms in Chrome without a window, found in its usual places or named by `CHROME`, and skips without it). With `SHOP_URL` and the server's `ADMIN_PIN`, `STAFF_PIN`, `EMAIL_BUSINESS` and `CALENDAR_FEED_TOKEN`, they drive a booking with a simulated deposit and its cancellation, a gift card purchase and redemption, a promotion pack, a member price, and uploads with every refusal and a round trip through the files scripts (`files.e2e.test.ts`, which with `FILES_EXPORT` carries the round trip between two stores). The recipe repository's `authoring/try_install.py` installs designs with clod, builds and starts them, and runs these tests.

## Scenarios and presentation
A customer books two services, pays the simulated deposit and gets the confirmation email; the cancel link from that email refunds the deposit within the free cancellation time (`tests/booking.e2e.test.ts`). A buyer confirms an email address, buys a gift card and staff redeem it at the desk (`tests/gift-cards.e2e.test.ts`). A shop with nothing to sell installs the stand-ins and serves its catalogue, about page and legal pages only. The connected diagram shows the storefront taking every component's interface.

## Updates and removal
Patch updates replace files. The shop's own content (`content/`, `public/images/`) is written by the owner, so an update that replaces those files must be merged by hand. The records (bookings, gift cards, promotions, members) live in the records store, and the shop's files in `data/files/` or their store's service; neither is touched by an update or a removal. Removal deletes the files listed in `component.json`.
