import re
import unicodedata


def football_pair(match):
    """Compare team names across feeds without relying on either provider's IDs."""
    def name(side):
        text = unicodedata.normalize("NFKD", match[side]).encode("ascii", "ignore").decode().lower()
        tokens = re.findall(r"[a-z0-9]+", text)
        return "".join("united" if word == "utd" else word for word in tokens if word not in {"fc", "afc", "cf", "sc"})

    return name("home"), name("away")


def american_price(line):
    price = int(line["close"]["odds"])
    if abs(price) < 100:
        raise ValueError("Missing or invalid moneyline")
    return 1 + (price / 100 if price > 0 else 100 / -price)


def satisfies(pick: str, h: int, a: int) -> bool:
    if pick == "1":
        return h > a
    if pick == "2":
        return a > h
    if pick == "X":
        return h == a
    if pick == "1X":
        return h >= a
    if pick == "X2":
        return a >= h
    if pick == "12":
        return h != a
    if pick == "GG":
        return h > 0 and a > 0
    if pick == "NG":
        return h == 0 or a == 0
    if pick[:1] in "OU" and len(pick) > 1:
        line = float(pick[1:])
        return (h + a > line) if pick[0] == "O" else (h + a < line)
    raise ValueError(f"Unsupported pick {pick}")
