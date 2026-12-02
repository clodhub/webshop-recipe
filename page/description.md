# Web Shop

A website for any business that sells services by appointment: a workshop, a practice, a repair shop, a tutor. Customers browse the services and prices, book a time and pay a deposit, buy gift cards and promotion packs, and use member prices; staff manage promotions, members, gift cards and opening hours from PIN-protected pages. It speaks the shop's languages (English, Spanish, French and German), shows legal pages and asks for cookie consent.

## What the shop gets

- **Catalogue:** services in categories, each with its prices and lengths and the sections the owner writes under headings of their own, in Markdown, one file per language.
- **Booking:** a basket of services, the shop's opening hours and its own or a Google calendar for free times, a deposit taken by Stripe, confirmation and cancellation emails with refund rules, and optional home visits within a distance with a call-out fee.
- **Gift cards and promotions:** cards for an amount or a service, bought online after the buyer's email is confirmed, and packs of sessions at a discount; a staff desk to look cards up, with Radix or Base UI form controls, and redeem sessions.
- **Member prices:** plans with a discount or fixed prices; people sign up through a link and staff approve them.
- **Files:** pictures and documents staff upload for the pages to show, kept in the shop's folder on the owner's machine or in an S3-compatible bucket on Netlify or Vercel.
- **Site:** a dark or light look with the shop's own accent colour, icons from Lucide or Tabler, search, page titles and structured data for search engines, a sitemap, legal pages and a cookie banner.

## Where it runs

On the owner's own computer (records in a file, or MongoDB), on Netlify or on Vercel (records in MongoDB Atlas). Payments and email are simulated until the owner answers that the site goes live, so it can be tried with no accounts at all.

## Questions

The recipe asks for the shop's name, languages, currency, look, which features it offers, its booking rules, where it runs and the names under which its keys are kept; the agent writes the shop's own content (services, pages, contact details, hours) into `content/`, in place of the example's placeholders, which a live shop refuses to build with.
