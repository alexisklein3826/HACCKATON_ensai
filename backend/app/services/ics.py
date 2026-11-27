"""Import / export iCalendar (.ics) — emplois du temps étudiants (ADE, Google, Outlook)."""
import re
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


# --- Matière & type de créneau --------------------------------------------------
# Titres Pamplemousse : « <Matière> <CODE>[-M] - <Enseignant> », parfois tronqués à ~50 caractères.
_CODE = re.compile(r"\s+(1A[A-Z]{3}\d{2})(?:-[A-Z]+)?\b")
_PARTIAL_CODE = re.compile(r"\s+1A[A-Z]{0,4}\d?$")
_INFO = re.compile(r"vacances|f[ée]ri[ée]|rentr[ée]e|rattrapage|holiday", re.I)
_GROUP_CODES = {"1ASTA12", "1ASTA15", "1AECO07"}  # projets encadrés
_CM_ROOMS = {"013", "13"}  # grandes salles où ont lieu des cours magistraux (en plus des amphis)

# Palette lisible en clair comme en sombre (attribuée par matière, sans doublon par utilisateur)
PALETTE = ["#3b82f6", "#f97316", "#10b981", "#ec4899", "#8b5cf6", "#eab308", "#06b6d4", "#ef4444",
           "#84cc16", "#6366f1", "#14b8a6", "#f43f5e", "#a855f7", "#0ea5e9", "#d97706", "#22c55e"]
INFO_COLOR = "#94a3b8"


def classify(title: str, location: str | None) -> tuple[str, str]:
    """(matière, type) à partir du titre et de la salle d'un cours importé.
    type : cm (amphi) | tp (salle info « * ») | td (autre salle) | groupe (projets) | sport | autre (infos)."""
    t = " ".join(title.split())
    m = _CODE.search(t)
    if m:
        subject, code = t[: m.start()], m.group(1)
    else:
        subject, code = re.split(r"\s+-\s+|\s+-$", t)[0], None
        cut_code = _PARTIAL_CODE.search(subject)  # tronqué au milieu du code : on retire le bout de code
        subject = _PARTIAL_CODE.sub("", subject)
        if len(t) >= 48 and " - " not in t and not cut_code:
            subject = subject.rstrip(" ,") + "…"  # titre tronqué par l'export
    subject = re.sub(r"\s+-\s*M$", "", subject).strip(" -") or "Cours"
    loc = (location or "").lower()
    if _INFO.search(t):
        kind = "autre"
    elif subject.lower().startswith("sport"):
        kind, subject = "sport", "Sport"
    elif code in _GROUP_CODES or subject.lower().startswith("projet"):
        kind = "groupe"
    elif "amphi" in loc or loc.strip() in _CM_ROOMS:
        kind = "cm"
    elif loc.endswith("*"):
        kind = "tp"
    else:
        kind = "td"
    return subject, kind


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
    cal.add("prodid", "-//Confluence//FR")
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
