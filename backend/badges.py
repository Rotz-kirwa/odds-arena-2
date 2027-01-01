"""Keep fixture artwork on the public CDN for the corresponding feed."""
import re


def image_url(value, prefix: str) -> str | None:
    if not isinstance(value, str):
        return None
    filename = value.removeprefix(prefix)
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,200}\.(?:png|webp|jpe?g)", filename):
        return None
    return prefix + filename


def footystats_badge(value, folder: str) -> str | None:
    if isinstance(value, str):
        value = value.removeprefix(f"{folder}/")
    return image_url(value, f"https://cdn.footystats.org/img/{folder}/")


def nba_badge(value) -> str | None:
    prefix = "https://a.espncdn.com/i/teamlogos/nba/500/"
    return image_url(value, prefix + "scoreboard/") or image_url(value, prefix)


def fixture_badges(home, away, league) -> dict:
    return {key: value for key, value in (
        ("home_logo", home), ("away_logo", away), ("league_logo", league)
    ) if value}
