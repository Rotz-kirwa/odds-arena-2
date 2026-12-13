import random
from datetime import date, timedelta

LEAGUES = {
    "football": [
        ("Premier League", "eng", ["Man City", "Arsenal", "Liverpool", "Chelsea", "Tottenham", "Man United", "Newcastle"]),
        ("La Liga", "es", ["Real Madrid", "Barcelona", "Villarreal", "Sevilla"]),
        ("Serie A", "it", ["AC Milan", "Atalanta", "Inter", "Juventus", "Napoli", "Roma"]),
        ("Bundesliga", "de", ["Bayern Munich", "RB Leipzig", "Dortmund"]),
        ("Ligue 1", "fr", ["PSG", "Lille", "Marseille"]),
        ("Eredivisie", "nl", ["Ajax", "PSV", "Feyenoord"]),
        ("Primeira Liga", "pt", ["Sporting CP", "Porto", "Benfica"]),
        ("MLS", "us", ["LA Galaxy", "Inter Miami"]),
    ],
    "basketball": [
        ("NBA", "us", ["Lakers", "Celtics", "Warriors", "Nuggets", "Bucks", "Knicks", "Heat", "Suns"]),
        ("EuroLeague", "eu", ["Real Madrid BC", "Olympiacos"]),
    ],
}
COUNTS = {"football": 12, "basketball": 6, "jackpots": 6}
TIMES = ["13:30", "14:00", "15:30", "16:30", "17:15", "18:30", "19:45", "20:15", "21:00", "22:00", "02:30", "03:30"]
FOOT_PICKS = ["1", "1", "1", "2", "X", "1X", "X2", "GG", "O2.5", "U2.5"]
BASK_PICKS = ["1", "1", "2", "2", "O220", "U215"]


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
    if pick == "GG":
        return h > 0 and a > 0
    if pick[0] in "OU":
        line = float(pick[1:])
        return (h + a > line) if pick[0] == "O" else (h + a < line)
    return False


def _score(rng, sport):
    if sport == "basketball":
        return rng.randint(92, 128), rng.randint(92, 128)
    return rng.choice([0, 0, 1, 1, 1, 2, 2, 3, 4]), rng.choice([0, 0, 1, 1, 2, 2, 3])


def _fit_score(rng, sport, pick, want):
    for _ in range(200):
        h, a = _score(rng, sport)
        if satisfies(pick, h, a) == want:
            return h, a
    return _score(rng, sport)


def _form(rng):
    return [rng.choice("WWWDDL") for _ in range(5)]


def _h2h(rng, sport, home, away, day: date):
    out = []
    for i in range(5):
        h, a = _score(rng, sport)
        d = day - timedelta(days=rng.randint(60, 200) * (i + 1))
        flip = rng.random() < 0.5
        out.append({"date": d.isoformat(), "home": away if flip else home, "away": home if flip else away, "score": f"{h} - {a}"})
    return out


def generate_day(day: date, sport: str):
    rng = random.Random(f"{day.isoformat()}-{sport}")
    pool_sport = "football" if sport == "jackpots" else sport
    pairs = []
    for league, flag, teams in LEAGUES[pool_sport]:
        for i, h in enumerate(teams):
            for a in teams[i + 1:]:
                pairs.append((league, flag, h, a) if rng.random() < 0.5 else (league, flag, a, h))
    rng.shuffle(pairs)
    used, matches = set(), []
    for league, flag, home, away in pairs:
        if home in used or away in used:
            continue
        used.update([home, away])
        idx = len(matches)
        picks = BASK_PICKS if sport == "basketball" else FOOT_PICKS
        pick = rng.choice(picks)
        conf = rng.randint(60, 72) if sport == "jackpots" else rng.randint(68, 89)
        odds = round(max(1.25, (100 / conf) * rng.uniform(1.15, 1.7)), 2)
        if sport == "jackpots":
            odds = round(odds * rng.uniform(1.2, 1.8), 2)
        ph, pa = _fit_score(rng, pool_sport, pick, True)
        matches.append({
            "id": f"{day.isoformat()}-{sport}-{idx}",
            "date": day.isoformat(), "sport": sport, "league": league, "flag": flag,
            "home": home, "away": away, "time": rng.choice(TIMES), "pick": pick,
            "score": f"{ph} - {pa}", "conf": conf, "odds": odds,
            "form_home": _form(rng), "form_away": _form(rng),
            "h2h": _h2h(rng, pool_sport, home, away, day),
            "status": "pending", "ft": None,
        })
        if len(matches) >= COUNTS[sport]:
            break
    matches.sort(key=lambda m: m["time"])
    return matches


def settle(match: dict):
    rng = random.Random(f"settle-{match['id']}")
    won = rng.random() < match["conf"] / 100
    sport = "football" if match["sport"] == "jackpots" else match["sport"]
    h, a = _fit_score(rng, sport, match["pick"], won)
    return {"status": "won" if won else "lost", "ft": f"{h} - {a}"}
