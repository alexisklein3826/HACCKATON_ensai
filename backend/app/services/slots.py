"""Calcul des créneaux libres à partir d'intervalles occupés (fonctions pures, testées)."""
from datetime import datetime, time, timedelta

Interval = tuple[datetime, datetime]


def merge_intervals(intervals: list[Interval]) -> list[Interval]:
    """Trie et fusionne les intervalles qui se chevauchent ou se touchent."""
    merged: list[Interval] = []
    for s, e in sorted(i for i in intervals if i[1] > i[0]):
        if merged and s <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], e))
        else:
            merged.append((s, e))
    return merged


def free_slots(
    busy: list[Interval],
    range_start: datetime,
    range_end: datetime,
    min_duration: timedelta,
    day_start_hour: int = 8,
    day_end_hour: int = 22,
) -> list[Interval]:
    """Fenêtres libres (>= min_duration) dans [range_start, range_end], limitées
    chaque jour à [day_start_hour, day_end_hour[. Résultat trié chronologiquement."""
    busy = merge_intervals(busy)
    result: list[Interval] = []
    day = range_start.date()
    while day <= range_end.date():
        ws = max(datetime.combine(day, time(day_start_hour)), range_start)
        day_end = (
            datetime.combine(day + timedelta(days=1), time(0))
            if day_end_hour >= 24
            else datetime.combine(day, time(day_end_hour))
        )
        we = min(day_end, range_end)
        cursor = ws
        for bs, be in busy:
            if cursor >= we:
                break
            if be <= cursor or bs >= we:
                continue
            if bs - cursor >= min_duration:
                result.append((cursor, bs))
            cursor = max(cursor, be)
        if we - cursor >= min_duration:
            result.append((cursor, we))
        day += timedelta(days=1)
    return result
