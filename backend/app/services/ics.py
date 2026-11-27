"""Import / export iCalendar (.ics) — emplois du temps étudiants (ADE, Google, Outlook)."""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from icalendar import Calendar
from icalendar import Event as IcsEvent

PARIS = ZoneInfo("Europe/Paris")


def _to_local(value) -> datetime:
    if isinstance(value, datetime):
        return value.astimezone(PARIS).replace(tzinfo=None) if value.tzinfo else value
    if isinstance(value, date):
        return datetime.combine(value, time(0))
    raise ValueError(f"Date invalide : {value!r}")


def parse_ics(data: bytes) -> list[dict]:
    """Renvoie une liste de dicts {uid, title, start, end, location}."""
    try:
        cal = Calendar.from_ical(data)
    except Exception as exc:  # icalendar lève des ValueError variées
        raise ValueError("Fichier .ics illisible") from exc
    events = []
    for comp in cal.walk("VEVENT"):
        if comp.get("DTSTART") is None:
            continue
        start = _to_local(comp.get("DTSTART").dt)
        if comp.get("DTEND") is not None:
            end = _to_local(comp.get("DTEND").dt)
        elif comp.get("DURATION") is not None:
            end = start + comp.get("DURATION").dt
        else:
            end = start + timedelta(hours=1)
        if end <= start:
            end = start + timedelta(hours=1)
        title = str(comp.get("SUMMARY", "Cours")).strip() or "Cours"
        location = str(comp.get("LOCATION", "")).strip() or None
        uid = str(comp.get("UID", "")).strip() or f"{title}-{start.isoformat()}"
        events.append({"uid": uid, "title": title, "start": start, "end": end, "location": location})
    return events


def build_ics(events: list[dict], name: str = "Emploi du temps") -> bytes:
    """events: dicts {uid, title, start, end, location?} (datetimes naïfs = heure de Paris)."""
    cal = Calendar()
    cal.add("prodid", "-//GroupPilot//FR")
    cal.add("version", "2.0")
    cal.add("x-wr-calname", name)
    for e in events:
        ev = IcsEvent()
        ev.add("uid", e["uid"])
        ev.add("summary", e["title"])
        ev.add("dtstart", e["start"].replace(tzinfo=PARIS))
        ev.add("dtend", e["end"].replace(tzinfo=PARIS))
        ev.add("dtstamp", datetime.now(PARIS))
        if e.get("location"):
            ev.add("location", e["location"])
        cal.add_component(ev)
    return cal.to_ical()
