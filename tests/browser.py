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
    if u.path.endswith(".admin.js"):
        route.fulfill(path=ROOT.parent / "node_modules/.cache/arena-browser" / Path(u.path).name)
        return
    if u.path == "/admin-test.css":
        route.fulfill(path=Path(__file__).resolve().parents[1] / "frontend/src/admin/admin.css")
        return
    if u.path.startswith("/admin"):
        styles = "".join(f'<link href="/static/css/{p.name}" rel="stylesheet">' for p in (ROOT/"static/css").glob("*.css"))
        # The component harness skips AdminApp, which normally imports the dashboard styles.
        styles += '<link rel="stylesheet" href="/admin-test.css">'
        route.fulfill(content_type="text/html", body=styles + '<div id="root"></div><script src="/admin-test.js"></script>')
        return
    if u.path.startswith("/api/"):
        body = {
            "/api/clerk/config": {"enabled": False},
            "/api/packages": [
                {"id": "free", "name": "Free", "price": 0, "sports": [], "features": ["Free tips"]},
                {"id": "football", "name": "Football Daily", "price": 50, "days": 1, "sports": ["football"],
                 "ai_available": False, "features": [
                       "All Premium Football Predictions", "Detailed Match Analysis & Highlights",
                       "Advanced AI Deep Analysis", "90%+ AI Confidence-Filtered Picks",
                       "Daily Predictions & Performance Tracking",
                   ]},
                {"id": "basketball", "name": "Basketball Daily", "price": 40, "days": 1, "sports": ["basketball"],
                 "features": ["All Premium Basketball Predictions", "In-Depth Game Analysis",
                              "Player & Team Performance Insights", "Over/Under & Point Spread Predictions",
                              "Expert-Curated Daily Pick"]},
                {"id": "jackpots", "name": "Jackpot Premium Package", "price": 30, "days": 1, "sports": ["jackpots"],
                 "features": ["Betika, SportPesa & Mozzart Jackpot Predictions", "Advanced AI Insights & Deep Analysis",
                              "Detailed Match-by-Match Breakdown", "Multi-Outcome Probability Analysis",
                              "Expert-Curated Jackpot Selections"]},
                {"id": "weekly", "name": "Weekly", "price": 500, "days": 7, "badge": "Best value",
                 "sports": ["football", "basketball", "jackpots"], "features": ["Support", "AI Deep Analysis"]},
                {"id": "monthly", "name": "Monthly", "price": 1000, "days": 30,
                 "sports": ["football", "basketball", "jackpots"], "features": ["Support", "Extra tips", "AI Deep Analysis"]},
            ],
            "/api/blog/news": {
                "dates": ["2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27", "2026-12-26"],
                "stories": [{"day": "2026-12-30", "source": "Football365", "title": "Academy players earn first contracts",
                             "preview": "United confirmed the signings.", "url": "https://www.football365.com/news/example",
                             "image": "/assets/card-football.jpg", "published": "2026-12-30T10:30:00+00:00"}],
                "updated": "2026-12-31T14:30:00+00:00",
            },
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


def home_startup(browser):
    page = browser.new_page(viewport={"width": 390, "height": 850})
    page.set_default_timeout(6000)
    page.route("**/*", respond)
    entry, config, calls = [], [], []
    page.route("**/static/js/main.*.js", lambda route: entry.append(route))
    page.route("**/api/clerk/config", lambda route: config.append(route))
    page.on("request", lambda r: calls.append(r.url))
    page.add_init_script("if (location.pathname === '/') sessionStorage.setItem('oa:tab-route', '/sign-up')")
    page.goto(ORIGIN + "/", wait_until="commit")
    page.locator("#home-preview h1").wait_for()
    assert page.evaluate("sessionStorage.getItem('oa:tab-route')") is None
    assert page.get_by_test_id("hero-view-predictions-btn").get_attribute("href") == "/predictions"
    assert page.get_by_test_id("bottom-nav-jackpots").get_attribute("href") == "/jackpots"
    page.wait_for_function('document.querySelector("script[src*=\'main.\']") !== null')
    for _ in range(50):
        if entry and config:
            break
        page.wait_for_timeout(20)
    assert len(entry) == len(config) == 1
    respond(entry[0])
    page.get_by_test_id("nav-mobile-menu-btn").click()
    page.get_by_test_id("mobile-link-predictions").wait_for()
    assert not page.locator("#home-preview").count()
    assert not page.get_by_test_id("hero-join-btn").count()
    assert not any("/api/predictions?" in url for url in calls)
    with page.expect_request("**/api/predictions?*"):
        config[0].fulfill(json={"enabled": False})
    page.get_by_test_id("hero-join-btn").wait_for()
    assert page.get_by_test_id("mobile-menu").is_visible()
    assert len([url for url in calls if "/api/predictions?" in url]) == 1
    assert calls.count(ORIGIN + "/api/clerk/config") == 1
    assert ORIGIN + "/api/stats" not in calls
    assert not any("/api/pay/" in url or url.endswith("/ai") for url in calls)
    page.close()
    print("Home links before script load and navigation during a slow session check passed")


def smoke(browser, width):
    page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(4500)
    page.route("**/*", respond)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(ORIGIN + "/sign-up?email")
    page.get_by_test_id("phone-access").wait_for()
    assert page.locator("input").count() == 1
    assert page.get_by_label("Mobile number").get_attribute("type") == "tel"
    assert page.get_by_role("button", name="Send code").is_disabled()
    page.get_by_label("Mobile number").fill("0712 345 678")
    page.route("**/api/clerk/config", lambda route: route.fulfill(json={"enabled": False, "onfon": True}))
    page.route("**/api/phone/send", lambda route: route.fulfill(json={"challenge": "a" * 32}))
    page.get_by_role("button", name="Retry").click()
    page.locator('button[type="submit"]:enabled').wait_for()
    assert page.get_by_label("Mobile number").input_value() == "0712 345 678"
    if width < 600:
        page.add_init_script("if (location.pathname === '/') Intl.DisplayNames = undefined;")
    page.goto(ORIGIN + "/")
    page.get_by_test_id("hero-join-btn").wait_for()
    assert page.get_by_test_id("cta-banner-join-btn").get_attribute("href") == "/sign-up"
    page.locator("footer").get_by_role("link", name="Join Now").click()
    page.wait_for_url("**/sign-up")
    page.get_by_test_id("join-page").wait_for()
    assert page.locator('option[value="KE"]').inner_text() == ("KE (+254)" if width < 600 else "Kenya (+254)")
    page.get_by_label("Mobile number").fill("0712 345 678")
    with page.expect_request("**/api/phone/send") as sms:
        page.get_by_role("button", name="Send code").click()
    assert sms.value.post_data_json == {"phone": "+254712345678"}
    page.get_by_label("Verification code").wait_for()
    assert page.get_by_role("button", name="Resend in").is_disabled()
    page.get_by_role("button", name="Change number").click()
    page.get_by_label("Mobile number").fill("+1 201 555 0100")
    with page.expect_request("**/api/phone/send") as sms:
        page.get_by_role("button", name="Send code").click()
    assert sms.value.post_data_json == {"phone": "+12015550100"}
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.unroute("**/api/clerk/config")
    page.unroute("**/api/phone/send")
    for url in ["/", "/pricing", "/blog", "/about", "/jackpots", "/results", "/predictions"]:
        page.goto(ORIGIN + url)
        page.locator("h1").first.wait_for()
        heading = page.locator("h1").first.inner_text()
        page.reload()
        page.locator("h1").first.wait_for()
        assert page.url == ORIGIN + url, (width, url, page.url)
        assert page.locator("h1").first.inner_text() == heading
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (url, width)
        if url == "/results":
            page.get_by_test_id("results-filter-jackpots").click()
            page.get_by_test_id("results-empty").wait_for()
        if url == "/blog":
            page.get_by_test_id("news-day-2026-12-30").click()
            story = page.get_by_test_id("news-story")
            photo = story.locator("img")
            photo.evaluate("img => img.decode()")
            assert photo.bounding_box()["width"] >= width * (0.9 if width < 600 else 0.5)
            assert photo.evaluate("""img => [img, img.parentElement, img.closest('a')].every(
                el => getComputedStyle(el).borderRadius === '0px')""")
            assert page.get_by_role("group", name="News archive").evaluate("el => el.scrollWidth <= el.clientWidth")
            assert "Academy players" in story.inner_text() and "13:30 EAT" in story.inner_text()
            assert story.locator("a").get_attribute("href") == "https://www.football365.com/news/example"
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.get_by_test_id("news-day-2026-12-31").click()
            page.get_by_text("No articles have been published for this date yet.").wait_for()
            page.get_by_text("See latest stories").click()
            page.get_by_label("Search football news").fill("unknown club")
            page.get_by_text("No articles matched your search.").wait_for()
        if url == "/pricing":
            grid = page.get_by_test_id("plans-grid")
            for tab, count in [("daily", 3), ("all", 2)]:
                toggle = page.get_by_test_id("pricing-tab-" + tab)
                toggle.click()
                assert toggle.get_attribute("aria-pressed") == "true"
                cards = grid.locator("article")
                cards.first.wait_for()
                assert cards.count() == count
                assert grid.get_by_text("Offline", exact=True).count() == 0
                assert not page.get_by_test_id("plan-card-free").count()
                if tab == "daily":
                    football = page.get_by_test_id("plan-card-football")
                    assert all(card.locator("li").count() == 5 for card in cards.all())
                    assert football.get_by_text("Advanced AI Deep Analysis", exact=True).count() == 1
                    assert football.locator("li .font-bold").count() == 2
                    assert "KSh 30" in page.get_by_test_id("plan-card-jackpots").text_content()
                else:
                    assert grid.get_by_text("AI Deep Analysis", exact=True).count() == count
                assert grid.evaluate("el => el.scrollWidth <= el.clientWidth")
                axis = "x" if width < 600 else "y"
                positions = [btn.bounding_box()[axis] for btn in cards.locator("button").all()]
                assert len(set(positions)) == 1
            assert "7 days" in page.get_by_test_id("plan-card-weekly").inner_text()
            assert "30 days" in page.get_by_test_id("plan-card-monthly").inner_text()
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


def admin_ticket_schedule(browser):
    page = browser.new_page(viewport={"width": 375, "height": 820}, timezone_id="Africa/Nairobi")
    page.set_default_timeout(6000)
    page.route("**/*", respond)
    tickets = []
    methods = []

    def handle(route):
        method = route.request.method
        if method == "GET":
            route.fulfill(json=tickets)
            return
        methods.append(method)
        if method == "DELETE":
            tickets.clear()
        else:
            tickets[:] = [dict(route.request.post_data_json, id="round")]
        route.fulfill(json={"ok": True})

    page.route("**/api/admin/jackpots", handle)
    page.route("**/api/admin/jackpots/round", handle)
    page.goto(ORIGIN + "/admin/jackpots")
    find = page.get_by_test_id
    find("new-jackpot-btn").click()
    find("je-provider").select_option("sportpesa")
    find("je-name").fill("Saturday")
    find("je-status").select_option("published")
    find("je-opens").fill("2035-06-01T15:00")
    find("je-closes").fill("2035-06-01T14:00")
    assert find("je-save").is_disabled()
    page.get_by_role("button", name="48 hours").click()
    assert find("je-closes").input_value() == "2035-06-03T15:00"
    assert find("jackpot-editor").evaluate("el => el.scrollWidth <= el.clientWidth")
    find("je-home-0").fill("Home")
    find("je-away-0").fill("Away")
    find("je-pick-0").fill("1X")
    find("je-save").click()
    find("admin-jackpot-round").get_by_text("scheduled", exact=True).wait_for()
    assert tickets[0]["opens_at"] == "2035-06-01T12:00:00.000Z"
    page.set_viewport_size({"width": 1440, "height": 900})
    find("edit-jackpot-round").click()
    assert find("je-opens").input_value() == "2035-06-01T15:00"
    find("je-closes").fill("2035-06-04T16:00")
    find("je-save").click()
    find("admin-jackpot-round").get_by_text("3d 1h", exact=False).wait_for()
    find("delete-jackpot-round").click()
    find("delete-jackpot-dialog").get_by_text("Cancel").click()
    assert methods == ["POST", "PUT"]
    find("delete-jackpot-round").click()
    find("confirm-delete-jackpot").click()
    find("jackpots-empty").wait_for()
    assert methods == ["POST", "PUT", "DELETE"]
    page.close()
    print("Admin jackpot scheduling, editing and deletion passed")


def basketball_jackpot(browser):
    page = browser.new_page(viewport={"width": 375, "height": 820}, reduced_motion="reduce")
    page.set_default_timeout(6000)
    page.route("**/*", respond)
    ticket = {"date": "2027-01-01", "odds": 3.58, "count": 7, "estimate": 21, "book": "Test",
              "result": "pending", "locked": True, "created_at": "2027-01-01T00:00:00Z",
              "closes_at": "2099-01-01T02:00:00Z"}
    legs = [{"home": f"North {i}", "away": f"South {i}", "league": "NCAA Men", "probability": 81,
             "kickoff": "2027-01-01T08:00:00Z", "result": "won", "ft": "105 - 94", "odds": 1.2,
             "label": f"North {i} to win", "analysis": "Market comparison", "highlights": []} for i in range(7)]
    final = dict(ticket, result="won", legs=legs, settled_odds=3.58, locked=False)
    page.route("**/api/predictions?*", lambda r: r.fulfill(json={"items": [], "ticket": ticket}))
    page.route("**/api/results?filter=basketball-jackpots*", lambda r: r.fulfill(json={"items": [final], "total": 1}))
    page.goto(ORIGIN + "/jackpots")
    page.get_by_test_id("jackpots-page").wait_for()
    assert not page.get_by_text("Daily basketball jackpot", exact=False).count()
    page.goto(ORIGIN + "/predictions?sport=basketball")
    card = page.get_by_test_id("basketball-ticket")
    assert "3.58" in card.inner_text() and "21%" in card.inner_text()
    assert "checkout=jackpots" in card.get_by_text("Unlock jackpot picks").get_attribute("href")
    card.get_by_text("View jackpot results").click()
    page.get_by_test_id("results-table").wait_for()
    card.get_by_text("North 0 to win", exact=False).click()
    assert card.locator("li").count() == 7
    assert "Market comparison" in card.inner_text() and "105 - 94" in card.inner_text()
    for width in (375, 1440):
        page.set_viewport_size({"width": width, "height": 820})
        assert card.evaluate("node => node.scrollWidth <= node.clientWidth")
    page.close()
    print("Basketball jackpot passed")


def direct_checkout(browser):
    page = browser.new_page(viewport={"width": 390, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(6500)
    page.route("**/*", respond)
    member = {"user_id": "tester", "phone": "+254712345678", "subscriptions": [], "sports": []}
    page.route("**/api/clerk/config", lambda r: r.fulfill(json={"enabled": False, "onfon": True}))
    page.route("**/api/phone/send", lambda r: r.fulfill(json={"challenge": "a" * 32}))
    page.route("**/api/phone/verify", lambda r: r.fulfill(json={"created": False, "user_id": "tester"}))
    page.route("**/api/me", lambda r: r.fulfill(json=member))
    page.route("**/api/payments/methods", lambda r: r.fulfill(json={"stk": True}))
    page.route("**/api/jackpots*", lambda r: r.fulfill(json=[
        {"id": "ticket", "name": "Betika", "provider": "betika", "locked": True, "fixtures": []}]))
    charges = []
    page.on("request", lambda r: charges.append(r.url) if "/api/payments/" in r.url and r.method == "POST" else None)

    ticket = "/jackpots?provider=betika"
    page.goto(ORIGIN + ticket)
    unlock_all = page.get_by_role("link", name="Unlock all the jackpots")
    assert unlock_all.get_attribute("href") == ticket + "&checkout=jackpots"
    assert page.get_by_test_id("jackpot-ticket-unlock").get_attribute("href") == unlock_all.get_attribute("href")
    unlock_all.click()
    page.get_by_label("Mobile number").fill("0712345678")
    page.get_by_role("button", name="Send code").click()
    page.get_by_label("Verification code").fill("123456")
    page.get_by_role("button", name="Verify and continue").click()
    checkout = page.get_by_test_id("pay-dialog")
    checkout.get_by_text("Jackpot Premium Package", exact=False).wait_for()
    assert "KSh 30" in checkout.inner_text()
    page.keyboard.press("Escape")
    page.wait_for_url(ORIGIN + ticket)

    page.route("**/api/clerk/config", lambda r: r.fulfill(json={"enabled": False, "onfon": True, "phone_session": True}))
    unlock_all.click()
    checkout.get_by_text("Jackpot Premium Package", exact=False).wait_for()
    page.keyboard.press("Escape")
    page.wait_for_url(ORIGIN + ticket)
    for sport, price in [("football", 50), ("basketball", 40)]:
        match = {"id": "game", "sport": sport, "locked": True, "league": "Cup", "home": "North",
                 "away": "South", "kickoff": "2027-01-01T12:00:00Z"}
        page.route("**/api/predictions?*", lambda r: r.fulfill(json={"items": [match]}))
        page.route("**/api/predictions/game", lambda r: r.fulfill(json=match))
        path = "/predictions?sport=" + sport + "&q=North"
        page.goto(ORIGIN + path)
        matchup = page.get_by_test_id("prediction-row-game").locator(".matchup")
        matchup.get_by_text("VS", exact=True).wait_for()
        home, vs, away = [el.bounding_box() for el in matchup.locator(":scope > span").all()]
        assert home["x"] + home["width"] <= vs["x"] < away["x"]
        assert home["y"] == away["y"]
        unlock = page.get_by_role("link", name="Unlock all today’s picks")
        assert unlock.locator("span").evaluate("el => getComputedStyle(el).animationName") == "none"
        page.emulate_media(reduced_motion="no-preference")
        assert unlock.locator("span").evaluate("el => getComputedStyle(el).animationName") == "unlock-picks-slide"
        page.emulate_media(reduced_motion="reduce")
        unlock.click()
        assert f"KSh {price}" in checkout.inner_text()
        page.keyboard.press("Escape")
        page.wait_for_url(ORIGIN + path)
        page.get_by_role("link", name="North vs South").click()
        page.get_by_test_id("match-unlock-btn").click()
        assert sport.title() + " Daily" in checkout.inner_text()
        page.keyboard.press("Escape")
        assert page.get_by_test_id("match-back-link").get_attribute("href") == path

    page.route("**/api/me/payments", lambda r: r.fulfill(json=[
        {"id": "pending", "package_id": "football", "package": "Football Daily", "amount": 50, "status": "queued"}]))
    page.route("**/api/payments/pending", lambda r: r.fulfill(json={"status": "review"}))
    page.goto(ORIGIN + "/account")
    page.get_by_test_id("account-get-premium").click()
    page.get_by_role("link", name="Weekly", exact=False).click()
    assert "KSh 500" in checkout.inner_text()
    page.keyboard.press("Escape")
    page.get_by_role("link", name="Check payment").click()
    checkout.get_by_text("Your payment needs confirmation.", exact=False).wait_for()
    assert urlparse(page.url).path == "/account"
    assert "Football Daily" in checkout.inner_text()
    page.keyboard.press("Escape")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(ORIGIN + "/predictions?sport=basketball")
    page.get_by_test_id("nav-premium-chip").click()
    assert "Basketball Daily" in checkout.inner_text()
    page.goto(ORIGIN + "/pricing")
    page.get_by_test_id("pricing-tab-all").click()
    page.get_by_test_id("plan-cta-monthly").click()
    assert "Monthly" in checkout.inner_text()
    member["sports"] = ["jackpots"]
    page.goto(ORIGIN + ticket + "&checkout=jackpots")
    page.wait_for_url(ORIGIN + ticket)
    assert checkout.count() == 0
    assert unlock_all.count() == 0
    assert not charges
    page.close()
    print("Direct checkout passed")


def phone_login(browser):
    """An expired phone cookie and a temporary error must not consume a second code."""
    page = browser.new_page(viewport={"width": 390, "height": 850})
    page.set_default_timeout(6500)
    page.route("**/*", respond)
    member = {"user_id": "test-member", "phone": "+254712345678", "subscriptions": [], "sports": []}
    attempts = []

    def phone(route):
        action = route.request.url.rsplit("/", 1)[-1]
        attempts.append(action)
        if action == "send":
            route.fulfill(json={"challenge": "a" * 32})
        else:
            route.fulfill(json={"created": False, "user_id": member["user_id"]})

    def account(route):
        if "verify" not in attempts:
            route.fulfill(status=401, json={"detail": "Session expired"})
        elif "retry" not in attempts:
            attempts.append("retry")
            route.fulfill(status=503, json={"detail": "Temporarily unavailable"})
        else:
            route.fulfill(json=member)

    page.route("**/api/clerk/config", lambda route: route.fulfill(
        json={"enabled": False, "onfon": True, "phone_session": True}))
    page.route("**/api/phone/*", phone)
    page.route("**/api/me", account)
    with page.expect_response(lambda r: r.url.endswith("/api/me") and r.status == 401):
        page.goto(ORIGIN + "/sign-in")
    page.get_by_label("Mobile number").fill("0712345678")
    page.get_by_role("button", name="Send code").click()
    page.get_by_label("Verification code").fill("123456")
    page.get_by_role("button", name="Verify and continue").click()
    page.get_by_role("button", name="Retry connection").click()
    page.get_by_test_id("account-page").wait_for()
    page.reload()
    page.get_by_test_id("account-page").wait_for()
    assert attempts == ["send", "verify", "retry"]
    for width in (390, 1440):
        page.set_viewport_size({"width": width, "height": 850})
        page.goto(ORIGIN + "/")
        results = page.get_by_test_id("hero-results-btn")
        assert results.get_attribute("href") == "/results"
        assert results.text_content().strip() == "View results"
        assert page.get_by_test_id("cta-banner-results-btn").get_attribute("href") == "/results"
        footer = page.locator("footer")
        assert footer.get_by_role("link", name="Favourites").get_attribute("href") == "/predictions?saved=1"
        assert footer.get_by_role("link", name="Welcome guide").get_attribute("href") == "/welcome"
        if width < 600:
            page.get_by_test_id("nav-mobile-menu-btn").click()
            page.get_by_test_id("mobile-account-btn").wait_for()
        assert page.locator('a[href="/sign-up"], a[href="/join"], a[href="/sign-in"]').count() == 0
    page.goto(ORIGIN + "/sign-up")
    page.get_by_test_id("account-page").wait_for()
    page.close()


def restart_preview(browser):
    page = browser.new_page(viewport={"width": 390, "height": 850}, reduced_motion="reduce")
    page.set_default_timeout(5000)
    page.route("**/*", respond)
    page.route(ORIGIN + "/preview", lambda route: route.fulfill(
        content_type="text/html", body='<iframe width="375" height="812" src="/"></iframe>'))
    page.goto(ORIGIN + "/preview")
    frame = page.frame_locator("iframe")
    frame.get_by_test_id("nav-mobile-menu-btn").click()
    frame.get_by_test_id("mobile-link-predictions").click()
    frame.get_by_test_id("sport-tab-basketball").click()
    frame.locator('[data-testid="sport-tab-basketball"][aria-pressed="true"]').wait_for()
    frame.get_by_label("Search fixtures").fill("Cavaliers")
    page.frames[1].wait_for_url("**/predictions?sport=basketball&q=Cavaliers")
    page.reload()
    frame.get_by_test_id("predictions-page").wait_for()
    assert frame.get_by_test_id("sport-tab-basketball").get_attribute("aria-pressed") == "true"
    assert frame.get_by_label("Search fixtures").input_value() == "Cavaliers"
    # Explicit links win over the previous route, including a deliberate visit to Home.
    page.frames[1].goto(ORIGIN + "/pricing")
    frame.get_by_test_id("plans-grid").wait_for()
    page.reload()
    frame.get_by_test_id("plans-grid").wait_for()
    frame.get_by_test_id("brand-logo-link").first.click()
    frame.get_by_test_id("top-matches").wait_for()
    page.reload()
    frame.get_by_test_id("top-matches").wait_for()
    page.close()
    print("Mobile preview restarts passed")


if __name__ == "__main__":
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        home_startup(chrome)
        admin_ticket_schedule(chrome)
        basketball_jackpot(chrome)
        direct_checkout(chrome)
        phone_login(chrome)
        restart_preview(chrome)
        for width in (390, 1440):
            smoke(chrome, width)
        chrome.close()
