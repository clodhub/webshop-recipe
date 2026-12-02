#!/usr/bin/env python3
"""Writes recipe.json for pkg:clod/com.clodhub/webshop-recipe (component-standard.md, "Recipe evaluation rules" and "Recipe slots and component classes").

Names, versions, port ids and which requirements are optional come from each component.json; connections are derived from
the manifests. Slots, settings, questions, jobs and answer sets are written below. clod's evaluator (clod.recipe) evaluates it.
Usage: python3 -B authoring/make_recipe.py
"""
import json
import os
import sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent.parent
# The shared workspace: the components and classes beside clod/, ours listed in library.json.
WORKSPACE = HERE.parent.parent
COMPONENTS = WORKSPACE / "components"
CLASSES = WORKSPACE / "classes"
sys.path.insert(0, os.environ.get("CLOD_CHECKOUT") or str(WORKSPACE / "clod"))
from clod.model import DEFAULT_NAMESPACE, PACKAGE_PREFIX, canonical, digest, short_name  # noqa: E402
PREFIX = PACKAGE_PREFIX + DEFAULT_NAMESPACE

VERSION = "0.3.0"
APPLICATION = "application"

# slot id -> preferred component. The slot id is the class's short name.
SLOTS = {
    "records": "mongodb-records", "money": "money", "shop-catalogue": "shop-catalogue", "translations": "translations",
    "theme": "theme-noir", "site-metadata": "site-metadata", "site-host": "site-host", "cookie-consent": "cookie-consent",
    "staff-access": "staff-access", "opening-hours": "opening-hours", "mail": "resend-mail", "payments": "stripe-payments",
    "calendar": "records-calendar", "basket": "basket", "appointment-slots": "appointment-slots", "booking-policy": "booking-policy",
    "reservations": "reservations", "home-visits": "home-visits", "fair-shuffle": "fair-shuffle", "voucher-codes": "voucher-codes",
    "gift-cards": "gift-cards", "email-verification": "email-verification", "promotions": "promotions", "member-pricing": "member-pricing",
    "icons": "lucide-icons", "files": "filesystem-objects", "forms": "radix-forms",
}
# The slots whose id is not their class's short name: slot id -> class short name.
CLASS_OF = {"icons": "icon-collection", "files": "object-storage", "forms": "form"}
# Components that can fill a slot besides its preferred one (job candidates).
ALTERNATIVES = {"records": ["memory-records"], "calendar": ["google-calendar"], "icons": ["tabler-icons"], "files": ["s3-objects"],
                "forms": ["base-forms"], "theme": ["theme-ivory", "theme-sage"]}
# The looks: each is a component of theme-class, and the look answer selects one through the look job.
LOOKS = ["noir", "ivory", "sage"]

BOOKING = "booking"
SELLING = "booking || giftCards || promotions"
# Email verification confirms a buyer's address for gift cards and packs, and any customer's address for the apps' wallet.
WALLET = "booking || giftCards || promotions || memberPricing"
CODES = WALLET
INCLUDED_WHEN = {
    "mail": "booking || giftCards || promotions || memberPricing",
    "payments": SELLING,
    "calendar": BOOKING, "basket": BOOKING, "appointment-slots": BOOKING, "booking-policy": BOOKING, "reservations": BOOKING,
    "home-visits": "booking && homeVisits",
    "fair-shuffle": CODES, "voucher-codes": CODES,
    "gift-cards": "giftCards || promotions", "email-verification": WALLET,
    "promotions": "promotions",
    "member-pricing": "memberPricing",
    "files": "files",
    # The staff desk's gift card lookup is the one form.
    "forms": "giftCards || promotions",
}

# Settings fixed by the recipe's author; anything a question sets is in QUESTIONS, and no secret reference is written here.
CONFIGURATION = {
    "fair-shuffle": {"source": "secure"},
    "records": {"database": "shop"},
}

LANGUAGES = ["en", "es", "fr", "de"]
CURRENCIES = ["EUR", "GBP", "USD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "CAD", "AUD", "NZD"]
# The schema.org types site-metadata accepts, LocalBusiness first, without the shops that sell goods (below Store) and the
# places to eat and drink (below FoodEstablishment): clodhub.com takes at most 100 options for a choice.
GOODS_AND_FOOD = {
    "AutoPartsStore", "BikeStore", "BookStore", "ClothingStore", "ComputerStore", "ConvenienceStore", "DepartmentStore", "ElectronicsStore",
    "Florist", "FurnitureStore", "GardenStore", "GroceryStore", "HardwareStore", "HobbyShop", "HomeGoodsStore", "JewelryStore",
    "LiquorStore", "MensClothingStore", "MobilePhoneStore", "MovieRentalStore", "MusicStore", "OfficeEquipmentStore", "OutletStore",
    "PawnShop", "PetStore", "ShoeStore", "SportingGoodsStore", "TireShop", "ToyStore", "WholesaleStore",
    "Bakery", "BarOrPub", "Brewery", "CafeOrCoffeeShop", "Distillery", "FastFoodRestaurant", "IceCreamShop", "Restaurant", "Winery",
}
BUSINESS_TYPES = ["LocalBusiness"] + [name for name in json.loads((CLASSES / "site-metadata-class" / "site-metadata.json").read_text(encoding="utf-8"))
                                      ["components"]["schemas"]["BusinessType"]["enum"] if name != "LocalBusiness" and name not in GOODS_AND_FOOD]
LIVE_SELLING = f"live && ({SELLING})"
# Conditions name the hosting choices positively: clod reads an unanswered question as its zero value (""), and
# `hosting != 'own-hardware'` would then hold before hosting is answered.
PROVIDER = "hosting in ['netlify', 'vercel']"
MONGODB = f"{PROVIDER} || database == 'mongodb'"


def ref(question_id):
    return {"ref": question_id}


QUESTIONS = [
    {"id": "shopName", "ask": "required", "question": "What is the shop called?",
     "askAgent": "Take it from the request or the owner's current website. It is written into content/shop.json (name and legalName), not into a setting, so any characters are allowed.",
     "type": "text", "effects": []},
    {"id": "languages", "ask": "unless-settled", "question": "Which languages should the site offer: English, Spanish, French, German?",
     "askAgent": "The languages of the shop's customers; the site has text for en, es, fr and de. The owner's content (services, pages) must be written in each.",
     "type": "set", "options": LANGUAGES, "default": ["en"], "effects": [{"sets": {"translations.languages": "$answer"}}]},
    {"id": "defaultLanguage", "ask": "default", "question": "Which language is shown at the site's plain address (the others get /<language>/)?",
     "askAgent": "The first of the languages unless the owner says otherwise; it must be one of the languages answer.",
     "type": "choice", "options": LANGUAGES, "default": "en", "effects": [{"sets": {"application.defaultLanguage": "$answer"}}]},
    {"id": "currency", "ask": "unless-settled", "question": "In which currency are the prices?",
     "askAgent": "The currency of the shop's country; prices in the content files are written in it.",
     "type": "choice", "options": CURRENCIES, "default": "EUR",
     "effects": [{"sets": {"money.currency": "$answer", "payments.currency": {"map": {c: c.lower() for c in CURRENCIES}}}}]},
    {"id": "look", "ask": "default", "question": "Which look: noir (dark with a gold accent), ivory (light and warm) or sage (light with green)?",
     "askAgent": "Match the owner's brand or current site: dark brands noir, light ones ivory or sage.",
     "type": "choice", "options": LOOKS, "default": "noir", "effects": []},
    {"id": "accentColour", "ask": "default", "question": "Which accent colour, written hex and six hexadecimal digits (for example hex C9A84C)? It must read clearly on the look's background: a dark colour on ivory or sage, a light one on noir. Leave empty for the look's own.",
     "askAgent": "The brand colour as `hex RRGGBB`; empty keeps the look's own. It and its derived hover and pressed colours must read at 4.5:1 on the look's background: a dark accent on ivory or sage, a light one on noir. A refused accent stops the build with `UnreadableTheme`; ask for another, or leave it empty.",
     "type": "text", "default": "", "effects": [{"sets": {"theme.primaryColour": "$answer"}}]},
    {"id": "icons", "ask": "default", "question": "Which icon set should the site draw its icons from: lucide or tabler?",
     "askAgent": "Two open-source sets of outline icons; the site uses the same few from either (menu, close, back, booking, basket, "
                 "confirmation). Take lucide unless the owner prefers tabler's drawing.",
     "type": "choice", "options": ["lucide", "tabler"], "default": "lucide", "effects": []},
    {"id": "forms", "ask": "default", "question": "Which form controls should the staff desk use: radix or base?",
     "askAgent": "Two open-source sets of accessible form controls, Radix and Base UI; the gift card desk's lookup is drawn with either, "
                 "in the shop's look. Take radix unless the owner prefers base.",
     "askWhen": "giftCards || promotions", "type": "choice", "options": ["radix", "base"], "default": "radix", "effects": []},
    {"id": "businessType", "ask": "default", "question": "What kind of business is it, for search engines?",
     "askAgent": "The closest schema.org type below LocalBusiness for the shop's trade, such as AutoRepair, Dentist, ProfessionalService or Store; LocalBusiness when none fits.",
     "type": "choice", "options": BUSINESS_TYPES, "default": "LocalBusiness", "effects": [{"sets": {"site-metadata.businessType": "$answer"}}]},
    {"id": "booking", "ask": "unless-settled", "question": "Should customers book appointments online, with a deposit?",
     "askAgent": "Yes for a business that works by appointment (a workshop, a practice, a tutor); no for a shop that only shows its services.",
     "type": "boolean", "default": True, "effects": [{"sets": {"application.booking": "$answer"}}]},
    {"id": "depositPercent", "ask": "default", "question": "What share of the price is paid as a deposit when booking (0 to 100 percent)?",
     "askAgent": "0 takes no payment at booking; 100 takes the full price. A booking with nothing to pay (0, or a gift card that covers the deposit) waits for the customer to confirm their email address with a code.",
     "askWhen": BOOKING,
     "type": "integer", "min": 0, "max": 100, "default": 50, "effects": [{"sets": {"booking-policy.depositPercent": "$answer"}}]},
    {"id": "freeCancellationHours", "ask": "default", "question": "Up to how many hours before an appointment can customers cancel with a full refund?",
     "askAgent": "Hours; later cancellations keep the deposit.", "askWhen": BOOKING,
     "type": "integer", "min": 0, "max": 336, "default": 24, "effects": [{"sets": {"booking-policy.freeCancellationHours": "$answer"}}]},
    {"id": "leadDays", "ask": "default", "question": "How many days ahead must a booking be made (0 allows same-day bookings)?",
     "askAgent": "Days counted on the shop's own calendar.", "askWhen": BOOKING,
     "type": "integer", "min": 0, "max": 60, "default": 1, "effects": [{"sets": {"opening-hours.leadDays": "$answer"}}]},
    {"id": "homeVisits", "ask": "default", "question": "Do you also visit customers at home for some services?",
     "askAgent": "Yes when the owner travels to customers; the services offered at home are listed in content/shop.json, and the shop's map position (the position answer) is needed.", "askWhen": BOOKING,
     "type": "boolean", "default": False, "effects": [{"sets": {"application.homeVisits": "$answer"}}]},
    {"id": "homeVisitRadiusKm", "ask": "default", "question": "How far from the shop do you travel, in kilometres?",
     "askAgent": "The service area's radius.", "askWhen": "booking && homeVisits",
     "type": "integer", "min": 1, "max": 200, "default": 25, "effects": [{"sets": {"home-visits.radiusKm": "$answer"}}]},
    {"id": "homeVisitFee", "ask": "default", "question": "What is the call-out fee for a home visit, in cents (or the currency's smallest unit)?",
     "askAgent": "For example 5000 for 50.00; 0 for none.", "askWhen": "booking && homeVisits",
     "type": "integer", "min": 0, "max": 1000000, "default": 5000, "effects": [{"sets": {"home-visits.calloutFee": "$answer"}}]},
    {"id": "giftCards", "ask": "default", "question": "Should customers buy gift cards online (an amount, or a chosen service)?",
     "askAgent": "Yes unless the owner does not want gift cards. Tell the owner that a card bought for someone else also stays in the buyer's wallet: the buyer can see its code and spend it.",
     "type": "boolean", "default": True,
     "effects": [{"sets": {"application.giftCards": "$answer"}}]},
    {"id": "promotions", "ask": "default", "question": "Should you be able to offer promotions: packs of sessions at a discount?",
     "askAgent": "Yes unless the owner does not want them; staff create promotions on the site.", "type": "boolean", "default": True,
     "effects": [{"sets": {"application.promotions": "$answer"}}]},
    {"id": "memberPricing", "ask": "default", "question": "Do you give some customers (members, partners, staff) their own prices?",
     "askAgent": "Yes when the owner has members, partner companies or loyalty prices; staff approve each member.", "type": "boolean", "default": False,
     "effects": [{"sets": {"application.memberPricing": "$answer"}}]},
    {"id": "files", "ask": "default", "question": "Should staff upload pictures and documents (PNG, JPEG, WebP or PDF) for the site's pages to show?",
     "askAgent": "Yes when the owner wants to put pictures or documents on the site from its staff pages. On the owner's machine they are kept "
                 "in the shop's folder; on Netlify or Vercel they need an S3-compatible storage bucket (part 2, \"Shop files\").",
     "type": "boolean", "default": False, "effects": []},
    {"id": "scale", "ask": "unless-settled", "question": "How busy will the site be: small (up to 20 visitors at once), medium (up to 200) or large (up to 2,000)?",
     "askAgent": "A single shop is small; a chain or a busy city shop medium; large only with heavy marketing. It chooses the hosting and database plans.",
     "type": "choice", "options": ["small", "medium", "large"], "default": "small", "effects": []},
    {"id": "hosting", "ask": "required", "question": "Where will the site run: on your own machine, on Netlify or on Vercel?",
     "askAgent": "own-hardware is a computer the owner keeps on (with a public address and TLS); netlify and vercel are hosting providers (Vercel's free plan is not allowed for a business). Ask unless the request names one.",
     "type": "choice", "options": ["own-hardware", "netlify", "vercel"], "effects": []},
    {"id": "siteAddress", "ask": "unless-settled", "question": "At which address will the site be served (for example https://www.yourshop.com)?",
     "askAgent": "Keep http://localhost:3000 to try it on this computer; otherwise the owner's https address.", "askWhen": "hosting == 'own-hardware'",
     "type": "text", "default": "http://localhost:3000",
     "effects": [{"sets": {"site-host.siteAddress": "$answer", "application.siteAddress": "$answer"}}]},
    {"id": "publicAddress", "ask": "required", "question": "At which https address will the site be served (for example https://www.yourshop.com)?",
     "askAgent": "The address customers will type; the provider's own address (https://<name>.netlify.app, https://<name>.vercel.app) until the owner's domain is connected.",
     "askWhen": PROVIDER, "type": "text",
     "effects": [{"sets": {"site-host.siteAddress": "$answer", "application.siteAddress": "$answer"}}]},
    {"id": "hostingAccount", "ask": "required", "question": "Under which name is your hosting account's access key kept in your secret store?",
     "askAgent": "A reference name (lower-case letters, digits, hyphens), never the key.", "askWhen": PROVIDER,
     "type": "secretRef", "effects": [{"sets": {"site-host.accountReference": ref("hostingAccount")}}]},
    {"id": "database", "ask": "default", "question": "On your own machine, keep the shop's records in a file (memory, for the small scale only) or in MongoDB?",
     "askAgent": "memory needs nothing installed and holds the small scale only (up to 20 visitors at once); mongodb for anything larger or a shop that already runs MongoDB.",
     "askWhen": "hosting == 'own-hardware'", "type": "choice", "options": ["memory", "mongodb"], "default": "memory", "effects": []},
    {"id": "databaseSecret", "ask": "required", "question": "Under which name is your MongoDB connection address kept in your secret store?",
     "askAgent": "A reference name, never the address; the site reads the address from MONGODB_URI.", "askWhen": MONGODB,
     "type": "secretRef", "effects": [{"sets": {"records.uri": ref("databaseSecret")}}]},
    {"id": "calendar", "ask": "default", "question": "Keep bookings in the shop's own calendar, or in Google Calendar?",
     "askAgent": "shop needs no account (the owner subscribes to its calendar feed); google when the owner already plans in Google Calendar.",
     "askWhen": BOOKING, "type": "choice", "options": ["shop", "google"], "default": "shop", "effects": []},
    {"id": "googleKey", "ask": "required", "question": "Under which name is your Google service account's private key kept in your secret store?",
     "askAgent": "A reference name, never the key.", "askWhen": "booking && calendar == 'google'",
     "type": "secretRef", "effects": [{"sets": {"calendar.privateKey": ref("googleKey")}}]},
    {"id": "live", "ask": "unless-settled", "question": "Is the site going live now, taking real payments and sending real email? Answer no to try it first.",
     "askAgent": "No for a first build or a trial: payments and email are simulated. Yes once the owner has the accounts.",
     "type": "boolean", "default": False, "effects": [{"sets": {"application.live": "$answer"}}]},
    {"id": "paymentKey", "ask": "required", "question": "Under which name is your Stripe secret key kept in your secret store?",
     "askAgent": "A reference name, never the key.", "askWhen": LIVE_SELLING, "type": "secretRef",
     "effects": [{"sets": {"payments.secretKey": ref("paymentKey")}}]},
    {"id": "paymentWebhookSecret", "ask": "required", "question": "Under which name is your Stripe webhook signing secret kept in your secret store?",
     "askAgent": "A reference name, never the secret.", "askWhen": LIVE_SELLING, "type": "secretRef",
     "effects": [{"sets": {"payments.webhookSecret": ref("paymentWebhookSecret")}}]},
    {"id": "mailKey", "ask": "required", "question": "Under which name is your Resend API key kept in your secret store?",
     "askAgent": "A reference name, never the key.", "askWhen": "live && (booking || giftCards || promotions || memberPricing)", "type": "secretRef",
     "effects": [{"sets": {"mail.apiKey": ref("mailKey")}}]},
    {"id": "adminPin", "ask": "required", "question": "Under which name is the admin PIN kept in your secret store?",
     "askAgent": "A reference name, never the PIN. The admin PIN manages promotions, members, gifts and opening hours.", "askWhen": "live",
     "type": "secretRef", "effects": [{"sets": {"staff-access.adminPin": ref("adminPin")}}]},
    {"id": "staffPin", "ask": "required", "question": "Under which name is the staff PIN kept in your secret store?",
     "askAgent": "A reference name, never the PIN. The staff PIN looks up and redeems gift cards.", "askWhen": "live",
     "type": "secretRef", "effects": [{"sets": {"staff-access.staffPin": ref("staffPin")}}]},
    {"id": "signingSecret", "ask": "required", "question": "Under which name is the shop's signing secret kept in your secret store?",
     "askAgent": "A reference name, never the secret. The secret signs staff sessions and confirmed email addresses: a random value "
                 "of at least 32 characters, such as the output of openssl rand -base64 32.", "askWhen": "live",
     "type": "secretRef", "effects": [{"sets": {"staff-access.sessionSecret": ref("signingSecret"),
                                                "email-verification.tokenSecret": ref("signingSecret")}}]},
    {"id": "contactEmail", "ask": "unless-settled", "question": "Which email address should customers write to?",
     "askAgent": "Written into content/shop.json (email); the mail sender address is set in the server's environment (EMAIL_FROM, EMAIL_BUSINESS).",
     "type": "text", "default": "", "effects": []},
    {"id": "phone", "ask": "default", "question": "Which phone number should the site show (with the country code)?",
     "askAgent": "Written into content/shop.json (phone, and whatsapp when the owner uses it).", "type": "text", "default": "", "effects": []},
    {"id": "address", "ask": "unless-settled", "question": "What is the shop's street address?",
     "askAgent": "Written into content/shop.json (address); empty for a business without premises.", "type": "text", "default": "", "effects": []},
    {"id": "position", "ask": "unless-settled", "question": "Where is the shop on the map: its latitude and longitude (for example 40.4168, -3.7038)?",
     "askAgent": "Decimal degrees, latitude first, from a map of the shop's address; never invent one. Written into content/shop.json (geo). "
                 "Home visits are measured from it: with home visits on and no position, npm run build stops.",
     "askWhen": "booking && homeVisits", "type": "text", "default": "", "effects": []},
    {"id": "timeZone", "ask": "unless-settled", "question": "In which time zone is the shop (for example Europe/Madrid)?",
     "askAgent": "The IANA zone of the shop's address; written into content/shop.json (timeZone and hours.timeZone). Bookings are made on this clock.",
     "type": "text", "default": "Europe/London", "effects": []},
]

SCALE = {"question": "scale", "bands": [
    {"id": "small", "label": "small: up to 20 visitors at the same time", "load": {"concurrentPeople": 20, "requestsPerDay": 5000, "storedMegabytes": 100}},
    {"id": "medium", "label": "medium: up to 200 visitors at the same time", "load": {"concurrentPeople": 200, "requestsPerDay": 100000, "storedMegabytes": 1000}},
    {"id": "large", "label": "large: up to 2,000 visitors at the same time", "load": {"concurrentPeople": 2000, "requestsPerDay": 1000000, "storedMegabytes": 10000}},
]}

JOBS = [
    {"id": "hosting", "slot": "site-host", "overrideQuestion": "hosting",
     "candidates": [{"component": f"{PREFIX}/site-host", "profile": p} for p in ("own-hardware", "netlify-free", "netlify-personal", "vercel-pro")]},
    {"id": "records", "slot": "records", "candidates": [
        {"component": f"{PREFIX}/memory-records", "profile": "own-hardware", "includedWhen": "hosting == 'own-hardware' && database == 'memory'"},
        {"component": f"{PREFIX}/mongodb-records", "profile": "own-hardware", "includedWhen": "hosting == 'own-hardware' && database == 'mongodb'"},
        {"component": f"{PREFIX}/mongodb-records", "profile": "atlas-free", "includedWhen": MONGODB},
        {"component": f"{PREFIX}/mongodb-records", "profile": "atlas-flex", "includedWhen": MONGODB},
        {"component": f"{PREFIX}/mongodb-records", "profile": "atlas-dedicated", "includedWhen": MONGODB},
    ]},
    {"id": "calendar", "slot": "calendar", "overrideQuestion": "calendar",
     "candidates": [{"component": f"{PREFIX}/records-calendar", "profile": "shop"}, {"component": f"{PREFIX}/google-calendar", "profile": "google"}]},
    # The icon sets, the stores and the form controls each have one profile, `any`, which an answer cannot name: each candidate
    # says when it applies.
    {"id": "icons", "slot": "icons", "candidates": [
        {"component": f"{PREFIX}/lucide-icons", "profile": "any", "includedWhen": "icons == 'lucide'"},
        {"component": f"{PREFIX}/tabler-icons", "profile": "any", "includedWhen": "icons == 'tabler'"},
    ]},
    {"id": "files", "slot": "files", "candidates": [
        {"component": f"{PREFIX}/filesystem-objects", "profile": "any", "includedWhen": "hosting == 'own-hardware'"},
        {"component": f"{PREFIX}/s3-objects", "profile": "any", "includedWhen": PROVIDER},
    ]},
    {"id": "forms", "slot": "forms", "candidates": [
        {"component": f"{PREFIX}/radix-forms", "profile": "any", "includedWhen": "forms == 'radix'"},
        {"component": f"{PREFIX}/base-forms", "profile": "any", "includedWhen": "forms == 'base'"},
    ]},
    {"id": "look", "slot": "theme",
     "candidates": [{"component": f"{PREFIX}/theme-{look}", "profile": "any", "includedWhen": f"look == '{look}'"} for look in LOOKS]},
]

DEFAULT_ANSWERS = {
    "shopName": "Example Shop", "languages": ["en"], "defaultLanguage": "en", "currency": "EUR", "look": "noir", "accentColour": "", "icons": "lucide", "forms": "radix",
    "businessType": "LocalBusiness", "booking": True, "depositPercent": 50, "freeCancellationHours": 24, "leadDays": 1, "homeVisits": False,
    "giftCards": True, "promotions": True, "memberPricing": False, "files": False, "scale": "small", "hosting": "own-hardware", "siteAddress": "http://localhost:3000",
    "database": "memory", "calendar": "shop", "live": False, "contactEmail": "hello@example.com", "phone": "", "address": "", "timeZone": "Europe/London",
}
LIVE_REFERENCES = {"paymentKey": "shop-stripe-key", "paymentWebhookSecret": "shop-stripe-webhook", "mailKey": "shop-resend-key",
                   "adminPin": "shop-admin-pin", "staffPin": "shop-staff-pin", "signingSecret": "shop-signing-secret"}


def answers(**changes):
    merged = {**DEFAULT_ANSWERS, **changes}
    if merged.get("live"):
        merged.update({k: v for k, v in LIVE_REFERENCES.items() if k not in changes})
        if not (merged["booking"] or merged["giftCards"] or merged["promotions"]):
            merged.pop("paymentKey"), merged.pop("paymentWebhookSecret")
    if merged["hosting"] != "own-hardware":
        merged.setdefault("hostingAccount", "shop-hosting-key")
        merged.pop("database", None)
        merged["publicAddress"] = merged.pop("siteAddress")
    if merged["hosting"] != "own-hardware" or merged.get("database") == "mongodb":
        merged.setdefault("databaseSecret", "shop-mongodb-uri")
    if merged["booking"] and merged.get("calendar") == "google":
        merged.setdefault("googleKey", "shop-google-key")
    return merged


ANSWER_SETS = [
    {"id": "shop-on-own-machine", "answers": answers()},
    {"id": "spanish-on-netlify", "answers": answers(hosting="netlify", live=True, languages=["es", "en"], defaultLanguage="es", currency="EUR",
                                                    businessType="ProfessionalService", calendar="google", siteAddress="https://www.example-shop.es",
                                                    shopName="Tienda Ejemplo", timeZone="Europe/Madrid")},
    {"id": "practice-on-vercel-medium", "answers": answers(hosting="vercel", scale="medium", live=True, look="ivory", currency="GBP",
                                                           businessType="MedicalBusiness", memberPricing=True, siteAddress="https://practice.example.org")},
    {"id": "brochure-only", "answers": answers(booking=False, giftCards=False, promotions=False, look="sage")},
    {"id": "gift-cards-only", "answers": answers(booking=False, promotions=False, languages=["en", "fr"], forms="base")},
    {"id": "home-visits", "answers": answers(homeVisits=True, homeVisitRadiusKm=15, homeVisitFee=3000, position="47.3769, 8.5417", languages=["en", "de"],
                                             currency="CHF", icons="tabler")},
    {"id": "members-and-mongodb-on-own-machine", "answers": answers(memberPricing=True, database="mongodb", accentColour="hex D4A843", files=True)},
    {"id": "large-on-vercel", "answers": answers(hosting="vercel", scale="large", live=True, languages=["en", "es", "fr", "de"], siteAddress="https://shop.example.net")},
    {"id": "no-deposit", "answers": answers(depositPercent=0, giftCards=False, promotions=False, leadDays=0)},
    {"id": "files-on-netlify-trial", "answers": answers(hosting="netlify", files=True, booking=False, giftCards=False, promotions=False,
                                                        siteAddress="https://example-shop.netlify.app")},
]


EXAMPLE_ANSWERS = ("shop-on-own-machine", "spanish-on-netlify", "brochure-only")


def read(path):
    return json.loads(Path(path).read_text())


def slot_class(slot):
    """Exact reference to the independent class contract."""
    descriptor = read(CLASSES / f"{CLASS_OF.get(slot, slot)}-class" / "class.json")
    return {"name": descriptor["name"], "version": descriptor["version"], "digest": digest(canonical(descriptor))}


def connections_from(manifests, application):
    """One connection per requirement whose provider is in the recipe; a requirement nobody provides must be optional."""
    providers = {}
    for slot, manifest in manifests.items():
        for port in manifest["provides"]:
            providers.setdefault(port["type"], []).append((slot, port["id"]))
    out = []
    for consumer, manifest in list(manifests.items()) + [(APPLICATION, application)]:
        for port in manifest["requires"]:
            found = [p for p in providers.get(port["type"], []) if p[0] != consumer]
            if not found and port.get("optional"):
                continue
            if len(found) != 1:
                raise SystemExit(f"{consumer}.{port['id']} ({port['type']}): providers {found}")
            out.append({"source": {"instance": found[0][0], "port": found[0][1]}, "target": {"instance": consumer, "port": port["id"]}})
    for connection in out:
        target, source = connection["target"], connection["source"]["instance"]
        requirement = next(p for p in (application if target["instance"] == APPLICATION else manifests[target["instance"]])["requires"] if p["id"] == target["port"])
        if target["instance"] == APPLICATION:
            assert bool(requirement.get("optional")) == (INCLUDED_WHEN.get(source) is not None), f"application.{requirement['id']}: optional flag disagrees with {source}'s includedWhen"
    return out


def main():
    manifests = {slot: read(COMPONENTS / name / "component.json") for slot, name in SLOTS.items()}
    for slot, names in ALTERNATIVES.items():
        for name in names:
            read(COMPONENTS / name / "component.json")
    application = read(HERE / "component.json")
    # A candidate other than its slot's preferred component names its version (clod.recipe.candidate_key).
    jobs = json.loads(json.dumps(JOBS))
    for job in jobs:
        preferred = f"{PREFIX}/{SLOTS[job['slot']]}"
        for candidate in job["candidates"]:
            if candidate["component"] != preferred:
                candidate["version"] = read(COMPONENTS / short_name(candidate["component"]) / "component.json")["identity"]["version"]
    components = []
    for slot, name in SLOTS.items():
        identity = manifests[slot]["identity"]
        assert identity["name"] == f"{PREFIX}/{name}", identity["name"]
        components.append({"id": slot, "class": slot_class(slot), "preferred": {"name": identity["name"], "version": identity["version"]},
                           "configuration": CONFIGURATION.get(slot, {}), "includedWhen": INCLUDED_WHEN.get(slot)})
    recipe = {
        "format": 3, "name": f"{PREFIX}/webshop-recipe", "version": VERSION, "title": "Web Shop",
        "summary": "A website in one or more languages for any business that sells services by appointment: a catalogue with prices, online booking with deposits and refunds, gift cards, promotion packs, member prices, staff pages and uploads, legal pages and cookie consent, on the owner's machine, Netlify or Vercel.",
        "category": "commerce", "tags": ["shop", "booking", "appointments", "gift-cards", "promotions", "website"],
        "targets": {"client": ["web"], "server": ["own-hardware", "hosting-provider"]},
        "components": components, "jobs": jobs, "scale": SCALE, "questions": QUESTIONS,
        "connections": connections_from(manifests, application),
        "tests": {"defaultAnswers": DEFAULT_ANSWERS, "answerSets": ANSWER_SETS},
        "page": {"description": "page/description.md", "diagram": "page/diagram.svg", "screenshots": []},
        "instructions": "INSTRUCTIONS.md",
    }
    (HERE / "recipe.json").write_text(json.dumps(recipe, indent=2, ensure_ascii=False) + "\n")
    # Answer files to start from (INSTRUCTIONS.md part 3, step 3): the same answers the test answer sets evaluate.
    examples = HERE / "examples" / "answers"
    examples.mkdir(parents=True, exist_ok=True)
    for stale in examples.glob("*.json"):
        stale.unlink()
    for answer_set in ANSWER_SETS:
        if answer_set["id"] in EXAMPLE_ANSWERS:
            (examples / f"{answer_set['id']}.json").write_text(json.dumps(answer_set["answers"], indent=2, ensure_ascii=False) + "\n")
    print(f"recipe.json: {len(components)} slots, {len(recipe['connections'])} connections, {len(QUESTIONS)} questions, {len(ANSWER_SETS)} answer sets")


if __name__ == "__main__":
    main()
