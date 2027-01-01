"""Measure a loopback production build with a same-origin API and an empty profile."""
import argparse
import json
import os
from collections import Counter

from playwright.sync_api import sync_playwright


OBSERVERS = """
try { sessionStorage.setItem('oa:install-dismissed', '1'); } catch {}
window.sample = {cls: 0, lcp: 0, interactionMax: 0};
new PerformanceObserver(list => {
    for (const e of list.getEntries()) if (!e.hadRecentInput) sample.cls += e.value;
}).observe({type: 'layout-shift', buffered: true});
new PerformanceObserver(list => {
    for (const e of list.getEntries()) sample.lcp = Math.round(e.startTime);
}).observe({type: 'largest-contentful-paint', buffered: true});
new PerformanceObserver(list => {
    for (const e of list.getEntries()) if (e.interactionId)
        sample.interactionMax = Math.max(sample.interactionMax, e.duration);
}).observe({type: 'event', durationThreshold: 16, buffered: true});
new MutationObserver(() => {
    if (!sample.links && document.querySelector('[data-testid=hero-view-predictions-btn]'))
        sample.links = Math.round(performance.now());
    if (!sample.react && document.querySelector('[data-testid=home-hero]'))
        sample.react = Math.round(performance.now());
}).observe(document, {subtree: true, childList: true});
"""


def measure(browser, port):
    page = browser.new_page(viewport={"width": 390, "height": 835}, is_mobile=True,
                            has_touch=True, service_workers="block")
    page.set_default_timeout(18000)
    cdp = page.context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.setBlockedURLs", {"urls": ["https://*"]})
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    cdp.send("Network.emulateNetworkConditions", {
        "offline": False, "latency": 100, "downloadThroughput": 200000, "uploadThroughput": 95000,
    })
    page.add_init_script(OBSERVERS)
    for visit in ("cold", "repeat"):
        page.goto(f"http://127.0.0.1:{port}/", wait_until="domcontentloaded")
        page.get_by_test_id("home-hero").wait_for()
        page.wait_for_timeout(5500)
        # Keep only route names and aggregate sizes, never headers or response bodies.
        row = page.evaluate("""() => {
            const requests = performance.getEntriesByType('resource')
                .filter(e => new URL(e.name).origin === location.origin);
            return {...sample, ttfb: Math.round(performance.getEntriesByType('navigation')[0].responseStart),
                    resourceBytes: requests.reduce((sum,e) => sum+e.transferSize, 0),
                    api: requests.map(e => new URL(e.name).pathname).filter(p => p.startsWith('/api/'))};
        }""")
        row["api"] = Counter(row["api"])
        page.get_by_test_id("nav-mobile-menu-btn").tap()
        page.get_by_test_id("mobile-link-predictions").tap()
        page.get_by_test_id("predictions-page").wait_for()
        page.wait_for_timeout(600)
        row["interactionMax"] = page.evaluate("sample.interactionMax")
        print(json.dumps({visit: row}, indent=2))
    page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"),
                                    args=["--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1"])
        try:
            measure(chrome, args.port)
        finally:
            chrome.close()
