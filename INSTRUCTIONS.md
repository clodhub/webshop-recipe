# Web Shop recipe: instructions

Package `pkg:clod/com.clodhub/webshop-recipe` 0.3.0. Part 1 is for the agent that answers the questions and writes the shop's content, part 2 for the owner who holds the accounts, part 3 installs the shop with clod, part 4 builds, runs and checks it, and part 5 is for maintainers of this repository. `recipe.json` is the source of truth; this file explains how to use it.

## 1. For the agent

### Answering

Each question in `recipe.json` has `ask`:
- `required`: there is no default, so always ask the person whenever its condition holds.
- `unless-settled`: there is a default, but the request should settle it; ask only when it does not.
- `default`: take the default unless the request says otherwise.

`clod questions webshop-recipe@<version> --store STORE --answers PARTIAL` returns `toAsk` and `followUps`:
- PARTIAL holds what the request settles;
- `toAsk` lists the questions to put to the person;
- `followUps` lists the ones another answer can bring in, each with its `askWhen` condition and the questions it depends on.

Ask everything in `toAsk` in one round, together with any follow-up whose condition one of those answers could meet. With nothing settled, `toAsk` holds ten questions:
- what the shop is called, its languages and its currency;
- whether customers book online;
- how busy the site will be and where it runs;
- whether it goes live now;
- its contact email, street address and time zone.

Rules for every answer:
- Answer from the request whatever it settles.
- Never invent a secret, a key name, an account, an address or a map position.
- A reference answer is the name under which a secret is kept (for example `shop-stripe-key`), never the secret itself.
- A question with `askWhen` is asked only when its condition holds; otherwise it takes its default.

<!-- questions -->
### What each answer changes

| Answer | Asked | Components it brings in | Settings it sets |
|---|---|---|---|
| `shopName` | required | none | none: the agent writes it into `content/shop.json` (part 1) |
| `languages` | unless-settled | none | `translations.languages` to the answer |
| `defaultLanguage` | default | none | `application.defaultLanguage` to the answer |
| `currency` | unless-settled | none | `money.currency` to the answer; `payments.currency` to the answer, mapped (EUR to eur, GBP to gbp, USD to usd, ...); `native-payments.currency` to the answer, mapped (EUR to eur, GBP to gbp, USD to usd, ...) |
| `look` | default | chooses the candidate in the `theme` job | none |
| `accentColour` | default | none | `theme.primaryColour` to the answer |
| `icons` | default | chooses the candidate in the `icons` job | none |
| `forms` | default | chooses the candidate in the `forms` job | none |
| `businessType` | default | none | `site-metadata.businessType` to the answer |
| `booking` | unless-settled | `appointment-slots`, `basket`, `booking-policy`, `calendar`, `capacity`, `email-verification`, `home-visits`, `mail`, `money-values`, `native-payments`, `payments`, `state`, `voucher-codes` | `application.booking` to the answer |
| `depositPercent` | default, when `booking` | none | `booking-policy.depositPercent` to the answer |
| `freeCancellationHours` | default, when `booking` | none | `booking-policy.freeCancellationHours` to the answer |
| `leadDays` | default, when `booking` | none | `opening-hours.leadDays` to the answer |
| `homeVisits` | default, when `booking` | `home-visits` | `application.homeVisits` to the answer |
| `homeVisitRadiusKm` | default, when `booking && homeVisits` | none | `application.homeVisitRadiusKm` to the answer |
| `homeVisitFee` | default, when `booking && homeVisits` | none | `application.homeVisitFee` to the answer |
| `giftCards` | default | `email-verification`, `gift-cards`, `mail`, `money-values`, `native-payments`, `payments`, `state`, `voucher-codes` | `application.giftCards` to the answer |
| `promotions` | default | `email-verification`, `gift-cards`, `mail`, `money-values`, `native-payments`, `payments`, `promotions`, `state`, `voucher-codes` | `application.promotions` to the answer |
| `memberPricing` | default | `email-verification`, `mail`, `member-pricing`, `voucher-codes` | `application.memberPricing` to the answer |
| `files` | default | `files` | none |
| `scale` | unless-settled | chooses the candidate in the `calendar`, `files`, `forms`, `hosting`, `icons`, `records`, `state`, `theme` jobs | none |
| `hosting` | required | chooses the candidate in the `files`, `hosting`, `records`, `state` jobs | none |
| `siteAddress` | unless-settled, when `hosting == 'own-hardware'` | none | `site-host.siteAddress` to the answer; `application.siteAddress` to the answer |
| `publicAddress` | required, when `hosting in ['netlify', 'vercel']` | none | `site-host.siteAddress` to the answer; `application.siteAddress` to the answer |
| `hostingAccount` | required, when `hosting in ['netlify', 'vercel']` | none | `site-host.accountReference` to the secret reference |
| `database` | default, when `hosting == 'own-hardware'` | chooses the candidate in the `records` job | none |
| `databaseSecret` | required, when `hosting in ['netlify', 'vercel'] || database == 'mongodb'` | none | `records.uri` to the secret reference |
| `calendar` | default, when `booking` | chooses the candidate in the `calendar` job | none |
| `googleKey` | required, when `booking && calendar == 'google'` | none | `calendar.privateKey` to the secret reference |
| `live` | unless-settled | none | `application.live` to the answer |
| `mailKey` | required, when `live && (booking || giftCards || promotions || memberPricing)` | none | `mail.apiKey` to the secret reference |
| `adminPin` | required, when `live` | none | `staff-access.adminPin` to the secret reference |
| `staffPin` | required, when `live` | none | `staff-access.staffPin` to the secret reference |
| `signingSecret` | required, when `live` | none | `staff-access.sessionSecret` to the secret reference; `email-verification.tokenSecret` to the secret reference |
| `contactEmail` | unless-settled | none | none: the agent writes it into `content/shop.json` (part 1) |
| `phone` | default | none | none: the agent writes it into `content/shop.json` (part 1) |
| `address` | unless-settled | none | none: the agent writes it into `content/shop.json` (part 1) |
| `position` | unless-settled, when `booking && homeVisits` | none | none: the agent writes it into `content/shop.json` (part 1) |
| `timeZone` | unless-settled | none | none: the agent writes it into `content/shop.json` (part 1) |
| `bookingStorage` | default, when `(booking || giftCards || promotions) && hosting == 'own-hardware'` | chooses the candidate in the `state` job | `application.bookingState` to the answer |
| `nativeApps` | default | `android-host`, `apple-host`, `booking-calendar`, `booking-reminders`, `customer-wallet`, `device-calendar` | none |
| `appleBundleId` | unless-settled, when `nativeApps` | none | `apple-host.bundleIdentifier` to the answer |
| `androidApplicationId` | unless-settled, when `nativeApps` | none | `android-host.packageId` to the answer |

A slot is in the design only through its `includedWhen`:

- `mail`: `booking || giftCards || promotions || memberPricing`
- `payments`: `booking || giftCards || promotions`
- `native-payments`: `booking || giftCards || promotions`
- `calendar`: `booking`
- `basket`: `booking`
- `appointment-slots`: `booking`
- `booking-policy`: `booking`
- `capacity`: `booking`
- `state`: `booking || giftCards || promotions`
- `home-visits`: `booking && homeVisits`
- `voucher-codes`: `booking || giftCards || promotions || memberPricing`
- `gift-cards`: `giftCards || promotions`
- `email-verification`: `booking || giftCards || promotions || memberPricing`
- `promotions`: `promotions`
- `member-pricing`: `memberPricing`
- `files`: `files`
- `money-values`: `booking || giftCards || promotions`
- `apple-host`: `nativeApps`
- `android-host`: `nativeApps`
- `customer-wallet`: `nativeApps`
- `device-calendar`: `nativeApps`
- `booking-calendar`: `nativeApps`
- `booking-reminders`: `nativeApps`

### Scale

The `scale` answer picks a band; each job then takes the lowest-cost candidate whose declared limits cover the band (a limit a profile does not declare counts as no limit). Records kept in a file (memory-records) cover the small band only.

| Band | People at once | Requests a day | Stored MB |
|---|---|---|---|
| small: up to 20 visitors at the same time | 20 | 5,000 | 100 |
| medium: up to 200 visitors at the same time | 200 | 100,000 | 1,000 |
| large: up to 2,000 visitors at the same time | 2,000 | 1,000,000 | 10,000 |
<!-- /questions -->

### Writing the shop's content

The shop's own details live in files, not in settings: clod settings cannot hold an email address, a phone number, a street address, a time zone or free text. The recipe installs an example shop's content under `examples/content/` and its images under `examples/public/images/`, which stay the recipe's: an update replaces them. After installing, copy them into `content/` and `public/images/`, the shop's own folders, which `npm run build` reads and updates leave alone:
```
cp -R APP/examples/content APP/content
mkdir -p APP/public && cp -R APP/examples/public/images APP/public/images
```
Every file of the example is a placeholder and carries a marker: the first line of a Markdown file is `<!-- placeholder: ... -->`, a JSON file has a `_placeholder` field, and each example image (`public/images/example/`, `public/images/catalogue/`) has a `placeholder` text chunk. Replace each example file with the shop's own, or remove it, and delete its marker; put the shop's own images in place of the example images, or point the content at others. While the shop is not live it builds with the examples; once `live` is yes, `npm run build` stops while any file it shows in the shop's languages, or any image that content refers to, is still an example, and names each one.

Then write the shop's details in `content/`:
- `content/shop.json`:
  - from the answers, each replacing the example's value, also when the answer is empty:
    - `name` and `legalName` from `shopName`;
    - `email` from `contactEmail` and `phone` from `phone` (`""` for an empty answer);
    - `address` from `address`, split into `street`, `postalCode`, `city`, `region` and `country` (a two-letter code), and left out for an empty answer;
    - `geo` from `position`: the answer `40.4168, -3.7038` is `{"lat": 40.4168, "lng": -3.7038}`, and an empty answer leaves `geo` out;
    - `timeZone` and `hours.timeZone` from `timeZone` (an IANA zone such as `Europe/Madrid`);
  - `tagline` and `description` (one text per language), `whatsapp` and `priceRange` (for example `€€`);
  - `images` (logo and hero, under `public/`: the example's are placeholders);
  - `featured`: slugs of up to four items for the home page;
  - `testimonials`;
  - `hours`: one or more named schedules with windows per weekday (0 is Sunday) and the default schedule;
  - `homeVisits.items`: the slugs offered at home;
  - `social`: links.

  With home visits on, `npm run build` stops while `geo` is missing: ask the person for the shop's position, or answer `homeVisits` no.
- `content/catalogue/<Category>/<Item>.md` and `<Item>.<language>.md`:
  - a `# Title` and a first paragraph (the summary);
  - a `##` section with a table of options (lengths) and prices in the shop's currency, under any heading (`## Prices`, `## Precios`): the section with the table is the price section;
  - every price in the shop's currency (the `currency` answer), such as `CHF 75` or `75,00 CHF` in a shop in Swiss francs: `npm run build` stops at a table row without one and at an item without a price table;
  - any other `##` sections, under the shop's own headings in the order the page shows them (the example has "What's included", "Before you come" and "Good to know"), each with paragraphs and `-` lists;
  - names per language for the categories in `content/catalogue/categories.json`.

  A file without a language suffix is in the catalogue's file language (English by default).
- `content/pages/about.<language>.md` and `content/legal/<name>.<language>.md` (privacy, terms, cookies, legal notice):
  - the legal texts in the example are starting points marked "Example text": the owner must have them checked for the country before the site goes live;
  - `%shop.name%`, `%shop.legalName%`, `%shop.email%`, `%shop.phone%` and `%shop.address%` are filled in from `shop.json`;
  - a line whose detail is empty is left out, and so is a heading left with nothing under it: give each contact detail a line of its own, as the example pages do.
- Images:
  - `public/images/catalogue/categories/<category-slug>.(svg|png|jpg|webp)`;
  - `public/images/catalogue/icons/<item-slug>.*`;
  - `public/images/catalogue/items/<item-slug>/image.*`;
  - with the files answer yes, the pictures and documents staff upload on `/admin/files`, each at the address `/files/<name>` the page lists, which content can show or link to.

Replace the example shop (Example Shop) completely; never copy text, prices or images from another business's site without its owner's permission.

## 2. For the owner

<!-- deploy -->
The shop runs in one of two modes, set by the recipe's question "Is the site going live now?":

- **Simulated** (answer no): for trying the shop on your own computer.
  - Payments go through the shop's own payment page at `/simulated-checkout`, where nothing is charged.
  - Emails are not sent. The admin page `/admin/outbox` shows each one, newest first, until the server restarts: there you follow the owner's cancel links and read the verification codes.
  - A Google calendar is kept in the server's memory.
  - On a public address anyone could book or buy a gift card without paying, so never leave a public site simulated. A simulated site whose address is not this computer says so on every page.
- **Live** (answer yes): Stripe takes the payments, Resend sends the emails, and bookings go into your Google calendars when you chose Google Calendar.

The recipe asks for the names under which you keep each secret in your secret store, never for the secrets themselves. The running shop reads every value from an environment variable: the table under "Environment variables" lists them, and "Where the variables go" says how each host receives them.

Payment slots configure only currency. Stripe reads credentials from the environment names selected by `secretKeyVariable`, `webhookSecretVariable` and `publishableKeyVariable`; their defaults are `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_PUBLISHABLE_KEY`. Never put credential values in recipe answers or booking snapshots.

Prices and limits below were read on the providers' pages on 26 November 2026; check them again before you choose a plan.

### Accounts

| You answered | You need |
|---|---|
| hosting `netlify` | a Netlify account |
| hosting `vercel` | a Vercel team on the Pro plan |
| hosting `netlify` or `vercel`, or database `mongodb` | a MongoDB database (MongoDB Atlas) |
| hosted booking or selling, or booking storage `postgres` | shared PostgreSQL for durable application state |
| live, and booking, gift cards or promotions | a Stripe account |
| live, and booking, gift cards, promotions or member prices | a Resend account and a domain you own |
| live, booking, and calendar `google` | a Google Cloud service account |
| always | an admin PIN, a staff PIN when staff use the desk pages, and the shop's signing secret |
| home visits | optional: a geocoding service and a map tile service |
| files, and hosting `netlify` or `vercel` | a bucket in an S3-compatible storage service |

#### Hosting

**Your own machine** (`own-hardware`): no account. You need:

- a computer that stays on, with Node.js 26;
- a domain whose DNS A record (and AAAA record, for IPv6) points at the computer's public address;
- ports 80 and 443 reachable from the internet, forwarded by your router if needed;
- Caddy, which obtains the HTTPS certificate by itself.

The machine, its power, the address and the backups are yours to look after.

**Netlify** (`netlify`):

- **Free:** no charge, 300 credits a month. When the credits run out, every project of the team is paused and shows "Site not available" until the next month; the Free plan cannot buy more.
- **Personal:** $9 a month for 1,000 credits.
- **What uses credits:** a production deploy 15, compute 10 per GB-hour, bandwidth 20 per GB, and 2 per 10,000 web requests.
- Sources: https://www.netlify.com/pricing/ and https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/.

**Vercel** (`vercel`):

- **Pro:** $20 a month per developer seat, with $20 of usage included. Usage beyond that is charged as it happens; a new Pro team has a spending budget of $200, which it can change.
- **Hobby is not an option:** Vercel's free Hobby plan is for personal or non-commercial use only (Vercel's Terms of Service, section 4, https://vercel.com/legal/terms), so a shop cannot use it.
- Source: https://vercel.com/pricing.

Netlify and Vercel keep no memory or files between requests, so a shop there keeps its records in MongoDB.

Hosted booking and simulated payments additionally use PostgreSQL. Set `CLOD_POSTGRES_URL`, a shop-specific `BOOKING_ORGANISATION_ID` and `BOOKING_INSTALLATION_ID` on every worker. Identifiers are at most 100 characters; each preview needs its own `BOOKING_PREVIEW_INSTALLATION_ID`. Local SQLite workers share `data/capacity.sqlite`.

Booking and gift-purchase recovery runs every five minutes. Set a random `BOOKING_RECOVERY_SECRET` of at least 32 characters on the server and scheduler. Vercel defaults to an external scheduler calling `/api/internal/booking-recovery` with `Authorization: Bearer <secret>`; the default `vercel.json` contains no schedule. Each preview needs its own deployment target.

On a paid Vercel plan supporting five-minute schedules, explicitly merge `crons` from `vercel.recovery.example.json` into `vercel.json`, preserve other settings, set `CRON_SECRET` to the same recovery secret, and disable the external schedule. Vercel Hobby rejects schedules more frequent than daily during deployment: https://vercel.com/docs/cron-jobs/usage-and-pricing.

Netlify includes a five-minute production schedule. Own hardware schedules `npm run booking:recover` against the running server. After installation, `BOOKING-OPERATIONS.md` supplies the external scheduler command and describes request identifiers, storage transfer and native setup.

#### Preview deployments

Previews force simulated payments, mail, Google Calendar and object storage even when the installed live setting is true; geocoding is disabled. Records-calendar and gift cards use only the isolated preview records database.

Set dedicated authenticated `PREVIEW_RECORDS_URI` credentials, restricted to a distinct `PREVIEW_RECORDS_DATABASE` for each preview. Names start with `preview-`, use lowercase letters/digits/hyphens, and are at most 63 characters. The database must differ from the installed production database; inherited production credentials are refused. Select the MongoDB records provider and supply `BOOKING_ORGANISATION_ID` and `BOOKING_PREVIEW_INSTALLATION_ID`. Missing isolation refuses startup and records access without a production fallback.

Use the provider's preview deployment address, or set `PREVIEW_SITE_ADDRESS` to an isolated HTTPS origin. Recovery schedules use that preview's address and secret. Keep production credentials outside preview environments.

#### MongoDB

You need a MongoDB database whenever the records are not kept in a file on your own machine. That is always on Netlify and Vercel, and on your own machine when you answered `mongodb`.

In MongoDB Atlas (https://www.mongodb.com/atlas):

1. Create a project and a cluster.
2. On the Clusters page, choose **Connect** for the cluster.
3. Add the address the shop connects from to the project's IP access list:
   - **Netlify or Vercel:** add `0.0.0.0/0`, which means any address. Their servers connect from addresses that change. Atlas emails a warning about this entry to the project's users, and the database user's long generated password is then what protects the data.
   - **Your own machine:** add its public address.
4. Create a database user, and let Atlas generate the password.
5. Choose **Drivers**, then Node.js, and copy the connection string (`mongodb+srv://...`).
6. Put the user's password in the string where the placeholder is. A password containing characters such as `@` must be escaped in the string.
7. Put the string in `MONGODB_URI`.

The shop keeps its documents in the database named `shop`, whatever database the string names.

On your own machine you can run MongoDB yourself instead of using Atlas. `MONGODB_URI` is then its address, such as `mongodb://127.0.0.1:27017`.

#### Stripe

You need Stripe when the site is live and takes payments: booking deposits, gift cards or promotion packs.

1. **Secret key:** in the Stripe Dashboard, open **API keys** and copy the secret key into `STRIPE_SECRET_KEY`.
   - A sandbox key starts with `sk_test_` and accepts only test cards; a live key starts with `sk_live_`.
   - Copy a live key when Stripe shows it: Stripe shows a live key you create only once.
   - Stripe recommends a restricted key (`rk_...`) instead of the secret key. The shop creates and reads checkout sessions, creates customers, ephemeral keys and payment intents for the apps' payment sheet, reads payment intents and creates refunds, so a restricted key needs write access to checkout sessions, customers, ephemeral keys, payment intents and refunds.
   - On the same page, copy the publishable key (`pk_test_...` or `pk_live_...`) into `STRIPE_PUBLISHABLE_KEY`. It is not a secret: the shop gives it to its apps, whose payment sheet needs it.
2. **Webhook endpoint:** open the **Webhooks** tab in Workbench and choose **Create an event destination**:
   - events from **Your account**;
   - payload format **Snapshot**, which also asks for an API version. The shop reads the checkout inside the event, and a thin event leaves it out.
   - the event types `checkout.session.completed` and `payment_intent.succeeded` (a payment in an app's payment sheet). Stripe also sends `payment_intent.succeeded` for the payment behind each checkout; the shop leaves those, since the checkout's own event settles it;
   - destination type **Webhook endpoint**, at `https://www.yourshop.com/api/payments/webhook` (your site's address followed by `/api/payments/webhook`).
3. **Signing secret:** on the endpoint's page, reveal the signing secret, which starts with `whsec_`, and copy it into `STRIPE_WEBHOOK_SECRET`.

A sandbox and live mode each have their own keys, and the endpoint's signing secret is different in each. When you switch to live mode, create the endpoint again there.

#### Resend

You need Resend when the site is live and sends email: for bookings, gift cards, promotions or member prices.

1. **Domain:** on the **Domains** page, choose **Add Domain** and enter a domain you own. Resend recommends a subdomain, such as `mail.yourshop.com`.
   - Add the DNS records Resend shows (DKIM and SPF) at your DNS provider.
   - Verification often takes 15 minutes and can take up to 72 hours.
2. **API key:** on the **API keys** page, create a key with **Sending access**, limited to that domain, and copy it into `RESEND_API_KEY`. Resend never shows the key again.
3. **Sender:** put the address emails come from, on the verified domain, in `EMAIL_FROM` (for example `bookings@mail.yourshop.com`). Customers see the shop's name as the sender.
4. **Copies:** put your own inbox in `EMAIL_BUSINESS`. It receives a copy of every booking and purchase, with the button that cancels a booking as the owner. Without it, no copies are sent.

Resend's plans (https://resend.com/pricing):

- **Free:** 3,000 emails a month, at most 100 a day. A booking sends about two emails and a gift card about three.
- **Pro:** $20 a month for 50,000 emails, with no daily limit.

#### Google Calendar

You need a Google Cloud service account when the site is live, takes bookings, and you chose Google Calendar.

1. **Service account:** in Google Cloud, create a project, enable the Google Calendar API, create a service account and add a JSON key to it.
2. **Variables:** from the key file, put `client_email` in `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` in `GOOGLE_PRIVATE_KEY`, exactly as the file has it. Line breaks written `\n` are fine.
3. **Booking calendars:** in Google Calendar, share each calendar the shop writes bookings to with the service account's address, with permission to make changes to events.
   - Copy the calendar's ID (in its settings, under **Integrate calendar**) into `CALENDAR_BOOKINGS`.
   - For home visits kept in their own calendar, put that calendar's ID in `CALENDAR_HOME_VISITS`.
4. **Other appointments:** to stop the shop booking over your other appointments, share those calendars with the service account too. Then list every calendar that blocks a booking, the booking calendars included, in `CALENDAR_BUSY`.

#### PINs and the signing secret

You need them in both modes: the admin pages and the staff pages ask for the PINs, and the secret signs what the shop gives to browsers and apps.

- **`ADMIN_PIN`:** the owner's PIN, for promotions, member prices, gift cards, opening hours and, while the site is simulated, the outbox. Use 12 characters or more: it can give gift cards away. Without it, the admin sign-in stays closed.
- **`STAFF_PIN`:** the PIN for staff at the desk, who look up and redeem gift cards. Use 8 characters or more. Without it, only the admin PIN opens the staff pages.
- **The signing secret, in `STAFF_SESSION_SECRET` and `EMAIL_TOKEN_SECRET`:** a random value of at least 32 characters. Make one with `openssl rand -base64 32`, put the same value in both, and keep it as secret as a PIN.
  - `STAFF_SESSION_SECRET` signs staff sessions: without it nobody can sign in.
  - `EMAIL_TOKEN_SECRET` signs the confirmation of a customer's email address: without it no gift card or pack can be bought and no app can bring back what an address has (its wallet).

The shop refuses a PIN shorter than 6 characters, and a signing secret shorter than 32: it does not start with one. Wrong PINs are limited:

- After five wrong PINs for a role from one address within fifteen minutes, that address is held back for the rest of the fifteen minutes. An IPv6 address counts with its whole /64 network.
- A browser or app that has signed in keeps a mark of it, and is then counted on its own. A mark lasts until the role's PIN or the signing secret changes; the device then signs in with the new PIN to get a new one.
- Sign-ins without a mark also share a count: after thirty wrong PINs for a role in an hour, from every address together, they wait for the hour to end. Devices that signed in before still sign in.
- A device that was signed in before it had a mark gets one the first time it opens an admin or desk page. Each sign-in gets one mark in all, however many copies of its session ask.
- If a device that has not signed in before is refused while someone is guessing, sign in from a device that has, or change the role's PIN: a new PIN starts the shared count again, and every device signs in with it.

A sign-in lasts seven days, and signing out ends it only in that browser or app: a copy of the session keeps working until then. To end every staff session at once, for example when a device is lost, change the signing secret, which signs out everyone and ends every device's mark, or a role's PIN, which signs out everyone who used it and ends that role's marks.

#### Home visits: geocoding and map tiles

Home visits are measured from the shop's map position, which the recipe asks for (`position`) and the shop keeps in `content/shop.json`. Geocoding and map tiles are optional.

**Geocoding:** with `GEOCODER_URL` and `GEOCODER_USER_AGENT` set, the booking page finds the customer's address on the map; without them, the customer places the pin.

- The service must answer Nominatim's search requests: your own Nominatim server, or a provider listed at https://wiki.openstreetmap.org/wiki/Nominatim#Alternatives_.2F_Third-party_providers.
- The public service at nominatim.openstreetmap.org asks not to be sent personal data, and a customer's home address is personal data. Its policy is at https://operations.osmfoundation.org/policies/nominatim/.

**Map tiles:** the home-visit map shows OpenStreetMap's tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) unless `MAP_TILE_URL` names another tile service and `MAP_TILE_ATTRIBUTION` gives the credit line that service asks for. Without the credit line the page keeps OpenStreetMap's tiles.

- OpenStreetMap's tile servers allow normal viewing, give no guarantee of service, and say that commercial users may lose access at any time (https://operations.osmfoundation.org/policies/tiles/).
- Other tile providers are listed at https://wiki.openstreetmap.org/wiki/Raster_tile_providers.

#### Shop files

With the files answer yes, staff upload pictures and documents (PNG, JPEG, WebP or PDF) on the staff page `/admin/files`, and the site serves each at `/files/<name>`, the address pages show it by. A file holds at most 5 MB on your own machine and 4 MB on Netlify or Vercel, which the page says.

- **Your own machine:** the files are kept in `data/files/` in the shop's folder, beside the records file. Back the folder up with the machine.
- **Netlify or Vercel:** their servers keep no files, so the files go to a bucket of an S3-compatible storage service. While the site is simulated, the shop keeps them in the server's memory instead and sends the service no request: they are gone when the server restarts.

Netlify and Vercel refuse a request above about 4.5 MB before it reaches the shop (Netlify counts a file a third larger, as it encodes it), so there the shop takes an upload of at most 4 MB, the form around it included.

**The bucket**, for a live site on Netlify or Vercel:

1. In a storage service that takes S3's requests with the bucket in the path, create a bucket and leave it private: the shop serves the files itself. For example:
   - Amazon S3: the endpoint `https://s3.<region>.amazonaws.com`, with the bucket's region, such as `https://s3.eu-west-1.amazonaws.com`;
   - Cloudflare R2: the endpoint `https://<account id>.r2.cloudflarestorage.com`, with the region `auto`.
2. Create an access key that may list, read, write and delete the objects of that bucket only.
3. Put the bucket's name in `S3_BUCKET`, the endpoint in `S3_ENDPOINT`, the region in `S3_REGION`, and the key's two parts in `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`, in the host's environment ("Where the variables go"), then deploy again. A temporary key comes with a session token, which goes in `S3_SESSION_TOKEN`.

The shop never reads the `AWS_` variables: Netlify keeps those names for its own functions, and Netlify and Vercel can both set values of their own in them. Until the five variables are set, the files page says that file storage is not set up.

**Moving the files to another store**, for example from your own machine to Netlify:

1. With the old shop running: `SHOP_URL=https://www.yourshop.com ADMIN_PIN=... npm run files:export -- files.ndjson` writes every file, with its name and upload time, into `files.ndjson`.
2. Install the shop where it goes, with its variables in place, and start it.
3. With the new shop running: `SHOP_URL=https://... ADMIN_PIN=... npm run files:import -- files.ndjson`.

Each file comes back with the same bytes, name and upload time, at the same `/files/<name>` address. The import sends the files in requests of about 4 MB, a larger file alone. On Netlify or Vercel the shop takes an import request of at most 4 MB, and the export holds a file's bytes a third larger, so a file of more than about 3 MB does not fit: the import checks the whole export first, and when a file is too large it imports nothing and names it. Then import into the store directly, from the shop's folder on your machine, with the bucket's `S3_` variables set there as the host has them:

```
npm run files:import -- --direct files.ndjson
```

`--direct` sends nothing to the shop: on your own machine it writes into `data/files/`, and for Netlify or Vercel into the bucket. A simulated shop keeps its files in its server's memory, which only the running shop reaches, so `--direct` refuses it.

### Environment variables

| Variable | What it holds | Needed when |
|---|---|---|
| `ADMIN_PIN` | the admin PIN: 12 characters or more (the shop refuses fewer than 6) | always |
| `STAFF_PIN` | the staff PIN: 8 characters or more (the shop refuses fewer than 6) | staff sign in at the desk |
| `STAFF_SESSION_SECRET` | the shop's signing secret, at least 32 characters: make one with `openssl rand -base64 32` | always |
| `EMAIL_TOKEN_SECRET` | the shop's signing secret again, the same value | bookings, gift cards, promotions or member prices |
| `MONGODB_URI` | the MongoDB connection string | the records are in MongoDB |
| `STRIPE_SECRET_KEY` | Stripe's secret key (`sk_test_...` or `sk_live_...`) | live, taking payments |
| `STRIPE_WEBHOOK_SECRET` | the signing secret of the endpoint `/api/payments/webhook` (`whsec_...`) | live, taking payments |
| `STRIPE_PUBLISHABLE_KEY` | Stripe's publishable key (`pk_test_...` or `pk_live_...`), for the apps' payment sheet | live, apps take payments |
| `RESEND_API_KEY` | Resend's API key | live, sending email |
| `EMAIL_FROM` | the sender address, on the domain verified in Resend | live, sending email |
| `EMAIL_BUSINESS` | your inbox for the copies of bookings and purchases | you want the copies |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | the service account's `client_email` | live, Google Calendar |
| `GOOGLE_PRIVATE_KEY` | the service account's `private_key` | live, Google Calendar |
| `CALENDAR_BOOKINGS` | the calendar for bookings at the shop: a Google calendar ID, or any name with the shop's own calendar (`bookings` when unset) | Google Calendar (the default name is not a Google calendar) |
| `CALENDAR_HOME_VISITS` | the calendar for home visits (the bookings calendar when unset) | home visits go in their own calendar |
| `CALENDAR_BUSY` | every calendar whose events block a booking, separated by spaces or commas (the two above when unset) | other calendars should block bookings |
| `CALENDAR_FEED_TOKEN` | the secret part of the shop calendar's address: make it with `openssl rand -hex 32` (the shop refuses fewer than 32 characters) | you subscribe to the shop's own calendar |
| `GEOCODER_URL` | the address of a Nominatim search service | home visits, optional |
| `GEOCODER_USER_AGENT` | the name the shop gives that service, such as `Example Shop bookings (https://www.yourshop.com)` | with `GEOCODER_URL` |
| `MAP_TILE_URL` | an `https` tile address with `{z}`, `{x}` and `{y}` for the home-visit map | home visits, optional, with `MAP_TILE_ATTRIBUTION` |
| `MAP_TILE_ATTRIBUTION` | the credit line the tile service asks for, as HTML | with `MAP_TILE_URL` |
| `S3_BUCKET` | the name of the bucket for the shop's files | files, live, on Netlify or Vercel |
| `S3_ENDPOINT` | the storage service's `https` address, such as `https://s3.eu-west-1.amazonaws.com` | files, live, on Netlify or Vercel |
| `S3_REGION` | the bucket's region, such as `eu-west-1` (`auto` for Cloudflare R2) | files, live, on Netlify or Vercel |
| `S3_ACCESS_KEY_ID` | the access key's id | files, live, on Netlify or Vercel |
| `S3_SECRET_ACCESS_KEY` | the access key's secret | files, live, on Netlify or Vercel |
| `S3_SESSION_TOKEN` | the session token of a temporary access key | files, live, on Netlify or Vercel, with a temporary key |

Where the names come from:

- From the components, under their default names (an installation that changed a component's variable name uses that name instead):
  - `ADMIN_PIN`, `STAFF_PIN` and `STAFF_SESSION_SECRET` (staff-access);
  - `EMAIL_TOKEN_SECRET` (email-verification);
  - `MONGODB_URI` (mongodb-records);
  - the three `STRIPE_` names (stripe-payments);
  - `RESEND_API_KEY`, `EMAIL_FROM` and `EMAIL_BUSINESS` (resend-mail);
  - the two `GOOGLE_` names (google-calendar).
- From the storefront: the `CALENDAR_`, `GEOCODER_`, `MAP_TILE_` and `S3_` names.

**The shop's own calendar:** with it, the bookings are at `https://www.yourshop.com/api/calendar/<CALENDAR_FEED_TOKEN>.ics`. Subscribe to that address from your calendar application:

- in Google Calendar: **Other calendars**, then **From URL**;
- in Apple Calendar: **File**, then **New Calendar Subscription**.

Anyone with the address can read the bookings, so keep it as secret as a PIN.

### Where the variables go

Never put a value in git, a chat or an email. When the shop's folder is a git repository, list `.env.production` and `data/` (the records file and the shop's files) in its `.gitignore`.

**Your own machine:**

- Write the variables in `.env.production` in the shop's folder, beside `package.json`, one `NAME=value` per line. `npm run build` and `npm start` read it.
- Write `GOOGLE_PRIVATE_KEY` on one line, in double quotes, with `\n` where the key file has it.
- Write a `$` in a value as `\$`: Next.js reads `$NAME` in this file as the value of another variable, even inside quotes.
- Make the file readable only by the user that runs the shop: `chmod 600 .env.production`.
- After changing a value, run the build and the start again.

**Netlify:**

- From the shop's folder, `netlify env:import .env.production` copies every line of the file to the project, for all scopes and all deploy contexts. You can also add them in the Netlify UI, under **Project configuration**, **Environment variables**.
- A change takes effect with the next deploy.
- Netlify runs the shop's server code as AWS Lambda functions, whose variables must stay under 4 KB in all. The Google private key is the largest.

**Vercel:**

- `vercel env add NAME --environment production` adds one variable and asks for its value. You can also add the variables in the project's settings in the Vercel dashboard; choose **Secret** for the keys and PINs, so nobody can read them back.
- A change applies only to new deployments, so deploy again after it.

### Deploying

#### On your own machine

1. `npm ci` installs the exact versions in `package-lock.json`.
2. Write the variables in `.env.production`.
3. `npm run build` prepares the catalogue from `content/`, then runs `next build`.
4. `npm start -- --port 3000` starts the shop, open to this machine only: the shop's `start` script is `next start --hostname localhost`. Run it in the shop's folder as a service that starts with the machine and restarts when it stops: systemd on Linux, launchd on macOS.
5. `caddy reverse-proxy --from www.yourshop.com --to localhost:3000` serves the shop over HTTPS. Run it as a service too.
   - Every request then comes through Caddy, which writes the visitor's address and drops any address a visitor sends: the shop counts wrong PINs and confirmation emails by it. Started another way without `--hostname localhost`, the shop also answers on port 3000 from outside, where anyone can name any address.
   - `lsof -nP -iTCP:3000 -sTCP:LISTEN` lists only `127.0.0.1` or `[::1]` addresses. Node listens on one address for `localhost`, and on macOS it is `::1`: there `http://localhost:3000` answers and `http://127.0.0.1:3000` does not.
   - To obtain its certificate, Caddy needs the DNS records and the open ports 80 and 443 described under "Hosting", and a data folder that it can write and that persists.
6. `curl --fail --silent https://www.yourshop.com/api/health` answers `{"ok":true}`.

When the records are in a file, the shop keeps all of them in `data/shop.ndjson` in its folder, and its files in `data/files/`. Back them up with the machine, and run only one `npm start` per data file.

#### On Netlify

1. `npm install --global netlify-cli`
2. `netlify login`, or set `NETLIFY_AUTH_TOKEN` to a personal access token.
3. `netlify sites:create --name <project> --account-slug <team>` creates the project in the team the slug names, and links the folder to it.
4. `netlify env:import .env.production`
5. `npm ci` installs the exact versions in `package-lock.json`.
6. `netlify deploy --prod` builds the shop on your machine, with Netlify's adapter for Next.js, and publishes it. Building on your machine needs Node.js 26. Add `--remote` to build on Netlify instead.
7. In the project's domain settings, add `www.yourshop.com` and point its DNS at Netlify. A `*.netlify.app` address needs no domain step.
8. `curl --fail --silent https://www.yourshop.com/api/health` answers `{"ok":true}`.

The shop's `netlify.toml` sets the rest:

- Netlify runs `npm run build`, which prepares the catalogue from `content/` before `next build`.
- A build on Netlify uses Node.js 26, the version the shop's code is written for; Netlify's default is 24.

#### On Vercel Pro

1. `npm install --global vercel`
2. `vercel login`, or set `VERCEL_TOKEN` to an access token.
3. `vercel link --yes --project <project> --scope <team>` links the folder to the project and creates it on the first run. `--scope` names the team; it is needed when you belong to more than one.
4. `vercel env add <NAME> --environment production`, once for each variable.
5. `vercel deploy --prod` builds the shop on Vercel and publishes it. Vercel builds Next.js with the `build` script of `package.json`, on Node.js 26, its default for new projects.
6. In the project's domain settings, add `www.yourshop.com` and point its DNS at Vercel. A `*.vercel.app` address needs no domain step.
7. `curl --fail --silent https://www.yourshop.com/api/health` answers `{"ok":true}`.

### Testing the first live booking

1. `curl --fail --silent https://www.yourshop.com/api/health` answers `{"ok":true}`.
2. Open an admin page, such as `/admin/gift-cards` or `/admin/promotions`, and sign in with the admin PIN.
3. Book a service at `/reserve`: choose a time, enter your own name and email, and pay the deposit on Stripe's page (a shop that takes no deposit confirms at once). With sandbox keys, use the test card `4242 4242 4242 4242`, any future date and any three-digit security code.
4. Check that:
   - the site confirms the booking;
   - the confirmation reaches the email address you entered, and its copy reaches `EMAIL_BUSINESS` (Resend's **Logs** page lists each request the shop made to send an email);
   - with Google Calendar, the booking is in the calendar named by `CALENDAR_BOOKINGS`; with the shop's own calendar, it is in your subscription to the calendar address;
   - Stripe shows the payment, and the endpoint's **Event deliveries** tab, under **Webhooks** in Workbench, lists `checkout.session.completed` as delivered.
5. Cancel the booking with the owner's cancel button in the business copy: it opens a page that shows the booking and the refund, where you confirm. An owner's cancellation is always free, so Stripe shows the deposit refunded.

If a delivery to the endpoint failed:

- `400` means `STRIPE_WEBHOOK_SECRET` does not hold this endpoint's signing secret (for example the sandbox's secret with live keys), or the server's clock is more than five minutes off.
- `500` means the server's log says why, such as `NOT_CONFIGURED` when the secret is missing.

If an email did not arrive, the server's log names the missing variable (`RESEND_API_KEY`, `EMAIL_FROM`) or gives Resend's reason.

### Moving from simulated to live

1. **Start from empty records.** Everything made while trying stays in the records, and bookings hold their times. A live site refuses the gift cards and the bookings paid with the simulated payment, but their times stay taken until you cancel them. If you tried the shop on the records the live site will use, empty them before you change the mode:
   - with the records in a file on your own machine, stop the shop and delete `data/shop.ndjson`;
   - with MongoDB, drop the `shop` database (in Atlas, on the **Data Explorer** page).

   Promotions, member plans and the opening-hours choice made while trying go too; make them again on the live site.
2. **Create the accounts** you need (above), with Stripe in a sandbox.
3. **Put every variable in place** (see "Where the variables go"), with the sandbox's `sk_test_` key and the sandbox endpoint's signing secret.
4. **Change the answer.** Answer yes to "Is the site going live now?". The site is installed again with live on, and the recipe then asks for the names of your Stripe, Resend, PIN and signing secrets in your secret store.
   - Deploy: on your own machine, build and start again; on Netlify and Vercel, deploy.
5. **Check that the site is live.** The payment step now leads to `checkout.stripe.com`, not to the shop's `/simulated-checkout` page.
   - Run the test above with the test card. Emails are now sent for real, to the addresses you type.
6. **Switch Stripe to live mode.**
   - On the **API keys** page, switch from the sandbox to live mode, and copy the live secret key into `STRIPE_SECRET_KEY` and the live publishable key into `STRIPE_PUBLISHABLE_KEY`.
   - Create the webhook endpoint again in live mode, and copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
   - Deploy, or build and start, again.
7. **Make one real booking** with your own card, and cancel it with the owner's button. Check the payment and the refund in Stripe.
<!-- /deploy -->

## 3. Installing with clod

<!-- install -->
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
<!-- /install -->

## 4. Building and running

In the installed application:
1. `npm ci` (the lock is `package-lock.json`).
2. `npm run build`: it builds the catalogue from `content/`, then Next.js.
3. `npm start` (`next start --hostname localhost`, port 3000; `npm start -- --port 3001` for another port), or the deploy steps of part 2 for a hosting provider. It listens on this machine only, so visitors reach it only through the owner's proxy (Caddy, part 2), which writes each visitor's address: the shop counts wrong PINs and confirmation emails by it.

To update the shop with clod (part 3, step 9): stop the server; finish any earlier update; trust the new packages' checks in POLICY; propose, approve, apply and `clod finish-update APP --policy POLICY`; then `npm ci`, `npm run build` and start it again. `node_modules`, `.next`, `src/generated`, `data` and the apps' build folders stay in place: the recipe declares them, so clod leaves them out of what it checks and approves, and moves them into the new version. Only a shop installed before 0.5.0 removes `node_modules` and `.next` once, before its first update.

`npm run dev` serves the site with reloading while the content is written, on this machine only too. `npm run typecheck` checks the code.

Until `live` is answered yes:
- payments go through the simulated payment page (`/simulated-checkout`);
- emails are kept instead of being sent: the admin page `/admin/outbox` shows them, and the server log names each one.

### Check the trial

For a trial on this machine, `.env.production` holds the variables of part 2 that the design needs, and invented addresses for email: `EMAIL_FROM=bookings@example.com` and `EMAIL_BUSINESS=owner@example.com`. Without `EMAIL_BUSINESS` the owner's copies are not kept, and one end-to-end test skips.

With the shop built and started on this machine with `npm start`, open `http://localhost:3000`. Node listens on one address for `localhost`, `::1` on macOS, so there `http://127.0.0.1:3000` does not answer. Serve the shop at its site address, the `siteAddress` answer (`http://localhost:3000` unless answered otherwise; for another port, answer it with that port and start with `npm start -- --port PORT`): the emails' links and the simulated payment page lead there, and the end-to-end tests follow them.
1. **It listens on this machine only:** `lsof -nP -iTCP:3000 -sTCP:LISTEN` lists only `127.0.0.1` or `[::1]` addresses, for each process it lists. Any other address, or `*`, means the shop was started another way or another program holds the port: stop it, and start the shop with `npm start`.
2. **The end-to-end tests** drive the flows of the features installed (booking, gift cards, promotions, member prices) on the example catalogue's services, so run them while those are in place. `SHOP_URL` is the site address; the gift card tests stop at once, with one message, when it is another address. They read four more variables: give each the value the server has in `.env.production`, and leave out one the server does not have (the tests then skip what needs it):
   ```
   SHOP_URL=http://localhost:3000 ADMIN_PIN=... STAFF_PIN=... EMAIL_BUSINESS=... CALENDAR_FEED_TOKEN=... node --test tests/*.e2e.test.ts
   ```
   The forms test (`forms.e2e.test.ts`) drives the PIN, gift card desk and member sign-up forms in Chrome without a window, found in its usual places or named by `CHROME`; without Chrome it skips.
3. **A booking by hand**, when customers book online: book a service at `/reserve` and pay the deposit on the simulated payment page. Then open `/admin/outbox`, sign in with the admin PIN, and read the booking's confirmation there.
   - With nothing to pay, the booking page first asks for a code it emails to the customer: read it in the outbox and type it.
   - The outbox lives in the server's memory until it restarts: read it before you stop the server or clear any data.
4. **Stop every server you started** for the trial: the shop's `npm start` or `npm run dev`, and a MongoDB server started for it.
5. **Ready for updates** (part 3, step 9 says why):
   1. with the server stopped, `clod verify APP --policy POLICY --trusted --allow-network` passes again, with `node_modules`, `.next`, `src/generated` and `data` in place: clod leaves the folders the recipe declares out of what it checks;
   2. if the trial updated the shop, `clod finish-update APP --policy POLICY` has run, so no `.<APP's name>.clod-transaction/` folder beside APP holds a `journal.json`;
   3. `npm start`, to run the shop again, and check that it listens on this machine only, as in step 1.

## 5. For maintainers of this repository

The components are in the shared workspace, `components/<name>/` with their classes in `classes/<name>-class/`, listed in `library.json`, which ClodHub's tools read through `CLOD_LIBRARY`. From the workspace root:
- Components: `python3.12 -B recipes/webshop/authoring/build_shared.py [NAME ...]`.

From the repository root:
- The storefront's own component: `python3.12 -B scripts/make_component.py --render --check`.
- The recipe: `python3.12 -B authoring/make_recipe.py`, then `python3.12 -B authoring/write_instructions.py` (the generated parts of this file, from `recipe.json` and `authoring/instructions/`) and `python3.12 -B authoring/draw_default_design.py` (`page/diagram*`).
- The package suite: `node --test tests/portable.test.ts`.
- A runnable shop from the shared components: `python3.12 -B authoring/assemble_local.py --out DIR [--use records=memory-records]`.
- The install proof: `python3.12 -B authoring/try_install.py [ANSWER-SET ...]`.

What the framework could not express, and the workarounds in place, are in `authoring/FINDINGS.md` and the "Stopgaps" section of `authoring/DESIGN.md`.
