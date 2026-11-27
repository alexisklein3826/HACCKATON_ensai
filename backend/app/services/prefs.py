"""Préférences de travail (questionnaires) -> fenêtres horaires utilisables par le planificateur.

Tout est pur (pas de base de données) pour être testé facilement.
"""
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

Interval = tuple[datetime, datetime]

SKILLS = ["code", "stats", "redaction", "oral", "biblio", "forme", "orga"]
PERIODS = {"matin": (time(8), time(12)), "aprem": (time(13), time(18)), "soir": (time(18), time(22))}
MARGIN = timedelta(hours=1)  # pas de session juste après le réveil / juste avant le coucher


def _t(s: str) -> time:
    h, m = map(int, s.split(":"))
    return time(h % 24, m)


@dataclass
class Prefs:
    skills: dict = field(default_factory=dict)
    likes: set = field(default_factory=set)
    avoids: set = field(default_factory=set)
    availability: list = field(default_factory=lambda: [[] for _ in range(7)])
    wake_week: str = "07:30"
    sleep_week: str = "23:30"
    wake_weekend: str = "09:30"
    sleep_weekend: str = "00:30"
    chronotype: str = "neutre"
    has_profile: bool = False


def prefs_of(profile) -> Prefs:
    """UserProfile (ou None) -> Prefs."""
    if profile is None:
        return Prefs()
    avail = list(profile.availability or [])[:7]
    avail += [[] for _ in range(7 - len(avail))]
    return Prefs(skills=dict(profile.skills or {}), likes=set(profile.likes or []), avoids=set(profile.avoids or []),
                 availability=avail, wake_week=profile.wake_week, sleep_week=profile.sleep_week,
                 wake_weekend=profile.wake_weekend, sleep_weekend=profile.sleep_weekend,
                 chronotype=profile.chronotype, has_profile=True)


def awake(p: Prefs, d: date) -> Interval:
    """Fenêtre d'éveil « utile » du jour d : [réveil + 1 h, coucher − 1 h], bornée à la journée."""
    weekend = d.weekday() >= 5
    w = _t(p.wake_weekend if weekend else p.wake_week)
    s = _t(p.sleep_weekend if weekend else p.sleep_week)
    start = datetime.combine(d, w) + MARGIN
    end = datetime.combine(d, s)
    if s <= w:  # coucher après minuit
        end += timedelta(days=1)
    end = min(end - MARGIN, datetime.combine(d + timedelta(days=1), time(0)))
    return start, max(start, end)


def preferred(p: Prefs, d: date) -> list[Interval]:
    """Créneaux « j'aime travailler » du jour d, limités aux heures d'éveil."""
    a0, a1 = awake(p, d)
    out = []
    for period in p.availability[d.weekday()]:
        if period not in PERIODS:
            continue
        s, e = (datetime.combine(d, x) for x in PERIODS[period])
        s, e = max(s, a0), min(e, a1)
        if e > s:
            out.append((s, e))
    return sorted(out)


def intersect(a: list[Interval], b: list[Interval]) -> list[Interval]:
    out = []
    for s1, e1 in a:
        for s2, e2 in b:
            s, e = max(s1, s2), min(e1, e2)
            if e > s:
                out.append((s, e))
    return sorted(out)


def chrono_rank(p: Prefs, dt: datetime) -> float:
    """Ordre de préférence dans la journée : un profil du matin prend d'abord les créneaux tôt,
    un profil du soir les créneaux tardifs (pic de forme)."""
    minutes = dt.hour * 60 + dt.minute
    if p.chronotype == "soir":
        return -minutes
    if p.chronotype == "matin":
        return minutes
    return abs(minutes - 14 * 60)  # neutre : autour du début d'après-midi
