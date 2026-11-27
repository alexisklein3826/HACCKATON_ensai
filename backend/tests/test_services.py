from datetime import datetime, timedelta

from app.services.ics import build_ics, parse_ics
from app.services.planner import compute_load, place_sessions, plan_project
from app.services.slots import free_slots, merge_intervals

D = datetime(2026, 12, 1)  # un mardi


def h(hour, minute=0, day=0):
    return D + timedelta(days=day, hours=hour, minutes=minute)


def test_merge_intervals():
    assert merge_intervals([(h(10), h(11)), (h(9), h(10)), (h(14), h(15)), (h(14, 30), h(16))]) == [
        (h(9), h(11)), (h(14), h(16))]


def test_free_slots_basic():
    busy = [(h(9), h(10)), (h(12), h(14))]
    slots = free_slots(busy, h(0), h(23, 59), timedelta(hours=1), 8, 18)
    assert slots == [(h(8), h(9)), (h(10), h(12)), (h(14), h(18))]


def test_free_slots_min_duration_and_multi_day():
    busy = [(h(8), h(17, 30)), (h(8), h(12, day=1))]
    slots = free_slots(busy, h(0), h(23, day=1), timedelta(hours=1), 8, 18)
    # 17h30-18h trop court ; jour 1 : repas protégé 12h-12h45 (collé au cours)
    assert slots == [(h(12, 45, day=1), h(18, day=1))]


def test_free_slots_respects_range_start():
    slots = free_slots([], h(15, 20), h(17), timedelta(minutes=30), 8, 22)
    assert slots == [(h(15, 20), h(17))]


def test_free_slots_protect_meals():
    slots = free_slots([], h(0), h(23, 59), timedelta(minutes=30), 8, 22)
    assert slots == [(h(8), h(12, 15)), (h(13), h(19)), (h(20), h(22))]
    # sans protection : journée entière
    assert free_slots([], h(0), h(23, 59), timedelta(minutes=30), 8, 22, protect_breaks=False) == [(h(8), h(22))]


def test_meal_not_reserved_when_already_impossible():
    busy = [(h(11), h(14)), (h(18), h(21, 30))]  # cours sur les deux fenêtres
    slots = free_slots(busy, h(0), h(23, 59), timedelta(minutes=30), 8, 22)
    assert slots == [(h(8), h(11)), (h(14), h(18)), (h(21, 30), h(22))]


def test_meal_keeps_last_free_gap():
    busy = [(h(11, 30), h(12, 30)), (h(13, 15), h(14))]  # seul trou midi : 12h30-13h15
    slots = free_slots(busy, h(10), h(15), timedelta(minutes=15), 8, 22)
    assert slots == [(h(10), h(11, 30)), (h(14), h(15))]


def test_plan_balances_load_and_respects_deadline():
    start, deadline = h(0), h(0, day=14)
    tasks = plan_project([1, 2, 3], start, deadline, "rapport")
    load = compute_load(tasks, [1, 2, 3])
    assert max(load.values()) - min(load.values()) <= 3
    assert all(start <= t.start < t.due <= deadline for t in tasks)
    assert tasks[-1].due == deadline
    # les phases s'enchaînent
    assert all(a.start <= b.start for a, b in zip(tasks, tasks[1:]))


def test_plan_rejects_past_deadline():
    try:
        plan_project([1], h(10), h(9), "oral")
    except ValueError:
        return
    raise AssertionError("ValueError attendue")


def test_place_sessions_avoids_busy_and_due():
    busy = [(h(9), h(20))]  # jour 0 entièrement pris
    sessions = place_sessions(3, h(0), h(23, day=3), busy)
    assert sum((e - s for s, e in sessions), timedelta()) == timedelta(hours=3)
    assert all(s.date() != D.date() for s, _ in sessions)
    assert all(e <= h(23, day=3) for _, e in sessions)
    assert len({s.date() for s, _ in sessions}) == len(sessions)  # étalé : 1 session / jour


def test_ics_roundtrip():
    events = [{"uid": "a@x", "title": "Économétrie", "start": h(8, 30), "end": h(10), "location": "Amphi 1"}]
    parsed = parse_ics(build_ics(events))
    assert parsed == events


def test_classify_pamplemousse_titles():
    from app.services.ics import classify
    assert classify("Probabilités 1ASTA04-M - François PORTIER", "Amphi") == ("Probabilités", "cm")
    assert classify("Bases de données relationnelles 1AINF03 - Olivier ", "215*") == ("Bases de données relationnelles", "tp")
    assert classify("Anglais S1 1AHUM01 - Clare LAVELLE", "117") == ("Anglais S1", "td")
    assert classify("Algorithmique et complexité 1AINF04 - Ikko YAMANE", "013") == ("Algorithmique et complexité", "cm")
    assert classify("Compléments de probabilité - M 1ASTA08-M - X", "201") == ("Compléments de probabilité", "td")
    assert classify("Projet statistique 1ASTA15 - X", "120") == ("Projet statistique", "groupe")
    assert classify("Introduction à la statistique Inférentielle 1ASTA0", "Amphi") == ("Introduction à la statistique Inférentielle", "cm")
    assert classify("Sport SPORT -", None) == ("Sport", "sport")
    assert classify("Vacances scolaires - Holidays  -", None)[1] == "autre"


def test_meeting_never_eats_lunch():
    # trou de 1h15 le midi (cours jusqu'à 11h30 puis dès 12h45) : une réunion d'1h ne doit pas y être proposée
    busy = [(h(8), h(11, 30)), (h(12, 45), h(18))]
    slots = free_slots(busy, h(8), h(18), timedelta(hours=1), 8, 18)
    assert slots == []
    # idem pour le travail planifié : la session ne déborde pas sur les 45 min du repas
    sessions = place_sessions(1, h(8), h(18), busy)
    assert all(e <= h(12) or s >= h(12, 45) for s, e in sessions)
    assert sum((e - s for s, e in sessions), timedelta()) <= timedelta(minutes=30)
