import asyncio
from datetime import datetime, timedelta
from email.utils import format_datetime
from xml.etree.ElementTree import ParseError

import httpx
import pytest

import blog_news as blog

STAMP = datetime.fromisoformat("2026-12-31T20:59:00+00:00")
HOST = "www.football365.com"


def item(slug="academy", title="United sign two academy players", stamp=STAMP, host=HOST):
    return f"""<item><title><![CDATA[{title}]]></title>
      <link>https://{host}/news/{slug}?utm_source=rss</link>
      <pubDate>{format_datetime(stamp)}</pubDate>
      <description><![CDATA[<p>Two graduates &#8216;ready&#8217; for action.</p>]]></description>
      <enclosure url="https://d2x51gyc4ptf2q.cloudfront.net/content/preview.jpg"/>
    </item>"""


def rss(*items):
    return ("<rss><channel>" + "".join(items) + "</channel></rss>").encode()


def test_cleaning_and_football_article_filter():
    rows = blog.parse_feed(rss(
        item(), item("unsafe", host=HOST + ".invalid"), item("fixtures", "Premier League fixtures today"),
        item("promo", "Get the latest betting tips"), item("stream", "How to watch Arsenal"),
        item("future", stamp=STAMP + timedelta(minutes=1)),
        item("old", stamp=STAMP - timedelta(days=6)), "<item><title>Bad record</title></item>",
        item("lineup", "United v City LIVE updates"),
    ), "Football365", STAMP)
    assert len(rows) == 1
    assert rows[0]["url"] == "https://www.football365.com/news/academy"
    assert rows[0]["preview"] == "Two graduates ‘ready’ for action."
    assert rows[0]["image"].endswith("preview.jpg")
    assert blog.link("javascript:alert(1)", HOST) is None
    assert blog.link("https://www.football365.com@unsafe.test/test", HOST) is None
    assert blog.link("https://www.football365.com/e", "images.teamtalk.com") is None


@pytest.mark.parametrize("data", [b"<!DOCTYPE xml><rss/>", b"<rss><channel>", b"<not-news/>"])
def test_bad_feed(data):
    with pytest.raises((ValueError, ParseError)):
        blog.parse_feed(data, "Football365", STAMP)


def test_merge_deduplicates_and_sorts():
    rows = blog.parse_feed(rss(item("first", "United win trophy", STAMP - timedelta(hours=1)),
                               item(), item("duplicate"), item("academy", "United sign two academy players!")),
                           "Football365", STAMP)
    news = blog.merge(rows, STAMP)
    assert len(news) == 2
    assert news[0]["title"] == "United sign two academy players!"
    assert news[1]["title"] == "United win trophy"


@pytest.fixture
def feed(monkeypatch):
    state = {"time": STAMP, "calls": [], "outage": False}
    monkeypatch.setattr(blog, "now", lambda: state["time"])
    monkeypatch.setattr(blog, "FEEDS", {"Football365": blog.FEEDS["Football365"]})

    def respond(request):
        state["calls"].append(request.url)
        if state["outage"]:
            return httpx.Response(503)
        if "paged" in request.url.params:
            return httpx.Response(200, content=rss(item("old", "Archive football story", STAMP - timedelta(days=5))))
        return httpx.Response(200, content=rss(item()))

    constructor = httpx.AsyncClient
    monkeypatch.setattr(blog.httpx, "AsyncClient",
                        lambda **kwargs: constructor(transport=httpx.MockTransport(respond), **kwargs))
    return state


def test_blog_archive_rolls_at_nairobi_midnight(api_client, isolated, feed):
    url = "/api/blog/news"
    before = api_client.get(url).json()
    assert before["dates"] == ["2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27", "2026-12-26"]
    assert len(before["stories"]) == 2 and not before["partial"]
    assert api_client.get(url).json() == before
    assert len(feed["calls"]) == 2
    feed["time"] += timedelta(minutes=1)
    after = api_client.get(url).json()
    assert after["dates"][0] == "2027-01-01" and after["dates"][-1] == "2026-12-27"
    assert len(after["stories"]) == 1 and len(feed["calls"]) == 3
    cached = asyncio.run(isolated.api_cache.find_one({"key": blog.KEY}))
    assert "2026-12-26" not in str(cached)
    assert asyncio.run(isolated.posts.count_documents({})) == 0
    assert api_client.get("/api/blog/games").status_code == 404


async def test_failed_update_keeps_stories_and_retries(isolated, feed):
    feed["time"] += timedelta(minutes=2)
    saved = await blog.news()
    feed["time"] += timedelta(minutes=31)
    feed["outage"] = True
    stale = await blog.news()
    assert stale["partial"] and stale["updated"] == saved["updated"]
    assert stale["stories"] == saved["stories"]
    feed["outage"] = False
    feed["time"] += timedelta(minutes=11)
    fresh = await blog.news()
    assert not fresh["partial"] and fresh["updated"] > saved["updated"]


def test_cold_outage_does_not_hammer_sources(api_client, feed):
    feed["outage"] = True
    for _ in range(2):
        assert api_client.get("/api/blog/news").status_code == 503
    assert len(feed["calls"]) == 1


async def test_shared_refresh_lease(isolated, feed):
    await asyncio.gather(*(blog.refresh() for _ in range(4)))
    assert len(feed["calls"]) == 2
    assert await isolated.api_cache.count_documents({"key": blog.KEY}) == 1


async def test_same_day_refresh_runs_after_response(isolated, feed):
    feed["time"] += timedelta(minutes=2)
    stored = await blog.refresh()
    feed["time"] += timedelta(minutes=31)
    calls = len(feed["calls"])
    tasks = blog.BackgroundTasks()
    assert (await blog.news(tasks))["updated"] == stored["updated"]
    assert len(feed["calls"]) == calls
    await tasks()
    assert len(feed["calls"]) == calls + 1
