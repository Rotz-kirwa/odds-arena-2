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
