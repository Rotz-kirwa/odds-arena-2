"""Rolling football news from public publisher feeds, separate from editorial posts."""
import asyncio
import html
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, time, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException

from core import db, new_id, now

router = APIRouter(prefix="/api/blog")
log = logging.getLogger(__name__)
EAT = ZoneInfo("Africa/Nairobi")
KEY = "blog:football-news:v1"
ARCHIVE_DAYS = 5
FEEDS = {
    "Football365": ("www.football365.com", "d2x51gyc4ptf2q.cloudfront.net"),
    "TEAMtalk": ("www.teamtalk.com", "images.teamtalk.com"),
}
SKIP = re.compile(
    r"\b(?:fixtures?|live (?:blog|updates?|scores?|stream|commentary)|kick[- ]?off times?|"
    r"betting tips?|free bets?|odds boosts?|predictions?|how to watch|tv channel|promo codes?|"
    r"match previews?|starting line[- ]?ups?|match centre|matchday schedule)\b|"
    r"\b(?:vs?\.?|versus)\s+[^:]{1,55}\s+live\b|/match-preview/|/betting/", re.I)


def text(value: str | None) -> str:
    plain = re.sub(r"<[^>]*>", " ", html.unescape(value or ""))
    return " ".join(plain.split())


def link(value: str | None, host: str) -> str | None:
    if not value or len(value) > 1500 or any(c.isspace() or c == "\\" for c in value):
        return None
    try:
        url = urlsplit(value)
    except ValueError:
        return None
    if url.scheme != "https" or url.netloc != host or len(url.path) < 2:
        return None
    return url._replace(query="", fragment="").geturl()


def parse_feed(raw: bytes, publisher: str, stamp: datetime) -> list[dict]:
    # Only ordinary UTF-8 RSS, without external entities or internal DTDs.
    xml = raw.decode("utf-8-sig")
    if "<!DOCTYPE" in xml.upper() or "\x00" in xml:
        raise ValueError("Unsupported feed")
    items = ET.fromstring(xml).findall("./channel/item")
    if not items:
        raise ValueError("No RSS items")
    host, image_host = FEEDS[publisher]
    stories = []
    for item in items:
        url = link(item.findtext("link"), host)
        title = text(item.findtext("title"))
        if not url or not 12 <= len(title) <= 300 or SKIP.search(title + " " + url):
            continue
        try:
            published = parsedate_to_datetime(item.findtext("pubDate") or "")
            if not published.tzinfo or published > stamp:
                continue
            published = published.astimezone(timezone.utc)
        except (ValueError, TypeError, OverflowError):
            continue
        day = published.astimezone(EAT).date()
        if day < stamp.astimezone(EAT).date() - timedelta(days=ARCHIVE_DAYS):
            continue
        thumb = item.find("enclosure")
        image = link(thumb.get("url"), image_host) if thumb is not None else None
        preview = text(item.findtext("description"))
        if len(preview) > 240:
            preview = preview[:240].rsplit(" ", 1)[0] + "…"
        stories.append({"title": title, "url": url, "source": publisher, "image": image,
                        "preview": preview, "published": published.isoformat(), "day": day.isoformat()})
    return stories


async def fetch(client, publisher, stamp, backfill):
    host, _ = FEEDS[publisher]
    stories: list[dict] = []
    first = (stamp.astimezone(EAT).date() - timedelta(days=ARCHIVE_DAYS)).isoformat()
    for page in range(1, (ARCHIVE_DAYS + 2) if backfill else 2):
        url = f"https://{host}/feed" + (f"?paged={page}" if page > 1 else "")
        try:
            async with client.stream("GET", url) as response:
                response.raise_for_status()
                data = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(data) + len(chunk) > 1_000_000:
                        raise ValueError("Oversized feed")
                    data.extend(chunk)
            batch = parse_feed(bytes(data), publisher, stamp)
        except (httpx.HTTPError, ValueError, ET.ParseError) as exc:
            log.warning("News feed %s page %s unavailable (%s)", publisher, page, type(exc).__name__)
            return stories, page == 1
        if not batch or (stories and batch[0]["url"] == stories[0]["url"]):
            break
        stories.extend(batch)
        if min(article["day"] for article in batch) <= first:
            break
    return stories, False


def merge(stories, stamp):
    first = (stamp.astimezone(EAT).date() - timedelta(days=ARCHIVE_DAYS)).isoformat()
    by_url = {s["url"]: s for s in stories if s["day"] >= first and s["published"] <= stamp.isoformat()}
    seen = set()
    output = []
    for story in sorted(by_url.values(), key=lambda s: s["published"], reverse=True):
        key = re.sub(r"\W+", "", story["title"].casefold())
        if key not in seen:
            output.append(story)
            seen.add(key)
    return output


async def refresh(background_tasks: BackgroundTasks | None = None) -> dict:
    stamp = now()
    old = await db.api_cache.find_one({"key": KEY}) or {}
    if old.get("refresh_after", "") > stamp.isoformat():
        return old
    if (background_tasks is not None and old.get("stories") and old.get("updated")
            and datetime.fromisoformat(old["updated"]).astimezone(EAT).date() == stamp.astimezone(EAT).date()):
        if (old.get("busy_until") or "") <= stamp.isoformat():
            background_tasks.add_task(refresh)
        return old
    lease = new_id()
    async with db.transaction() as conn:
        await db.lock(conn, KEY)
        old = await db.api_cache.find_one({"key": KEY}) or {}
        if max(old.get("refresh_after", ""), old.get("busy_until", "")) > stamp.isoformat():
            return old
        await db.api_cache.update_one({"key": KEY}, {"$set": {"lease": lease,
                                      "busy_until": stamp + timedelta(minutes=2)}}, upsert=True)

    backfill = not old.get("stories") or (old.get("updated") or "") < (stamp - timedelta(hours=18)).isoformat()
    async with httpx.AsyncClient(timeout=httpx.Timeout(6, connect=4), headers={"User-Agent": "OddsArena/1.0 RSS"}) as client:
        feeds = await asyncio.gather(*(fetch(client, p, stamp, backfill) for p in FEEDS))
    missing = [name for name, (_, failed) in zip(FEEDS, feeds) if failed]
    items = [article for batch, _ in feeds for article in batch]
    tomorrow = stamp.astimezone(EAT).date() + timedelta(days=1)
    midnight = datetime.combine(tomorrow, time.min, tzinfo=EAT).astimezone(timezone.utc)
    due = min(midnight, stamp + timedelta(minutes=10 if missing else 30))
    saved = {"stories": merge([*old.get("stories", []), *items], stamp),
             "missing": missing, "busy_until": "", "refresh_after": due.isoformat(),
             "updated": stamp.isoformat() if len(missing) < len(FEEDS) else old.get("updated"),
             "expires": stamp + timedelta(days=ARCHIVE_DAYS + 1)}
    await db.api_cache.update_one({"key": KEY, "lease": lease}, {"$set": saved})
    return saved


@router.get("/news")
async def news(background_tasks: BackgroundTasks = None):  # type: ignore[assignment]
    data = await refresh(background_tasks)
    if not data.get("updated"):
        raise HTTPException(503, "News is temporarily unavailable. Please try again shortly.")
    stamp = now()
    today = stamp.astimezone(EAT).date()
    dates = [(today - timedelta(days=i)).isoformat() for i in range(ARCHIVE_DAYS + 1)]
    return {"dates": dates, "stories": [s for s in data["stories"] if s["day"] in dates],
            "updated": data["updated"], "partial": bool(data["missing"])}


async def refresh_news():
    while True:
        try:
            cache = await refresh()
            due = cache.get("refresh_after")
            delay = (datetime.fromisoformat(due) - now()).total_seconds() if due else 60
        except Exception:
            log.exception("Failed to refresh the blog news")
            delay = 300
        await asyncio.sleep(max(30, delay))
