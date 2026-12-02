# Shop API, version 1 (design)

One set of server routes for the website's interactive parts and every app (`authoring/DESIGN.md`, "Native apps"). The server keeps every rule; clients send what the customer chose and show what comes back.

## Contract

- **Source of truth:** one OpenAPI 3.1 document per owning feature, `implementation/api/v1/<owner>-http.json`, titled with the feature's HTTP interface type (such as `com.clodhub/reservations-http`; the recipe's own is `com.clodhub/webshop-http`), each standing alone. After the move each feature's document joins its class and its handlers and decoders join its component (DESIGN.md, "Native apps"). A generator writes the TypeScript types, the Swift `Codable` types (inside `enum <Owner>HTTP`) and the Kotlin `@Serializable` classes from each, so no client writes its own copy.
- **Fixtures:** `implementation/tests/fixtures/api/v1/<owner>/<route>.<case>.json`, each a request and its answer. The server's tests produce them; the TypeScript, Swift and Kotlin tests each decode every one and encode it back unchanged.
- **Version:** each document has its own version (`1.0.0` now); the recipe mounts them under `/api/v1/`, and `GET /api/v1/shop` lists the version of each feature it serves. A change that breaks a client is a new major version of that feature's class; additions (a new field, a new code) are minor, and clients ignore fields they do not know.
- **Language:** `language` in the query of a GET and in the body of a POST; texts come back in it, falling back to the default language.
- **Money:** `{ "amount": 4500, "currency": "EUR", "text": "45,00 €" }`: minor units, with the text formatted on the server for the asked language. No client formats money.
- **Time:** `date` is `YYYY-MM-DD` and `time` `HH:MM` on the shop's clock; `startsAt` and `endsAt` are UTC instants (`2026-12-01T09:30:00Z`), which reminders and calendars use; `GET /shop` gives the shop's `timeZone`.
- **Errors:** status 4xx or 5xx with `{ "error": { "code": "SLOT_TAKEN", "message": "<text in the language>" } }`; each route's codes are listed in the schema.
- **Caching:** the shop and the catalogue carry an `ETag`; a client sends `If-None-Match` and gets 304 when nothing changed, so apps browse offline from their copy.

## Routes

Customers have no accounts. A booking is reached by its `id` and its `token` (the customer's cancel secret); a gift card by its `code`; staff by a bearer token.

| Route | Answer |
|---|---|
| `GET /shop?language=` | name, tagline, description, contact, address and position, time zone, opening hours (each day's windows, and the text), features offered, booking rules (deposit percent, free cancellation hours, days ahead), languages, legal page addresses, `live`, payment set-up (`provider`, Stripe's publishable key, whether Apple Pay and Google Pay are on) |
| `GET /catalogue?language=` | categories, each with its items: summary, options (label, minutes, price), sections (each the shop's own heading with its paragraphs and list items), images as full addresses, whether offered at home and as a gift |
| `GET /availability/days?month=YYYY-MM&minutes=` | the month's days the shop is open and bookable (opening hours, closed days, days ahead); no calendar is read |
| `GET /availability?date=&minutes=&travel=` | the free start times of one day |
| `POST /bookings/quote` | total, discounts (member price, gift card), deposit and balance for lines, date, time, home visit, member code and gift card code |
| `POST /bookings` | the booking (`id`, `token`, `status`) and the payment to make: `null` when nothing is due, `{ "kind": "checkout", "url" }` on the website, `{ "kind": "sheet", "clientSecret", "customer", "ephemeralKey" }` in an app (which asks with `payment: "sheet"` and its SDK's Stripe API version as `sheetApiVersion`), `{ "kind": "simulated", "id" }` while the site is not live |
| `GET /bookings/{id}?token=` | the booking: status (`pending`, `confirmed`, `cancelled`, `expired` once its payment's end has passed; a payment that still arrives confirms it while the time is free), date, time, `startsAt`, `endsAt`, services, place (shop or the customer's address), deposit paid, balance, free cancellation until, the website's cancel address, the calendar file address |
| `POST /bookings/{id}/cancel` | `{ token }`: the new status and the refund, if any |
| `GET /bookings/{id}/calendar.ics?token=` | the booking as a calendar file |
| `POST /email-verifications` and `POST /email-verifications/confirm` | a code by email; then, with the code, a `verificationToken` valid for 30 minutes. Offered with bookings, gift cards, promotions or member prices |
| `GET /gift-cards/options?language=` | the amounts on offer, the lowest and highest amount, the services that can be given |
| `POST /gift-cards/purchases` | an amount, a service or a promotion's pack, the buyer, the recipient, the message, the `verificationToken`; answers the purchase `id` and `token` and the payment, as for bookings |
| `GET /gift-cards/purchases/{id}?token=` | the purchase's status (`pending`, `paid`, `expired`), when its payment ends, and, once paid, its cards |
| `GET /gift-cards/{code}?language=` | the card: kind, status, balance or sessions left, service, expiry |
| `GET /promotions?language=` | the promotions on now, with each pack's price per service and length |
| `GET /members/{code}?language=` | whether a member code is valid, and its plan |
| `POST /wallet` | `{ verificationToken }`: what that email address has that still matters, for an app installed after the purchases: bookings that have not ended, cards it bought or received that can still be used, its purchases and its active member codes, each as a customer-wallet item (`id`, `secret`, `snapshot`: its own route's answer as JSON text, `expiresAt`) |
| `POST /payments/{id}/simulate` | `{ action: "pay" | "cancel" }`, while the site is not live |
| `POST /staff/sessions` | `{ role, pin }`: `{ token, role, expiresAt }`; then `Authorization: Bearer <token>`. Five wrong PINs for a role from one address in fifteen minutes: `TOO_MANY_ATTEMPTS` with `Retry-After` |
| `GET /staff/gift-cards/{code}`, `POST /staff/gift-cards/{code}/redemptions` | the desk: look a card up, take a session from a service card or pack, or `{ amount }` from an amount card's balance (all that is left without one); `INSUFFICIENT_BALANCE` when it has less |
| `GET /staff/members/{code}` | look a member up |
| `PUT /staff/schedule` | (admin) the opening hours in force |

Unchanged and outside v1: the payment provider's webhook (`/api/payments/webhook`), the calendar feed for the owner, the sitemap, robots and health routes, and the owner's pages for promotions, member plans and free gifts, which stay on the website.

## What the components must add

- **opening-hours, appointment-slots:** the bookable days of a month without reading a calendar.
