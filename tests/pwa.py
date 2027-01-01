"""Check the production PWA with an isolated browser and a disposable local origin."""
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

from browser import ROOT


class Site(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, *args):
        pass

    def do_GET(self):
        path = urlparse(self.path).path
        if self.server.mode == "down" or (self.server.mode == "partial" and path.startswith("/static/js/")):
            self.close_connection = True
            return
        if path.startswith("/api/"):
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"enabled":false}' if path == "/api/clerk/config" else b"[]")
            return
        if path == "/pricing":
            self.path = "/index.html"
        super().do_GET()


def check(browser, server):
    origin = f"http://127.0.0.1:{server.server_port}"
    url = origin + "/pricing"
    context = browser.new_context(viewport={"width": 375, "height": 812})
    context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
    page = context.new_page()
    page.set_default_timeout(10000)
    page.goto(url)
    page.get_by_test_id("plans-grid").wait_for()
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    notice = page.get_by_test_id("install-notice")
    notice.wait_for()
    assert page.get_by_role("button", name="Install Odds Arena").count() == 0
    notice.get_by_role("button", name="Not now").click()
    page.reload()
    page.get_by_test_id("plans-grid").wait_for()
    page.wait_for_timeout(2000)
    assert notice.count() == 0
    # Simulate the native event in private Chromium, which suppresses real installations.
    page.evaluate("sessionStorage.clear()")
    page.reload()
    page.get_by_test_id("plans-grid").wait_for()
    page.evaluate("""() => {
        const event = new Event('beforeinstallprompt', { cancelable: true });
        event.prompt = async () => {
            window.promptCalls++;
            window.dispatchEvent(new Event('appinstalled'));
            return {outcome: 'accepted'};
        };
        window.promptCalls = 0;
        window.dispatchEvent(event);
    }""")
    notice.wait_for()
    assert page.evaluate("window.promptCalls") == 0
    notice.get_by_role("button", name="Install now", exact=True).click()
    notice.wait_for(state="hidden")
    assert page.evaluate("window.promptCalls") == 1
    page.evaluate("sessionStorage.clear()")
    page.reload()
    page.get_by_test_id("plans-grid").wait_for()
    page.wait_for_timeout(2000)
    assert notice.count() == 0
    files = page.evaluate("""async () => {
        const keys = await caches.keys();
        const requests = await Promise.all(keys.map(async name => (await caches.open(name)).keys()));
        return requests.flat().map(req => new URL(req.url).pathname);
    }""")
    assert set(files) == {"/offline.html", "/favicon.svg", "/brand/crest.svg", "/brand/wordmark.svg"}
    errors = context.new_cdp_session(page).send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert not [e for e in errors if e["errorId"] != "in-incognito"], errors
    # Stop serving HTML, then separately allow HTML through but interrupt the JS bundle.
    for mode, heading in [("down", "You’re offline"), ("partial", "Unable to load Odds Arena")]:
        server.mode = mode
        page.reload()
        page.get_by_role("heading", name=heading).wait_for()
        assert page.url == url
        assert page.locator('img[src="/brand/crest.svg"]').first.evaluate("img => img.naturalWidth > 0")
        server.mode = "online"
        if mode == "down":
            page.evaluate("window.dispatchEvent(new Event('online'))")
        else:
            page.get_by_role("button", name="Try again").click()
        page.get_by_test_id("plans-grid").wait_for()
        assert page.url == url
    context.close()
    # Check the automatic invitation on a Safari-style device with no native install prompt.
    ios = browser.new_context(user_agent="Mozilla/5.0 (iPhone) Mobile Safari/605.1", viewport={"width": 375, "height": 812})
    ios.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin + "/") else r.abort())
    page = ios.new_page()
    page.set_default_timeout(10000)
    page.goto(url)
    page.get_by_role("button", name="Install now", exact=True).click()
    page.get_by_text("Add to Home Screen", exact=True).wait_for()
    page.get_by_role("button", name="Got it").click()
    page.get_by_test_id("install-notice").wait_for(state="hidden")
    page.evaluate("sessionStorage.clear()")
    page.add_init_script("Object.defineProperty(navigator, 'standalone', {value: true})")
    page.reload()
    page.get_by_test_id("plans-grid").wait_for()
    page.wait_for_timeout(2000)
    assert page.get_by_test_id("install-notice").count() == 0
    ios.close()
    print("PWA installation, cache scope, offline navigation, interrupted downloads and recovery passed")


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), Site) as server, sync_playwright() as pw:
        server.mode = "online"
        Thread(target=server.serve_forever, daemon=True).start()
        chrome = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        try:
            check(chrome, server)
        finally:
            chrome.close()
            server.shutdown()
