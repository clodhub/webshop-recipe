#!/usr/bin/env python3.12
"""Write the recipe's example content: Example Shop, a placeholder shop in English, Spanish, French and German, with lorem
ipsum texts, example categories and services, and neutral placeholder images.

Usage: python3.12 -B recipes/webshop/authoring/make_example_content.py [--check]

Writes implementation/content/ (shop.json, the catalogue, the about page and the legal pages) and the images under
implementation/public/images/example/ and implementation/public/images/catalogue/; files of those folders it does not write
are removed. Every example file carries a placeholder marker: a first line `<!-- placeholder: ... -->` in Markdown, a
`_placeholder` field in JSON, and a `placeholder` text chunk in each PNG. The content step refuses to build a live shop while a
file it reads keeps one (implementation/scripts/placeholder-rule.ts). Running it again writes the same bytes; --check writes
nothing and fails when a file would change.
"""
import argparse
import io
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw
from PIL.PngImagePlugin import PngInfo

sys.dont_write_bytecode = True
RECIPE = Path(__file__).resolve().parent.parent
APP = RECIPE / "implementation"
CONTENT = APP / "content"
IMAGES = APP / "public" / "images"
OWNED = [CONTENT, IMAGES / "example", IMAGES / "catalogue"]
LANGUAGES = ["en", "es", "fr", "de"]

MARKDOWN_MARKER = "<!-- placeholder: example content. Replace this file with the shop's own, or remove it, then delete this line. -->"
JSON_MARKER = "Example content: replace the values with the shop's own, then delete this field."
IMAGE_MARKER = "Example image: replace it with the shop's own."

LOREM = [
    "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt.",
    "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip.",
    "Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore.",
    "Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt.",
    "Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque.",
    "Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit.",
    "Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur.",
    "At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis.",
    "Nam libero tempore, cum soluta nobis est eligendi optio cumque nihil impedit.",
    "Temporibus autem quibusdam et aut officiis debitis aut rerum necessitatibus.",
]
BULLETS = ["Lorem ipsum dolor sit amet", "Consectetur adipiscing elit", "Sed do eiusmod tempor", "Ut labore et dolore magna",
           "Quis nostrud exercitation", "Duis aute irure dolor", "Excepteur sint occaecat"]

# Words of the example content in each language.
WORDS = {
    "en": {"category": "Example category {n}", "service": "Example service {n}", "prices": "Prices", "length": "Length", "price": "Price",
           "minutes": "{m} minutes", "money": "€{p}", "included": "What's included", "before": "Before you come", "know": "Good to know"},
    "es": {"category": "Categoría de ejemplo {n}", "service": "Servicio de ejemplo {n}", "prices": "Precios", "length": "Duración",
           "price": "Precio", "minutes": "{m} minutos", "money": "{p} €", "included": "Qué incluye", "before": "Antes de venir",
           "know": "Conviene saber"},
    "fr": {"category": "Catégorie d'exemple {n}", "service": "Service d'exemple {n}", "prices": "Prix", "length": "Durée", "price": "Prix",
           "minutes": "{m} minutes", "money": "{p} €", "included": "Ce qui est inclus", "before": "Avant de venir", "know": "Bon à savoir"},
    "de": {"category": "Beispielkategorie {n}", "service": "Beispielleistung {n}", "prices": "Preise", "length": "Dauer", "price": "Preis",
           "minutes": "{m} Minuten", "money": "{p} €", "included": "Was enthalten ist", "before": "Bevor Sie kommen", "know": "Gut zu wissen"},
}

# The catalogue: three categories and seven services, each with its lengths and round prices in euros, and its sections as
# (heading key, paragraphs, bullets) by indexes into LOREM and BULLETS.
CATEGORIES = {1: [1, 2, 3], 2: [4, 5], 3: [6, 7]}
SERVICES = {
    1: {"options": [(30, 30), (60, 50), (90, 70)], "summary": 0, "sections": [("included", [1], [0, 1]), ("before", [2], []), ("know", [], [2])]},
    2: {"options": [(45, 40), (60, 55)], "summary": 3, "sections": [("included", [], [3, 4]), ("know", [4], [])]},
    3: {"options": [(60, 60)], "summary": 5, "sections": [("before", [6], [5, 6]), ("know", [7], [])]},
    4: {"options": [(30, 25), (60, 45)], "summary": 8, "sections": [("included", [9], []), ("before", [], [0, 2])]},
    5: {"options": [(90, 80)], "summary": 1, "sections": [("included", [2], [1, 3]), ("know", [], [4])]},
    6: {"options": [(60, 65), (90, 90)], "summary": 4, "sections": [("included", [], [5, 6, 0]), ("before", [7], []), ("know", [8], [])]},
    7: {"options": [(30, 35)], "summary": 6, "sections": [("included", [9], []), ("know", [], [1, 2])]},
}
# Items offered at home when the shop answers yes to home visits, and those the home page features.
AT_HOME = [1, 3]
FEATURED = [1, 2, 4, 6]


def slug(text):
    return "-".join("".join(ch if ch.isalnum() else " " for ch in text.lower()).split())


def item_markdown(language, number):
    words = WORDS[language]
    service = SERVICES[number]
    lines = [MARKDOWN_MARKER, f"# {words['service'].format(n=number)}", "", LOREM[service["summary"]], "", f"## {words['prices']}", "",
             f"| {words['length']} | {words['price']} |", "|---|---|"]
    lines += [f"| {words['minutes'].format(m=minutes)} | {words['money'].format(p=price)} |" for minutes, price in service["options"]]
    for key, paragraphs, bullets in service["sections"]:
        lines += ["", f"## {words[key]}"]
        for index in paragraphs:
            lines += ["", LOREM[index]]
        if bullets:
            lines += [""] + [f"- {BULLETS[index]}" for index in bullets]
    return "\n".join(lines) + "\n"


def local(text):
    return {language: text for language in LANGUAGES}


def shop_json():
    return {
        "_placeholder": JSON_MARKER,
        "format": 1,
        "name": "Example Shop",
        "legalName": "Example Shop Ltd",
        "tagline": local("Lorem ipsum dolor sit amet, consectetur adipiscing elit"),
        "description": local("Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud "
                             "exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat."),
        "email": "hello@example.com",
        "phone": "+1 202 555 0123",
        "whatsapp": "",
        "address": {"street": "1 Example Street", "city": "Example Town", "postalCode": "00000", "region": "", "country": "ES"},
        "geo": {"lat": 40.4168, "lng": -3.7038},
        "timeZone": "Europe/Madrid",
        "priceRange": "€€",
        "images": {"logo": "/images/example/logo.png", "hero": "/images/example/hero.png",
                   "heroAlt": {"en": "An example picture", "es": "Una imagen de ejemplo", "fr": "Une image d'exemple", "de": "Ein Beispielbild"}},
        "featured": [f"example-service-{n}" for n in FEATURED],
        "testimonials": [
            {"quote": local("Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt."), "name": "A. Customer", "rating": 5},
            {"quote": local("Ut enim ad minim veniam, quis nostrud exercitation."), "name": "B. Customer", "rating": 5},
            {"quote": local("Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore."), "name": "C. Customer", "rating": 5},
        ],
        "hours": {
            "timeZone": "Europe/Madrid",
            "defaultSchedule": "regular",
            "schedules": [
                {"id": "regular", "name": {"en": "Regular hours", "es": "Horario habitual", "fr": "Horaires habituels", "de": "Reguläre Öffnungszeiten"},
                 "hours": {"0": [], **{str(day): [{"open": "09:00", "close": "13:00"}, {"open": "15:00", "close": "19:00"}] for day in range(1, 6)},
                           "6": [{"open": "10:00", "close": "14:00"}]}},
                {"id": "quiet", "name": {"en": "Quiet season", "es": "Temporada tranquila", "fr": "Saison calme", "de": "Ruhige Saison"},
                 "hours": {"0": [], "1": [{"open": "11:00", "close": "18:00"}], "2": [{"open": "11:00", "close": "18:00"}], "3": [],
                           "4": [{"open": "11:00", "close": "18:00"}], "5": [{"open": "11:00", "close": "18:00"}], "6": [{"open": "10:00", "close": "14:00"}]},
                 "byAppointmentDays": [3]},
            ],
        },
        "homeVisits": {"items": [f"example-service-{n}" for n in AT_HOME]},
        "social": [],
    }


def categories_json():
    names = {"_placeholder": JSON_MARKER}
    for number in CATEGORIES:
        names[WORDS["en"]["category"].format(n=number)] = {language: WORDS[language]["category"].format(n=number) for language in LANGUAGES}
    return names


# The about page and the legal pages: their usual headings in each language, lorem ipsum under them, and the shop's details
# as %shop.*% lines, each on a line of its own so a shop without that detail shows no empty line.
REPLACE = {
    "en": "Example text: replace this page with your own, checked for your country, before the site goes live.",
    "es": "Texto de ejemplo: sustituye esta página por la tuya, revisada para tu país, antes de publicar el sitio.",
    "fr": "Texte d'exemple : remplacez cette page par la vôtre, vérifiée pour votre pays, avant la mise en ligne du site.",
    "de": "Beispieltext: Ersetzen Sie diese Seite vor dem Start der Website durch Ihre eigene, für Ihr Land geprüfte Fassung.",
}
CONTACT = {
    "en": ("Address", "Email", "Phone"), "es": ("Dirección", "Correo electrónico", "Teléfono"),
    "fr": ("Adresse", "E-mail", "Téléphone"), "de": ("Adresse", "E-Mail", "Telefon"),
}
PAGES = {
    "pages/about": {
        "title": {"en": "About us", "es": "Sobre nosotros", "fr": "À propos", "de": "Über uns"},
        "intro": "%shop.name% " + LOREM[0][0].lower() + LOREM[0][1:],
        "replace": False,
        "sections": [({"en": "What we do", "es": "Qué hacemos", "fr": "Ce que nous faisons", "de": "Was wir tun"}, [1, 2], []),
                     ({"en": "How we work", "es": "Cómo trabajamos", "fr": "Notre façon de travailler", "de": "Wie wir arbeiten"}, [], [0, 1, 2]),
                     ({"en": "Visit us", "es": "Visítanos", "fr": "Nous rendre visite", "de": "Besuchen Sie uns"}, [], "contact")],
    },
    "legal/privacy": {
        "title": {"en": "Privacy policy", "es": "Política de privacidad", "fr": "Politique de confidentialité", "de": "Datenschutzerklärung"},
        "intro": "%shop.legalName% " + LOREM[4][0].lower() + LOREM[4][1:],
        "replace": True,
        "sections": [({"en": "Who is responsible", "es": "Responsable", "fr": "Responsable du traitement", "de": "Verantwortlicher"}, [], "contact"),
                     ({"en": "What we collect and why", "es": "Qué datos recogemos y para qué", "fr": "Données collectées et finalités",
                       "de": "Welche Daten wir erheben und wozu"}, [5], [3, 4, 5]),
                     ({"en": "How long we keep it", "es": "Cuánto tiempo los conservamos", "fr": "Durée de conservation", "de": "Speicherdauer"}, [6], []),
                     ({"en": "Your rights", "es": "Tus derechos", "fr": "Vos droits", "de": "Ihre Rechte"}, [7], []),
                     ({"en": "The shop's apps", "es": "Las aplicaciones de la tienda", "fr": "Les applications de la boutique", "de": "Die Apps des Geschäfts"}, [8], [])],
    },
    "legal/terms": {
        "title": {"en": "Terms and conditions", "es": "Términos y condiciones", "fr": "Conditions générales", "de": "Allgemeine Geschäftsbedingungen"},
        "intro": None,
        "replace": True,
        "sections": [({"en": "Bookings", "es": "Reservas", "fr": "Réservations", "de": "Buchungen"}, [0], [1, 2]),
                     ({"en": "Cancellations", "es": "Cancelaciones", "fr": "Annulations", "de": "Stornierungen"}, [3], []),
                     ({"en": "Gift cards", "es": "Tarjetas regalo", "fr": "Cartes cadeaux", "de": "Gutscheine"}, [4], [3]),
                     ({"en": "Prices", "es": "Precios", "fr": "Prix", "de": "Preise"}, [5], [])],
    },
    "legal/cookies": {
        "title": {"en": "Cookie policy", "es": "Política de cookies", "fr": "Politique relative aux cookies", "de": "Cookie-Richtlinie"},
        "intro": None,
        "replace": True,
        "sections": [({"en": "What cookies are", "es": "Qué son las cookies", "fr": "Qu'est-ce qu'un cookie", "de": "Was Cookies sind"}, [6], []),
                     ({"en": "Essential cookies", "es": "Cookies esenciales", "fr": "Cookies essentiels", "de": "Notwendige Cookies"}, [7], []),
                     ({"en": "Analytics and marketing cookies", "es": "Cookies de análisis y marketing", "fr": "Cookies d'analyse et de marketing",
                       "de": "Analyse- und Marketing-Cookies"}, [8], []),
                     ({"en": "Managing cookies", "es": "Gestionar las cookies", "fr": "Gérer les cookies", "de": "Cookies verwalten"}, [9], [])],
    },
    "legal/legal-notice": {
        "title": {"en": "Legal notice", "es": "Aviso legal", "fr": "Mentions légales", "de": "Impressum"},
        "intro": None,
        "replace": True,
        "sections": [({"en": "Owner of the site", "es": "Titular del sitio", "fr": "Éditeur du site", "de": "Anbieter"}, [], "owner"),
                     ({"en": "Liability", "es": "Responsabilidad", "fr": "Responsabilité", "de": "Haftung"}, [1], []),
                     ({"en": "Intellectual property", "es": "Propiedad intelectual", "fr": "Propriété intellectuelle", "de": "Urheberrecht"}, [2], [])],
    },
}


def page_markdown(page, language):
    lines = [MARKDOWN_MARKER, f"# {page['title'][language]}", ""]
    if page["replace"]:
        lines += [REPLACE[language], ""]
    if page["intro"]:
        lines += [page["intro"], ""]
    address, email, phone = CONTACT[language]
    for heading, paragraphs, bullets in page["sections"]:
        lines += [f"## {heading[language]}", ""]
        for index in paragraphs:
            lines += [LOREM[index], ""]
        if bullets == "contact":
            lines += [f"- {address}: %shop.address%", f"- {email}: %shop.email%", f"- {phone}: %shop.phone%", ""]
        elif bullets == "owner":
            lines += ["- %shop.legalName%", f"- {address}: %shop.address%", f"- {email}: %shop.email%", f"- {phone}: %shop.phone%", ""]
        elif bullets:
            lines += [f"- {BULLETS[index]}" for index in bullets] + [""]
    return "\n".join(lines).rstrip("\n") + "\n"


# Placeholder images: soft greys with the usual picture symbol (a sun over two hills), drawn four times larger and reduced so
# the edges are smooth. Greyscale PNGs, with the marker as a text chunk and nothing that changes from run to run.
SCALE = 4


def picture(width, height, tone):
    big = Image.new("L", (width * SCALE, height * SCALE), tone)
    draw = ImageDraw.Draw(big)
    ink = tone - 38
    side = min(width, height) * SCALE * 0.42
    left, top = (width * SCALE - side * 1.25) / 2, (height * SCALE - side) / 2
    box = (left, top, left + side * 1.25, top + side)
    radius = side * 0.08
    draw.rounded_rectangle(box, radius=radius, outline=ink, width=max(2, int(side * 0.045)))
    inner_left, inner_top, inner_right, inner_bottom = box[0] + side * 0.1, box[1] + side * 0.1, box[2] - side * 0.1, box[3] - side * 0.1
    sun = side * 0.11
    sun_x, sun_y = inner_left + (inner_right - inner_left) * 0.72, inner_top + side * 0.2
    draw.ellipse((sun_x - sun, sun_y - sun, sun_x + sun, sun_y + sun), fill=ink)
    draw.polygon([(inner_left, inner_bottom), (inner_left + (inner_right - inner_left) * 0.38, inner_top + side * 0.3),
                  (inner_left + (inner_right - inner_left) * 0.7, inner_bottom)], fill=ink)
    draw.polygon([(inner_left + (inner_right - inner_left) * 0.45, inner_bottom), (inner_left + (inner_right - inner_left) * 0.72, inner_top + side * 0.47),
                  (inner_right, inner_bottom)], fill=ink + 14)
    return big.resize((width, height), Image.LANCZOS)


def mark(width, tone):
    """The logo: a square mark of two overlapping rings and a dot, no letters."""
    big = Image.new("L", (width * SCALE, width * SCALE), 255)
    draw = ImageDraw.Draw(big)
    size = width * SCALE
    draw.rounded_rectangle((0, 0, size - 1, size - 1), radius=size * 0.22, fill=tone)
    ink = tone - 70
    ring = size * 0.2
    stroke = int(size * 0.055)
    for x in (size * 0.4, size * 0.6):
        draw.ellipse((x - ring, size / 2 - ring, x + ring, size / 2 + ring), outline=ink, width=stroke)
    dot = size * 0.06
    draw.ellipse((size / 2 - dot, size / 2 - dot, size / 2 + dot, size / 2 + dot), fill=ink)
    return big.resize((width, width), Image.LANCZOS)


def png(image):
    info = PngInfo()
    info.add_text("placeholder", IMAGE_MARKER)
    out = io.BytesIO()
    image.save(out, format="PNG", pnginfo=info, compress_level=9)
    return out.getvalue()


TONES = [232, 226, 236, 229, 223, 234, 228, 231, 225, 235]


def images():
    files = {IMAGES / "example" / "hero.png": png(picture(1280, 720, 230)), IMAGES / "example" / "logo.png": png(mark(256, 222))}
    for number in CATEGORIES:
        files[IMAGES / "catalogue" / "categories" / f"example-category-{number}.png"] = png(picture(800, 600, TONES[number]))
    for number in SERVICES:
        files[IMAGES / "catalogue" / "items" / f"example-service-{number}" / "image.png"] = png(picture(800, 600, TONES[(number + 3) % len(TONES)]))
    return files


def content():
    files = {CONTENT / "shop.json": json.dumps(shop_json(), indent=2, ensure_ascii=False) + "\n",
             CONTENT / "catalogue" / "categories.json": json.dumps(categories_json(), indent=2, ensure_ascii=False) + "\n"}
    for category, numbers in CATEGORIES.items():
        folder = CONTENT / "catalogue" / WORDS["en"]["category"].format(n=category)
        for number in numbers:
            stem = WORDS["en"]["service"].format(n=number)
            for language in LANGUAGES:
                files[folder / (f"{stem}.md" if language == "en" else f"{stem}.{language}.md")] = item_markdown(language, number)
    for name, page in PAGES.items():
        for language in LANGUAGES:
            files[CONTENT / f"{name}.{language}.md"] = page_markdown(page, language)
    return {path: text.encode("utf-8") for path, text in files.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="write nothing; fail when a file would change")
    arguments = parser.parse_args()
    wanted = {**content(), **images()}
    stale = [path for folder in OWNED if folder.is_dir() for path in sorted(folder.rglob("*")) if path.is_file() and path not in wanted]
    changed = [path for path, data in wanted.items() if not path.is_file() or path.read_bytes() != data]
    if arguments.check:
        for path in changed + stale:
            print(f"out of date: {path.relative_to(RECIPE)}")
        return 1 if changed or stale else 0
    for path in stale:
        path.unlink()
    for folder in OWNED:
        for directory in sorted((d for d in folder.rglob("*") if d.is_dir()), reverse=True) if folder.is_dir() else []:
            if not any(directory.iterdir()):
                directory.rmdir()
    for path in changed:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(wanted[path])
    print(f"{len(wanted)} files ({len(changed)} written, {len(stale)} removed): content, "
          f"{sum(1 for path in wanted if path.suffix == '.png')} images")
    return 0


if __name__ == "__main__":
    sys.exit(main())
