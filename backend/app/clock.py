"""Horloge de l'appli, avec un mode démo.

`GP_DEMO_DATE=lundi` (ou une date AAAA-MM-JJ) dans backend/.env fait croire à toute l'appli — serveur et
interface (`clock_offset_ms` dans /auth/config) — qu'on est ce jour-là, à l'heure réelle. Vide = heure réelle.
Tout le code passe par `now()` / `today()` au lieu de `datetime.now()` / `date.today()`.
"""
import os
from datetime import date, datetime, timedelta
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


def compute_offset(value: str | None, real_today: date) -> timedelta:
    v = (value or "").strip().lower()
    if not v:
        return timedelta(0)
    if v in ("lundi", "monday"):
        target = real_today + timedelta(days=(7 - real_today.weekday()) % 7)  # aujourd'hui si on est lundi
    else:
        target = date.fromisoformat(v)
    return timedelta(days=(target - real_today).days)


OFFSET = compute_offset(os.getenv("GP_DEMO_DATE"), date.today())


def now() -> datetime:
    return datetime.now() + OFFSET


def today() -> date:
    return date.today() + OFFSET


def offset_ms() -> int:
    return int(OFFSET.total_seconds() * 1000)
