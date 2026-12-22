# ﹏𓊝﹏ Air Strings test setup.
# Builds the site once (npm run build), serves dist/ on a local port and opens it in
# headless Chromium. Set AIR_STRINGS_NO_BUILD=1 to test an existing dist/ as it is.
import functools, http.server, os, socketserver, subprocess, threading, pathlib, pytest
from playwright.sync_api import sync_playwright

REPO = pathlib.Path(__file__).resolve().parent.parent
ROOT = REPO / "dist"  # the built site
FAKE_HANDS = (REPO / "tests" / "fakehands.js").read_text()

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "text/javascript", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json"}
    def log_message(self, *a): pass

@pytest.fixture(scope="session")
def base_url():
    if not os.environ.get("AIR_STRINGS_NO_BUILD"):
        subprocess.run(["node", "scripts/build.mjs"], cwd=REPO, check=True)
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}/index.html"
    httpd.shutdown()

@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required",
                                    "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        yield b
        b.close()

@pytest.fixture
def app(browser, base_url):
    """A fresh page in mouse mode, with synthetic-hand helpers loaded."""
    ctx = browser.new_context(viewport={"width": 1280, "height": 720}, permissions=["camera"])
    ctx.route("**/fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    page = ctx.new_page()
    page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.goto(base_url)
    page.evaluate("localStorage.clear()")
    page.reload()
    page.add_script_tag(content=FAKE_HANDS)
    page.click("#mouseOnly")
    page.wait_for_timeout(300)
    yield page
    assert page.errors == [], page.errors
    ctx.close()
