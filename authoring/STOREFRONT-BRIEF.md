# Brief for storefront builders

The storefront is the recipe's application-specific component: the Next.js site a shop owner gets, made of the source's pages (`src/app/[locale]/**` and `src/app/api/**` in the source snapshot) generalised for any shop. Its sources are in `recipes/webshop/implementation/` (the application root after installation). Read `BUILDER-BRIEF.md` ("Where to work", "Limits") and `DESIGN.md` first; their rules on plain language, no em dashes, none of the source's text and no commits apply here too.

## What is there

- Next.js 15.5 App Router with `next-intl` 4.8 ("as-needed" language prefix: the default language at `/`, others at `/<language>/`), React 19, Tailwind 3 with the theme component's preset (colour classes by role path: `bg-surface-base`, `bg-surface-default`, `bg-surface-raised`, `text-text-secondary`, `text-text-muted`, `text-action-primary`, `bg-action-primary text-action-on-primary`, `border-border-default`, `font-heading`, ...).
- `src/config.ts`: `settings` (`siteAddress`, `defaultLanguage`, `booking`, `homeVisits`, `giftCards`, `promotions`, `memberPricing`, `live`) and `isLocal()`. `live` false means payments and email are simulated.
- `src/content/index.ts`: `shop` (content/shop.json), `catalogue` (the shop-catalogue query over the built catalogue), `page`, `legalPage`, `postalAddress`, `text` (localised content text).
- `src/features/`: one adapter per component or feature; **the only files that import components**, always through `../../components/<slot>/{web,server}/index.ts`. Existing: `records.ts` (`records()`), `payments.ts` (`payments()`), `mail.ts` (`mail()`, `sendMail()` never throws, `escapeHtml`), `money.ts` (`price(amount, language)`, `currency`, `currencyDigits`), `theme.ts`, `language.ts` (`locales`, `defaultLocale`, `languageFor`, `pathPrefix`, `localised`), `access.ts` (`access`, `allowed(request, role)`), `hours.ts`, `metadata.ts` (`metadataFor`), `checkouts.ts` (sends a completed payment to `confirmBookingPayment` in `booking.ts` or `fulfilGiftPurchase` in `gift-cards.ts`), and placeholder adapters `booking.ts`, `gift-cards.ts`, `promotions.ts`, `member-pricing.ts`, `home-visits.ts` that you replace.
- `stand-ins/src/features/<feature>.ts`: replaces the adapter of the same name when the recipe leaves the component out (the shop answered no to that feature). It exports the same names with harmless behaviour (empty lists, `offered = false`, payments ignored) and imports no component. Keep each stand-in in step with its adapter: everything the rest of the site imports from the adapter must exist in the stand-in.
- `src/ui/`: `primitives.tsx` (Button, ButtonLink, buttonClasses, Card, Container, Grid, SectionHeading, HeroSection, ItemCard, PricingTable, TestimonialCard, BookingCTA, Notice, inputClass, labelClass), `pin-gate.tsx` (`<PinGate role="admin"|"staff" title=...>` around an admin page), header, footer, cookie banner, catalogue search, promotion banner, simulated payment button.
- `src/emails/frame.ts`: `frame({heading, body, footer?})`, `paragraph`, `button`, `table`, `plainTable` (the business's copy). Escape every value that came from a person with `escapeHtml`.
- API routes already there: `/api/admin/{session,login,logout}`, `/api/catalogue/search`, `/api/payments/{webhook,simulate}`, `/api/health`; pages: home, services, category, item, about, legal, simulated checkout.
- Text: `messages/<language>/<area>.json`, areas listed in `src/i18n/request.ts` (`common`, `home`, `catalogue`, `pages`, `booking`, `gifts`, `promotions`, `members`, `admin`, `email`). English fills any gap. Write every visible string of your area in `en`, `es`, `fr` and `de`.

## Rules

- A component is reached only through its adapter; pages and routes import `@/features/...`. Client components (`'use client'`) may only import modules that import nothing server-only: put client-safe helpers in `src/features/<feature>-web.ts`, importing only `web/` entry modules, with its own stand-in.
- A page or route of an optional feature checks its adapter's `offered` flag (and `settings.<feature>`) and calls `notFound()` or answers 404 when it is off.
- Admin pages use `PinGate`; admin API routes check `await allowed(request, 'admin' | 'staff')` and answer 401 otherwise. Admin passes staff checks.
- Expected failures from a component come back as `{ok: false, code}`: map each code to a message in your area's text and to the status the source used.
- Prices are minor units; show them with `price()`. Dates and times shown to people use the shop's time zone (`shop.timeZone`).
- Emails are sent in the language stored with the booking or purchase (`languageFor(...)`), customer copy and business copy (`mail().business`), and never break the action that caused them.
- Keep the source's flows and checks; leave out its brand, contact details, prices, images, logos and wording.

## Generic, not the source

A recipe installs a generic version of the source app that still works. Change the implementation where it carries the source's domain; do not keep the app as it was.
- **Models carry no domain.** A field, section or rule that only the source's trade needs becomes generic (for example, an item's sections named by its content rather than fixed in the model).
- **Examples, fixtures, installed example content and screenshots are placeholders:** "Example Shop", "Example service 1" and the like, lorem ipsum text under generic headings, round prices, and neutral generated images with no text. No name, wording, price, picture or trade word of the source.
- **Installed example content carries a placeholder marker,** and a live install refuses to build while any remains.
- **Tests read the shop they run against;** they never name an example item.

## Your files

You own the files of your feature: its adapter and stand-in, its pages and API routes, its emails (`src/emails/<feature>.ts`), its text area files and its end-to-end test `tests/<feature>.e2e.test.ts`. Shared files (`src/config.ts`, `src/content/`, the other adapters, `src/ui/*`, `src/emails/frame.ts`, layouts, `messages/*/common.json` and `admin.json`) belong to the recipe author: ask in your report for any change, with the exact edit.

## Checking it

1. Assemble your own copy (never the shared `app/`, which others use):
   `/Users/george/.pyenv/versions/3.12.8/bin/python3.12 -B /Users/george/Projects/com/my/recipes/webshop/authoring/assemble_local.py --out /private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps/app-<feature> --node-modules /private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps/app/node_modules --use records=memory-records`
   It copies our built components from the workspace's `components/` into `components/<slot>/` and the storefront to the root, and uses stand-ins for components left out. Never run `npm install` in the shared `app/`.
2. In that folder: `npm run typecheck`, then `npm run build`, then `npm start -- --port <port>` with a port of your own (3101 booking, 3102 gift cards, 3103 promotions and members). Stop the server when done.
3. Drive your flows over HTTP (curl, or `node --test tests/<feature>.e2e.test.ts` with `SHOP_URL=http://localhost:<port>`): simulated payments go through `/simulated-checkout?id=<id>` and `POST /api/payments/simulate {"id", "action": "pay"}`; simulated emails are printed in the server log. Admin pages need `ADMIN_PIN` and `STAFF_PIN` in the server's environment.
4. Your e2e test must pass against your running copy; reassemble after every source change (the copy is not live-linked).

## Final report

What you built (pages, routes, emails, text), how you checked it (commands and results), anything you need changed in shared files or components, and what you could not do or run.
