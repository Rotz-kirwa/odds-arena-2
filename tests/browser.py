"""Run against a local production build. Playwright intercepts every browser request."""
import os
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "frontend" / "build"
ORIGIN = "https://arena.test"


def respond(route):
    u = urlparse(route.request.url)
    if u.hostname != "arena.test":
        route.abort()
        return
    if u.path == "/admin-test.js":
        route.fulfill(path=ROOT.parent / "node_modules/.cache/arena-browser/admin.js")
        return
    if u.path.startswith("/admin"):
        styles = "".join(f'<link href="/static/css/{p.name}" rel="stylesheet">' for p in (ROOT/"static/css").glob("*.css"))
        route.fulfill(content_type="text/html", body=styles + '<div id="root"></div><script src="/admin-test.js"></script>')
        return
    if u.path.startswith("/api/"):
        body = {
            "/api/clerk/config": {"enabled": False},
            "/api/stats": {"settled": 0, "won": 0, "lost": 0, "accuracy": None, "trend": []},
            "/api/admin/payments": {"items": [], "total": 0},
            "/api/admin/users": {"items": [], "total": 0},
            "/api/admin/overview": {"accuracy": {}, "revenue": [], "payments_by_status": {}},
            "/api/admin/settings": {"min_probability": 70, "auto_publish": True, "free_daily_count": 0, "fetch_days_ahead": 0},
            "/api/admin/system": {"jobs": [], "keys": {}, "channels": []},
            "/api/results": {"items": [], "total": 0},
            "/api/predictions": {"items": [], "counts": {"football": 0, "basketball": 0}},
        }.get(u.path, [])
        route.fulfill(json=body)
        return
    asset = (ROOT / u.path.lstrip("/")).resolve()
    assert asset.is_relative_to(ROOT)
    route.fulfill(path=asset if asset.is_file() else ROOT / "index.html")


def smoke(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(4500)
    page.route("**/*", respond)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    for url in ["/", "/pricing", "/blog", "/about", "/jackpots", "/results", "/predictions"]:
        page.goto(ORIGIN + url)
        page.locator("h1").first.wait_for()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (url, width)
        if url == "/results":
            page.get_by_test_id("results-filter-jackpots").click()
            page.get_by_test_id("results-empty").wait_for()
        if url == "/pricing":
            page.get_by_test_id("pricing-tab-all").click()
    page.get_by_test_id("sport-tab-basketball").click()
    page.get_by_label("Search fixtures").fill("basketball")
    page.get_by_role("button", name="How it works").click()
    page.get_by_role("dialog").wait_for()
    page.keyboard.press("Escape")
    page.get_by_role("dialog").wait_for(state="hidden")
    if width < 1000:
        page.get_by_test_id("nav-mobile-menu-btn").click()
        page.get_by_test_id("mobile-menu").wait_for()
        page.keyboard.press("Escape")
        page.get_by_test_id("mobile-menu").wait_for(state="hidden")
    else:
        page.get_by_test_id("nav-link-predictions").hover()
        page.get_by_test_id("nav-dropdown-jackpots").click()
        page.wait_for_url("**/jackpots")
    assert not errors, errors
    print(width, "public pages and navigation passed")
    page.goto(ORIGIN + "/admin/predictions")
    page.get_by_test_id("admin-quick-create").click()
    page.get_by_role("dialog").wait_for()
    page.keyboard.press("Escape")
    page.get_by_role("dialog").wait_for(state="hidden")
    for tab in ["payments", "users", "content", "jackpots", "packages", "system", "overview"]:
        if width < 1000:
            page.get_by_test_id("admin-dock-more").click()
            page.get_by_test_id("admin-drawer").get_by_test_id("admin-nav-" + tab).click()
        else:
            page.get_by_test_id("admin-nav-" + tab).click()
        page.locator("main h1").wait_for()
        page.wait_for_timeout(120)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (tab, width)
        assert not errors, errors
    print(width, "admin components and navigation passed")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        for width in (390, 1440):
            smoke(chrome, width)
        chrome.close()
