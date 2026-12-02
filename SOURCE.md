# Source mapping

Reference revision: `219d7dc979278f850fe0efd83c5e11eee26c3217` of `george-mcintyre/totalsculpt`. Paths are relative to that repository; `app/` and `lib/` mean `web/apps/beauty-center/src/app/` and `web/apps/beauty-center/src/lib/`.

Everything that names Total Sculpt (brand, wording, prices, contact details, opening hours, images, logos, legal text) stayed behind. The shop's own details come from `implementation/content/` and its text from `implementation/messages/`; the example shop is the placeholder Example Shop.

## Site frame

- `implementation/src/app/[locale]/layout.tsx` <- `app/[locale]/layout.tsx`: metadata, alternates and the LocalBusiness JSON-LD; the opening hours come from the active schedule (opening-hours) instead of a hand-written table, the theme's CSS variables from site-theme.
- `implementation/src/features/fonts.ts` <- `web/packages/ui/src/fonts.ts`: the web fonts of every look site-theme offers, loaded with `next/font/local` from the font files site-theme bundles instead of downloaded from Google Fonts, with only the installed look's two attached.
- `implementation/src/ui/site-header.tsx` <- `app/[locale]/page-header.tsx` and `web/packages/ui/src/components/{header,language-switcher}.tsx`: the staff links follow the signed-in role (staff-access) and the features the shop offers.
- `implementation/src/ui/site-footer.tsx` <- `web/packages/ui/src/components/footer.tsx` and the footer groups in `app/[locale]/page.tsx:350-377`; the legal links come from the shop's legal pages.
- `implementation/src/ui/cookie-banner.tsx`, `implementation/src/features/consent.ts` <- `web/packages/ui/src/components/cookie-consent.tsx`; the consent cookie and categories come from cookie-consent.
- `implementation/src/ui/catalogue-search.tsx`, `implementation/src/app/api/catalogue/search/route.ts` <- `components/catalog-search.tsx`, `app/api/catalog-search/route.ts`.
- `implementation/src/ui/primitives.tsx` <- `web/packages/ui/src/components/{button,card,container,grid,section-heading,hero-section,pricing-table,testimonial-card,treatment-card,booking-cta}.tsx`, with the theme's `shop-*` classes in place of the gold-on-black ones.
- `implementation/src/i18n/*`, `implementation/src/middleware.ts` <- `src/i18n/*`, `src/middleware.ts`: the languages come from the translations setting and the default language from the application settings; every path but the server routes, images and root files goes through the language middleware, so an unknown path gets the shop's not-found page (`[locale]/[...rest]/page.tsx`, new) instead of an error.
- `implementation/next.config.mjs` <- `next.config.mjs`: the security headers come from site-host.
- `implementation/netlify.toml`: new; Netlify runs `npm run build`, which builds the catalogue before Next.js.
- `implementation/.gitignore`: new; keeps installed packages, builds, the records file (`data/`) and environment files out of the shop's repository.
- `implementation/tailwind.config.ts`, `implementation/src/app/globals.css` <- `tailwind.config.ts`, `web/packages/ui/src/{tailwind-preset.ts,globals.css}`: colours from the theme's CSS variables.

## Pages

- `implementation/src/app/[locale]/page.tsx` <- `app/[locale]/page.tsx`: categories, favourites, featured promotions, about, testimonials, contact and opening hours, all from the shop's content and the components.
- `implementation/src/app/[locale]/services/**` <- `app/[locale]/services/{page,[category]/page,[category]/[treatment]/page}.tsx`: the catalogue's pages; the item page offers booking, a gift card and the promotion banner.
- `implementation/src/ui/promotion-banner.tsx` <- `app/[locale]/services/[category]/[treatment]/promotion-banner.tsx`: the pack prices come from the server, priced by promotions.
- `implementation/src/app/[locale]/about/page.tsx` <- `app/[locale]/about/page.tsx`: the text is the shop's `content/pages/about.<language>.md`.
- `implementation/src/app/[locale]/legal/[page]/page.tsx` <- `app/[locale]/{privacy,terms,cookies,legal-notice}/page.tsx`: one page for every `content/legal/<name>.<language>.md`; the example texts are new and say they must be replaced.

## Server routes

- `implementation/src/app/api/payments/webhook/route.ts` <- `app/api/gift-cards/webhook/route.ts`: one signed webhook for every payment, sent on by `metadata.kind` (`implementation/src/features/checkouts.ts`).
- `implementation/src/app/api/payments/simulate/route.ts`, `implementation/src/app/[locale]/simulated-checkout/page.tsx`: new; stand in for the payment provider's page while the site is not live.
- `implementation/src/app/api/admin/{login,logout,session}/route.ts`, `implementation/src/ui/pin-gate.tsx` <- `app/api/auth/route.ts`, `app/api/promotions/auth/route.ts` and the PIN forms of the admin pages: one sign-in for the admin and staff roles (staff-access), held back after too many wrong PINs from one address.
- `implementation/src/app/api/admin/outbox/route.ts`, `implementation/src/app/[locale]/admin/outbox/*`: new; the emails the shop would have sent while it is not live, for the owner and the end-to-end tests.
- `implementation/src/lib/client.ts`: new; the client's address from `X-Forwarded-For`, for the limits on verification emails and on wrong PINs.

## Content and build

- `implementation/scripts/build-content.ts`, `implementation/src/content/index.ts` <- `web/packages/content/src/{build-catalog,query}.ts`: the catalogue is built with shop-catalogue; pages and legal texts are rendered by `implementation/src/lib/markdown.ts` (new) with the shop's details filled in.
- `implementation/content/`, `implementation/public/images/example/` and `implementation/public/images/catalogue/`: placeholder example content for Example Shop, written by `authoring/make_example_content.py`.
- `implementation/src/emails/frame.ts` <- the shared parts of the email bodies in `lib/email.ts` and `lib/email-reservation.ts`, coloured from the theme.
