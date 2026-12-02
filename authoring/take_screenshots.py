#!/usr/bin/env python3.12
"""Take the recipe's images: assemble a shop, build it, start it, capture its pages with Chrome without a window, stop it.

Usage: python3.12 -B recipes/webshop/authoring/take_screenshots.py [--port 3104] [--chrome PATH]

The shop is assembled in webshop-apps/app-images under the temporary folder with assemble_local.py (records in
memory-records, the shared webshop-apps/app/node_modules linked, the example content copied into content/), once for each
look in SHOTS, the default look last, so the folder is left as the plain assembly. Each image is
the browser's view at device scale 1, so its size in pixels is the viewport's. The admin page is opened after signing in
through POST /api/admin/login with a PIN and a session secret made for the run; before the promotions page, the same
sign-in adds example promotions through the admin routes. The category, service and booking pages are those of the first
category and of its first service with a 60-minute option, read from the running shop's catalogue, and the promotions are
for its services, so no example service is named here; the category page is shown scrolled to its services, below the
category's picture. images/<file>.png and images/captions.json are written only when
every image was taken; captions.json lists the images in the order of SHOTS, at most 12.
"""
import argparse
import base64
import contextlib
import fcntl
import json
import os
import secrets
import select
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent
APPS = Path("/private/var/folders/yk/8tzc9b_1713dlhdp5vzkgg100000gn/T/opencode/webshop-apps")
APP = APPS / "app-images"
NODE_MODULES = APPS / "app" / "node_modules"
IMAGES = RECIPE / "images"
DEFAULT_THEME = "noir"
DESKTOP, PHONE = (1280, 800), (390, 844)
# clod's limits for a package's images (clod/clod/model.py).
MAXIMUM_IMAGES, MAXIMUM_IMAGE_BYTES, MAXIMUM_CAPTION = 12, 2 * 1024 * 1024, 140

PAGES = {"home": "/", "category": None, "item": None, "reserve": None, "gift-cards": "/gift-cards", "promotions": "/promotions", "admin": "/admin/schedule"}
# File, look, viewport, page, caption.
SHOTS = [
    ("home-desktop.png", "noir", DESKTOP, "home", "The home page of Example Shop in the noir look, on a desktop screen"),
    ("home-phone.png", "noir", PHONE, "home", "The same home page on a phone"),
    ("category-desktop.png", "noir", DESKTOP, "category", "A category page: each service with a short description and its price"),
    ("item-desktop.png", "noir", DESKTOP, "item", "A service page with its lengths and prices, and buttons to book it or give it as a gift"),
    ("item-phone.png", "noir", PHONE, "item", "A service page on a phone"),
    ("reserve-desktop.png", "noir", DESKTOP, "reserve", "Booking an appointment: choosing a day and one of its free times"),
    ("reserve-phone.png", "noir", PHONE, "reserve", "Choosing a free time on a phone"),
    ("gift-cards-desktop.png", "noir", DESKTOP, "gift-cards", "Buying a gift card: an amount to spend, or one service"),
    ("gift-cards-phone.png", "noir", PHONE, "gift-cards", "Buying a gift card on a phone"),
    ("promotions-desktop.png", "noir", DESKTOP, "promotions", "Promotions: packs of sessions at a discount, with the pack price of each length"),
    ("admin-desktop.png", "noir", DESKTOP, "admin", "The owner's opening hours page, signed in with the admin PIN: choosing which week of hours is in force"),
    ("home-ivory-desktop.png", "ivory", DESKTOP, "home", "The home page in the ivory look"),
]
# The example promotions, for the shop's own services: shown newest first, so the last is shown first.
def example_promotions(catalogue):
    categories = catalogue["categories"]
    second = categories[1] if len(categories) > 1 else categories[0]
    return [
        {"title": {"en": "Four sessions"}, "conditions": {"en": "Lorem ipsum dolor sit amet, one session at a time."},
         "itemSlugs": [second["items"][0]["slug"]], "packSize": 4, "discountPercent": 10},
        {"title": {"en": "A course of five"}, "conditions": {"en": "Consectetur adipiscing elit, five sessions of the service you choose."},
         "categorySlugs": [second["slug"]], "packSize": 5, "discountPercent": 20},
        {"title": {"en": "Three sessions"}, "conditions": {"en": "Sed do eiusmod tempor, three sessions of the length you choose."},
         "itemSlugs": [categories[0]["items"][0]["slug"]], "packSize": 3, "discountPercent": 15},
    ]


def shop_pages(base):
    """The category, service and booking pages of the first category and its first service with a 60-minute option."""
    with OPENER.open(base + "/api/v1/catalogue?language=en", timeout=10) as response:
        catalogue = json.loads(response.read())
    category = catalogue["categories"][0]
    item = next((entry for entry in category["items"] if any(option["minutes"] == 60 for option in entry["options"])), category["items"][0])
    minutes = next((option["minutes"] for option in item["options"] if option["minutes"] == 60), item["options"][0]["minutes"])
    PAGES.update({"category": f"/services/{category['slug']}", "item": f"/services/{category['slug']}/{item['slug']}",
                  "reserve": f"/reserve?item={item['slug']}&minutes={minutes}"})
    return catalogue
# The cookie banner's answer (cookie-consent's default name and categories), so that the banner covers no page, and the
# language next-intl would otherwise take from the browser's settings.
COOKIES = [{"name": "shop_cookie_consent", "value": urllib.parse.quote(json.dumps({"essential": True, "analytics": False, "marketing": False}))},
           {"name": "NEXT_LOCALE", "value": "en"}]
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
CHROME_FLAGS = ["--headless", "--remote-debugging-pipe", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
                "--disable-component-update", "--disable-sync", "--use-mock-keychain", "--password-store=basic", "--hide-scrollbars",
                "--mute-audio"]
CHROME_PATHS = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "google-chrome", "chromium", "chromium-browser"]


class Chrome:
    """Chrome without a window, driven through its DevTools protocol on a pipe: it reads commands on descriptor 3 and writes
    replies and events on descriptor 4, each message JSON ended by a NUL byte."""

    def __init__(self, program, profile):
        commands, replies = os.pipe(), os.pipe()

        def wire():
            ends = [fcntl.fcntl(commands[0], fcntl.F_DUPFD, 10), fcntl.fcntl(replies[1], fcntl.F_DUPFD, 10)]
            os.dup2(ends[0], 3)
            os.dup2(ends[1], 4)

        self.process = subprocess.Popen([program, *CHROME_FLAGS, f"--user-data-dir={profile}", "about:blank"], stdin=subprocess.DEVNULL,
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, pass_fds=(3, 4), preexec_fn=wire)
        os.close(commands[0])
        os.close(replies[1])
        self.into, self.out = commands[1], replies[0]
        self.buffer, self.events, self.last = b"", [], 0

    def receive(self, deadline, waiting_for):
        while b"\0" not in self.buffer:
            left = deadline - time.monotonic()
            if left <= 0 or not select.select([self.out], [], [], left)[0]:
                raise SystemExit(f"Chrome: no answer to {waiting_for}")
            chunk = os.read(self.out, 1 << 20)
            if not chunk:
                raise SystemExit("Chrome closed its DevTools pipe")
            self.buffer += chunk
        message, self.buffer = self.buffer.split(b"\0", 1)
        return json.loads(message)

    def send(self, method, params=None, session=None, timeout=30):
        self.last += 1
        message = {"id": self.last, "method": method, "params": params or {}, **({"sessionId": session} if session else {})}
        data = json.dumps(message).encode() + b"\0"
        while data:
            data = data[os.write(self.into, data):]
        deadline = time.monotonic() + timeout
        while True:
            reply = self.receive(deadline, method)
            if reply.get("id") == self.last:
                if "error" in reply:
                    raise SystemExit(f"Chrome: {method}: {reply['error'].get('message')}")
                return reply.get("result", {})
            if "method" in reply:
                self.events.append(reply)

    def event(self, method, session, matches, timeout=30):
        deadline = time.monotonic() + timeout
        while True:
            for item in self.events:
                if item["method"] == method and item.get("sessionId") == session and matches(item.get("params", {})):
                    self.events.remove(item)
                    return item["params"]
            message = self.receive(deadline, method)
            if "method" in message:
                self.events.append(message)

    def close(self):
        with contextlib.suppress(SystemExit, OSError):
            self.send("Browser.close", timeout=10)
        try:
            self.process.wait(10)
        except subprocess.TimeoutExpired:
            self.process.kill()
            self.process.wait()
        os.close(self.into)
        os.close(self.out)


class Tab:
    """A page in a browser context of its own (its own cookies and storage), at one viewport size."""

    def __init__(self, chrome, base, size):
        self.chrome, self.base = chrome, base
        self.context = chrome.send("Target.createBrowserContext")["browserContextId"]
        target = chrome.send("Target.createTarget", {"url": "about:blank", "browserContextId": self.context})["targetId"]
        self.session = chrome.send("Target.attachToTarget", {"targetId": target, "flatten": True})["sessionId"]
        width, height = size
        phone = width < 600
        self.send("Page.enable")
        self.send("Page.setLifecycleEventsEnabled", {"enabled": True})
        self.send("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": phone})
        self.send("Emulation.setTouchEmulationEnabled", {"enabled": phone})
        self.send("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
        self.send("Network.setCookies", {"cookies": [{**cookie, "url": base + "/"} for cookie in COOKIES]})

    def send(self, method, params=None, timeout=30):
        return self.chrome.send(method, params, self.session, timeout)

    def open(self, path):
        navigation = self.send("Page.navigate", {"url": self.base + path})
        if navigation.get("errorText"):
            raise SystemExit(f"{path}: {navigation['errorText']}")
        self.chrome.event("Page.lifecycleEvent", self.session,
                          lambda params: params.get("name") == "networkIdle" and params.get("loaderId") == navigation.get("loaderId"))
        status = self.evaluate("performance.getEntriesByType('navigation')[0].responseStatus")
        if status != 200:
            raise SystemExit(f"{path} answered {status}")

    def evaluate(self, expression):
        reply = self.send("Runtime.evaluate", {"expression": expression, "awaitPromise": True, "returnByValue": True})
        if "exceptionDetails" in reply:
            details = reply["exceptionDetails"]
            raise SystemExit(f"in the page: {details.get('exception', {}).get('description') or details.get('text')}")
        return reply["result"].get("value")

    def wait(self, condition, what, timeout=20):
        deadline = time.monotonic() + timeout
        while not self.evaluate(f"Boolean({condition})"):
            if time.monotonic() > deadline:
                raise SystemExit(f"{what}: not there after {timeout} seconds")
            time.sleep(0.2)

    def click(self, label):
        found = f"[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === {json.dumps(label)} && !button.disabled)"
        self.wait(found, f"the button {label!r}")
        self.evaluate(f"{found}.click()")

    def capture(self):
        self.evaluate("document.fonts.ready.then(() => true)")
        time.sleep(0.5)
        return base64.b64decode(self.send("Page.captureScreenshot", {"format": "png"})["data"])

    def close(self):
        self.chrome.send("Target.disposeBrowserContext", {"browserContextId": self.context})
        self.chrome.events = [item for item in self.chrome.events if item.get("sessionId") != self.session]


def take(chrome, base, size, page, pin, text):
    tab = Tab(chrome, base, size)
    try:
        if page == "admin":
            tab.open("/api/health")
            body = json.dumps(json.dumps({"role": "admin", "pin": pin}))
            status = tab.evaluate(f"fetch('/api/admin/login', {{method: 'POST', headers: {{'Content-Type': 'application/json'}}, body: {body}}})"
                                  ".then((response) => response.status)")
            if status != 200:
                raise SystemExit(f"POST /api/admin/login answered {status}")
        tab.open(PAGES[page])
        if page == "admin":
            checking = json.dumps(text["Admin"]["checking"])
            tab.wait(f"!document.querySelector('#pin') && !document.body.innerText.includes({checking})", "the signed-in admin page")
        if page == "reserve":
            tab.click(text["Reserve"]["continue"])
            times = "document.querySelectorAll('button[aria-pressed]')"
            tab.wait(f"{times}.length > 0", "the free times")
            tab.evaluate(f"(() => {{ const times = [...{times}]; times[Math.min(2, times.length - 1)].click(); window.scrollTo(0, 0); }})()")
        if page == "category":
            # The category's picture comes first; the services below it are what the image shows.
            tab.evaluate("(() => { const picture = document.querySelector('main img[alt=\"\"]'); "
                         "if (picture) window.scrollTo(0, picture.getBoundingClientRect().bottom + window.scrollY - 120); })()")
        return tab.capture()
    finally:
        tab.close()


def call(base, method, path, body, cookie=""):
    request = urllib.request.Request(base + path, data=json.dumps(body).encode(), method=method,
                                     headers={"Content-Type": "application/json", "Cookie": cookie})
    try:
        with OPENER.open(request, timeout=10) as response:
            return response.headers.get_all("Set-Cookie") or [], json.loads(response.read())
    except urllib.error.HTTPError as error:
        raise SystemExit(f"{method} {path} answered {error.code}: {error.read()[:200]!r}")


def add_example_promotions(base, pin, catalogue):
    cookies, _ = call(base, "POST", "/api/admin/login", {"role": "admin", "pin": pin})
    cookie = "; ".join(item.split(";", 1)[0] for item in cookies)
    for promotion in example_promotions(catalogue):
        _, created = call(base, "POST", "/api/promotions", promotion, cookie)
        call(base, "PATCH", f"/api/promotions/{created['id']}", {"active": True}, cookie)


def tail(path, lines=30):
    return "\n".join(path.read_text(encoding="utf-8", errors="replace").splitlines()[-lines:])


def build(theme, log_path):
    subprocess.run([sys.executable, "-B", str(HERE / "assemble_local.py"), "--out", str(APP), "--node-modules", str(NODE_MODULES),
                    "--use", "records=memory-records", "--set", f"site-theme.themeName={theme}"], check=True)
    with open(log_path, "wb") as log:
        result = subprocess.run(["npm", "run", "build"], cwd=APP, env={**os.environ, "NEXT_TELEMETRY_DISABLED": "1"},
                                stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
    if result.returncode:
        raise SystemExit(f"npm run build failed in {APP}:\n{tail(log_path)}")


def listening(port):
    """Something answers on the port at 127.0.0.1 or ::1: the shop listens on localhost, which is ::1 alone on macOS."""
    for family, host in ((socket.AF_INET, "127.0.0.1"), (socket.AF_INET6, "::1")):
        with socket.socket(family) as probe:
            probe.settimeout(1)
            if probe.connect_ex((host, port)) == 0:
                return True
    return False


@contextlib.contextmanager
def running_shop(base, port, pin, secret, log_path):
    with open(log_path, "wb") as log:
        process = subprocess.Popen(["npm", "start", "--", "--port", str(port)], cwd=APP,
                                   env={**os.environ, "ADMIN_PIN": pin, "STAFF_SESSION_SECRET": secret, "NEXT_TELEMETRY_DISABLED": "1"},
                                   stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        deadline = time.monotonic() + 60
        while True:
            if process.poll() is not None:
                raise SystemExit(f"npm start stopped:\n{tail(log_path)}")
            with contextlib.suppress(urllib.error.URLError, OSError):
                with OPENER.open(base + "/api/health", timeout=2) as response:
                    if response.status == 200:
                        break
            if time.monotonic() > deadline:
                raise SystemExit(f"{base}/api/health did not answer within 60 seconds:\n{tail(log_path)}")
            time.sleep(0.5)
        yield
    finally:
        for stop in (signal.SIGTERM, signal.SIGKILL):
            with contextlib.suppress(ProcessLookupError):
                os.killpg(process.pid, stop)
            try:
                process.wait(10)
                break
            except subprocess.TimeoutExpired:
                continue
        if listening(port):
            print(f"warning: something still listens on port {port}", file=sys.stderr)


def messages():
    text = {}
    for path in sorted((APP / "messages" / "en").glob("*.json")):
        text.update(json.loads(path.read_text(encoding="utf-8")))
    return text


def check_shots():
    names = [shot[0] for shot in SHOTS]
    if len(SHOTS) > MAXIMUM_IMAGES or len(set(names)) != len(names):
        raise SystemExit(f"SHOTS holds {len(SHOTS)} images, at most {MAXIMUM_IMAGES}, each with its own file name")
    for name, _, _, page, caption in SHOTS:
        if page not in PAGES or len(caption) > MAXIMUM_CAPTION:
            raise SystemExit(f"{name}: the page is one of {sorted(PAGES)} and the caption at most {MAXIMUM_CAPTION} characters")


def publish(work):
    for name, *_ in SHOTS:
        if (work / name).stat().st_size > MAXIMUM_IMAGE_BYTES:
            raise SystemExit(f"{name} is more than {MAXIMUM_IMAGE_BYTES} bytes")
    IMAGES.mkdir(exist_ok=True)
    captions = {}
    for name, _, _, _, caption in SHOTS:
        shutil.copyfile(work / name, IMAGES / name)
        captions[name] = {"caption": caption, "platform": "web"}
    (IMAGES / "captions.json").write_text(json.dumps(captions, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(captions)} images and captions.json to {IMAGES}", flush=True)
    for path in sorted(IMAGES.glob("*.png")):
        if path.name not in captions:
            path.unlink()
            print(f"removed images/{path.name}, which SHOTS no longer lists")


def find_chrome():
    for candidate in CHROME_PATHS:
        found = candidate if Path(candidate).is_file() else shutil.which(candidate)
        if found:
            return found
    return None


def main():
    parser = argparse.ArgumentParser(description="Take the recipe's images of a locally built shop.")
    parser.add_argument("--port", type=int, default=3104)
    parser.add_argument("--chrome", default=os.environ.get("CHROME") or find_chrome(), help="the Chrome or Chromium program")
    arguments = parser.parse_args()
    check_shots()
    if not arguments.chrome or not Path(arguments.chrome).is_file():
        raise SystemExit("Chrome not found: pass --chrome PATH")
    if listening(arguments.port):
        raise SystemExit(f"something already listens on port {arguments.port}: stop it or pass --port")
    base = f"http://localhost:{arguments.port}"
    pin = secrets.token_urlsafe(18)
    # staff-access signs sessions with it and refuses every sign-in without one.
    secret = secrets.token_urlsafe(32)
    themes = sorted({shot[1] for shot in SHOTS}, key=lambda theme: theme == DEFAULT_THEME)
    with tempfile.TemporaryDirectory(prefix="webshop-images-") as folder:
        work = Path(folder)
        chrome = Chrome(arguments.chrome, work / "profile")
        try:
            for theme in themes:
                build(theme, work / f"build-{theme}.log")
                text = messages()
                with running_shop(base, arguments.port, pin, secret, work / f"server-{theme}.log"):
                    catalogue = shop_pages(base)
                    promotions_added = False
                    for name, look, size, page, _ in SHOTS:
                        if look != theme:
                            continue
                        if page == "promotions" and not promotions_added:
                            add_example_promotions(base, pin, catalogue)
                            promotions_added = True
                        (work / name).write_bytes(take(chrome, base, size, page, pin, text))
                        print(f"took {name}", flush=True)
        finally:
            chrome.close()
        publish(work)


if __name__ == "__main__":
    main()
