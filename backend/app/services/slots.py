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


# Pauses vitales protégées (repas, douche…) : (début fenêtre, fin fenêtre, durée, heure idéale).
# Jamais affichées dans l'agenda : on retire simplement ce temps des créneaux proposés.
BREAKS = [
    (time(11, 30), time(14, 0), timedelta(minutes=45), time(12, 15)),  # midi
    (time(18, 30), time(21, 30), timedelta(hours=1), time(19, 0)),     # soir
]
_MIN_LEFTOVER = timedelta(minutes=30)


def _breaks(day, meals=None) -> list[tuple[datetime, datetime, timedelta, datetime]]:
    """Fenêtres de repas du jour : horaires par défaut, ou heures de repas de la personne (déjeuner, dîner)."""
    if not meals:
        return [(datetime.combine(day, a), datetime.combine(day, b), dur, datetime.combine(day, c)) for a, b, dur, c in BREAKS]
    lunch, dinner = (datetime.combine(day, t) for t in meals)
    return [(lunch - timedelta(minutes=45), lunch + timedelta(hours=1, minutes=45), timedelta(minutes=45), lunch),
            (dinner - timedelta(minutes=45), dinner + timedelta(hours=2), timedelta(hours=1), dinner)]


def break_reservations(busy: list[Interval], day, meals=None) -> list[Interval]:
    """Pour chaque pause du jour : si un trou assez long existe dans sa fenêtre, on y réserve
    la durée (au plus près de l'heure idéale, collée à un bord si le reste serait inutilisable).
    S'il n'y a déjà plus de trou suffisant (cours…), rien n'est réservé."""
    busy = merge_intervals(busy)
    out: list[Interval] = []
    for ws, we, dur, pref in _breaks(day, meals):
        gaps, cursor = [], ws
        for bs, be in busy:
            if be <= cursor or bs >= we:
                continue
            if bs > cursor:
                gaps.append((cursor, bs))
            cursor = max(cursor, be)
        if cursor < we:
            gaps.append((cursor, we))
        best = None
        for gs, ge in gaps:
            if ge - gs < dur:
                continue
            start = min(max(pref, gs), ge - dur)
            if start - gs < _MIN_LEFTOVER:
                start = gs
            elif ge - (start + dur) < _MIN_LEFTOVER:
                start = ge - dur
            if best is None or abs(start - pref) < abs(best - pref):
                best = start
        if best is not None:
            out.append((best, best + dur))
    return out


def free_slots(
    busy: list[Interval],
    range_start: datetime,
    range_end: datetime,
    min_duration: timedelta,
    day_start_hour: int = 8,
    day_end_hour: int = 22,
    protect_breaks: bool = True,
) -> list[Interval]:
    """Fenêtres libres (>= min_duration) dans [range_start, range_end], limitées
    chaque jour à [day_start_hour, day_end_hour[, hors pauses repas protégées.
    Résultat trié chronologiquement."""
    busy = merge_intervals(busy)
    if protect_breaks:
        extra: list[Interval] = []
        day = range_start.date()
        while day <= range_end.date():
            extra += break_reservations(busy, day)
            day += timedelta(days=1)
        busy = merge_intervals(busy + extra)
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


def free_in_windows(busy: list[Interval], windows: list[Interval], min_duration: timedelta,
                    protect_breaks: bool = True, meals=None) -> list[Interval]:
    """Parties libres (>= min_duration) de fenêtres quelconques (ex. heures d'éveil d'un jour),
    hors pauses repas protégées (même règle que free_slots)."""
    busy = merge_intervals(busy)
    if protect_breaks and windows:
        days: set = set()
        for ws, we in windows:
            day = ws.date()
            while day <= we.date():
                days.add(day)
                day += timedelta(days=1)
        extra: list[Interval] = []
        for day in sorted(days):
            extra += break_reservations(busy, day, meals)
        busy = merge_intervals(busy + extra)
    result: list[Interval] = []
    for ws, we in merge_intervals(windows):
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
    return result
