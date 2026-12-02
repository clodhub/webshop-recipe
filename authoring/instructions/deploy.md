# Putting the shop online

The shop runs in one of two modes, set by the recipe's question "Is the site going live now?":

- **Simulated** (answer no): for trying the shop on your own computer.
  - Payments go through the shop's own payment page at `/simulated-checkout`, where nothing is charged.
  - Emails are not sent. The admin page `/admin/outbox` shows each one, newest first, until the server restarts: there you follow the owner's cancel links and read the verification codes.
  - A Google calendar is kept in the server's memory.
  - On a public address anyone could book or buy a gift card without paying, so never leave a public site simulated. A simulated site whose address is not this computer says so on every page.
- **Live** (answer yes): Stripe takes the payments, Resend sends the emails, and bookings go into your Google calendars when you chose Google Calendar.

The recipe asks for the names under which you keep each secret in your secret store, never for the secrets themselves. The running shop reads every value from an environment variable: the table under "Environment variables" lists them, and "Where the variables go" says how each host receives them.

Prices and limits below were read on the providers' pages on 26 November 2026; check them again before you choose a plan.

## Accounts

| You answered | You need |
|---|---|
| hosting `netlify` | a Netlify account |
| hosting `vercel` | a Vercel team on the Pro plan |
| hosting `netlify` or `vercel`, or database `mongodb` | a MongoDB database (MongoDB Atlas) |
| live, and booking, gift cards or promotions | a Stripe account |
| live, and booking, gift cards, promotions or member prices | a Resend account and a domain you own |
| live, booking, and calendar `google` | a Google Cloud service account |
| always | an admin PIN, a staff PIN when staff use the desk pages, and the shop's signing secret |
| home visits | optional: a geocoding service and a map tile service |
| files, and hosting `netlify` or `vercel` | a bucket in an S3-compatible storage service |

### Hosting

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

### MongoDB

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

### Stripe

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

### Resend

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

### Google Calendar

You need a Google Cloud service account when the site is live, takes bookings, and you chose Google Calendar.

1. **Service account:** in Google Cloud, create a project, enable the Google Calendar API, create a service account and add a JSON key to it.
2. **Variables:** from the key file, put `client_email` in `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` in `GOOGLE_PRIVATE_KEY`, exactly as the file has it. Line breaks written `\n` are fine.
3. **Booking calendars:** in Google Calendar, share each calendar the shop writes bookings to with the service account's address, with permission to make changes to events.
   - Copy the calendar's ID (in its settings, under **Integrate calendar**) into `CALENDAR_BOOKINGS`.
   - For home visits kept in their own calendar, put that calendar's ID in `CALENDAR_HOME_VISITS`.
4. **Other appointments:** to stop the shop booking over your other appointments, share those calendars with the service account too. Then list every calendar that blocks a booking, the booking calendars included, in `CALENDAR_BUSY`.

### PINs and the signing secret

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

### Home visits: geocoding and map tiles

Home visits are measured from the shop's map position, which the recipe asks for (`position`) and the shop keeps in `content/shop.json`. Geocoding and map tiles are optional.

**Geocoding:** with `GEOCODER_URL` and `GEOCODER_USER_AGENT` set, the booking page finds the customer's address on the map; without them, the customer places the pin.

- The service must answer Nominatim's search requests: your own Nominatim server, or a provider listed at https://wiki.openstreetmap.org/wiki/Nominatim#Alternatives_.2F_Third-party_providers.
- The public service at nominatim.openstreetmap.org asks not to be sent personal data, and a customer's home address is personal data. Its policy is at https://operations.osmfoundation.org/policies/nominatim/.

**Map tiles:** the home-visit map shows OpenStreetMap's tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) unless `MAP_TILE_URL` names another tile service and `MAP_TILE_ATTRIBUTION` gives the credit line that service asks for. Without the credit line the page keeps OpenStreetMap's tiles.

- OpenStreetMap's tile servers allow normal viewing, give no guarantee of service, and say that commercial users may lose access at any time (https://operations.osmfoundation.org/policies/tiles/).
- Other tile providers are listed at https://wiki.openstreetmap.org/wiki/Raster_tile_providers.

### Shop files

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

## Environment variables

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

## Where the variables go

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

## Deploying

### On your own machine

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

### On Netlify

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

### On Vercel Pro

1. `npm install --global vercel`
2. `vercel login`, or set `VERCEL_TOKEN` to an access token.
3. `vercel link --yes --project <project> --scope <team>` links the folder to the project and creates it on the first run. `--scope` names the team; it is needed when you belong to more than one.
4. `vercel env add <NAME> --environment production`, once for each variable.
5. `vercel deploy --prod` builds the shop on Vercel and publishes it. Vercel builds Next.js with the `build` script of `package.json`, on Node.js 26, its default for new projects.
6. In the project's domain settings, add `www.yourshop.com` and point its DNS at Vercel. A `*.vercel.app` address needs no domain step.
7. `curl --fail --silent https://www.yourshop.com/api/health` answers `{"ok":true}`.

## Testing the first live booking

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

## Moving from simulated to live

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
