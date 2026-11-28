"""Réinitialise la base (efface TOUS les comptes) et crée une démo pensée pour présenter chaque fonctionnalité.

- 3 comptes : alexis / remi / marius — mot de passe demo1234 — groupe « Équipe projets 1A » (code STAT1A)
- Emploi du temps du S1 de 1A, propre (une ligne par cours), avec les vraies matières ; groupes de TD :
  A = Alexis et Marius, B = Rémi ; mercredi après-midi libre pour tous (créneau commun idéal)
- Projet statistique planifié : rétroplanning, tâche à deux, commentaires @mentions, sondages, tchat, activité, bilan ;
  la tâche en cours se rend sous 24 h (rappel automatique)
- Projet d'économie en attente : Rémi et Marius ont répondu au questionnaire, il ne manque qu'Alexis
  -> en démo, Alexis répond puis génère le rétroplanning
- Réunions (une invitation en attente pour Alexis), notifications, fichiers, travail personnel,
  2 partiels avec séances de révision (2 h 30 déjà faites pour le premier)

Usage : python seed.py   (depuis backend/)
"""
import random
import shutil
from datetime import date, datetime, time, timedelta

from app import clock as _clock

from sqlmodel import Session, SQLModel, select

from app.auth import hash_password
from app.db import UPLOAD_DIR, engine, init_db
from app.models import (Activity, Channel, Event, Exam, Group, Membership, Message, Notification, PersonalTask, Poll,
                        PollOption, PollVote, Project, ProjectAnswer, Task, TaskComment, TaskMember, User, UserProfile)
from app.routers.events import SLOT_TO_KIND, assign_colors
from app.routers.exams import DEFAULT_HOURS, schedule_exam
from app.routers.files import save_group_file
from app.routers.profiles import member_contexts
from app.routers.projects import schedule_task
from app.services.planner import SKILL_OF, assign_tasks, plan_project
from app.services.slots import free_slots

PASSWORD = "demo1234"
# (identifiant, nom affiché, couleur, groupe de TD)
TEAM = [("alexis", "Alexis", "#22d3ee", "A"), ("remi", "Rémi", "#f59e0b", "B"), ("marius", "Marius", "#a78bfa", "A")]

# --- Emploi du temps -------------------------------------------------------------------------------
# Semaine type du S1 de 1A : (jour, début, fin, matière, type, salle, groupes de TD concernés)
WEEK = [
    (0, "08:05", "09:30", "Méthodes d'analyse factorielle", "cm", "Amphi", "AB"),
    (0, "09:45", "12:45", "Probabilités", "td", "117", "A"),
    (0, "09:45", "12:45", "Bases de données relationnelles", "tp", "215*", "B"),
    (0, "14:00", "15:30", "Anglais S1", "td", "201", "A"),
    (0, "15:30", "17:00", "Anglais S1", "td", "203", "B"),
    (1, "08:05", "09:30", "Algorithmique et complexité", "cm", "Amphi", "AB"),
    (1, "09:45", "12:45", "Probabilités", "cm", "Amphi", "AB"),
    (1, "14:00", "17:00", "Bases de données relationnelles", "tp", "112*", "A"),
    (1, "14:00", "17:00", "Probabilités", "td", "118", "B"),
    (2, "08:05", "09:30", "Bases de données relationnelles", "cm", "013", "AB"),
    (2, "09:45", "12:45", "Questions macroéconomiques contemporaines", "cm", "Amphi", "AB"),
    # mercredi après-midi : libre pour tout le monde
    (3, "09:45", "12:45", "Méthodes d'analyse factorielle", "td", "103", "A"),
    (3, "09:45", "12:45", "Questions macroéconomiques contemporaines", "td", "204", "B"),
    (3, "14:00", "15:30", "Langue vivante 2 (S1) LO1", "td", "202", "A"),
    (3, "15:30", "17:00", "Langue vivante 2 (S1) LO1", "td", "207", "B"),
    (4, "08:05", "09:30", "Algorithmique et complexité", "tp", "109*", "A"),
    (4, "08:05", "09:30", "Algorithmique et complexité", "tp", "111*", "B"),
    (4, "09:45", "12:45", "Modélisation microéconomique", "cm", "Amphi", "AB"),
    (4, "14:00", "17:00", "Questions macroéconomiques contemporaines", "td", "204", "A"),
    (4, "14:00", "17:00", "Méthodes d'analyse factorielle", "td", "103", "B"),
]
# Activités perso récurrentes : (identifiant, jour, début, fin, titre, type)
# Activités récurrentes (modèle Routine) : (identifiant, titre, type, jours, début, fin)
ROUTINES = [
    # Alexis : sport, job du jeudi soir, footing du samedi
    ("alexis", "Sport", "sport", [0], "17:30", "19:00"),
    ("alexis", "Job étudiant — bibliothèque", "job", [3], "18:30", "21:30"),
    ("alexis", "Footing au Thabor", "sport", [5], "10:00", "11:00"),
    # Rémi : sport, foot, bureau de l'asso, repas de famille du dimanche
    ("remi", "Sport", "sport", [0], "17:30", "19:00"),
    ("remi", "Foot avec l'asso", "sport", [2], "18:00", "20:00"),
    ("remi", "Réunion du BDE", "asso", [1], "17:15", "18:30"),
    ("remi", "Repas de famille", "autre", [6], "12:00", "15:00"),
    # Marius : bus quotidien, guitare, piscine, job du samedi
    ("marius", "Bus Rennes → Ker Lann", "trajet", [0, 1, 2, 3, 4], "07:20", "08:00"),
    ("marius", "Cours de guitare", "autre", [1], "18:00", "19:00"),
    ("marius", "Piscine", "sport", [4], "18:00", "19:00"),
    ("marius", "Job — marché des Lices", "job", [5], "09:00", "13:00"),
]

# --- Fichiers partagés -------------------------------------------------------------------------------
CSV = "quartier,surface_m2,loyer_eur,meuble,distance_ensai_km\n" + "\n".join(
    f"{q},{s},{round(180 + s * 17.5 + (60 if m else 0) - d * 12 + random.Random(i).randint(-40, 40))},{m},{d}"
    for i, (q, s, m, d) in enumerate([
        ("Centre", 18, 1, 6.5), ("Centre", 22, 1, 6.5), ("Villejean", 20, 1, 4.0), ("Villejean", 25, 0, 4.0),
        ("Beaulieu", 19, 1, 5.5), ("Beaulieu", 30, 0, 5.5), ("Bruz", 24, 1, 0.8), ("Bruz", 35, 0, 0.8),
        ("Bruz", 18, 1, 1.2), ("Cleunay", 21, 1, 3.5), ("Cleunay", 28, 0, 3.5), ("Sainte-Anne", 17, 1, 6.8),
        ("Thabor", 26, 1, 7.2), ("Saint-Jacques", 23, 0, 2.5), ("Saint-Jacques", 31, 1, 2.5), ("Ker Lann", 20, 1, 0.3),
    ])
)
STAT = "Projet statistique"
FILES = [
    ("alexis", STAT, "Consignes_projet.md",
     "# Projet statistique — 1A\n\n**Sujet** : quels facteurs expliquent le loyer des logements étudiants à Rennes ?\n\n"
     "## Livrables\n- Rapport PDF (12 pages max) : données, méthodologie, résultats, limites\n- Script R commenté et reproductible\n"
     "- Soutenance de 10 min + 5 min de questions\n\n## Attendus\n- Statistiques descriptives et graphiques (ggplot2)\n"
     "- Tests (Student, Wilcoxon, chi²) et intervalles de confiance\n- Régression linéaire multiple, diagnostic des résidus\n"),
    ("remi", STAT, "loyers_rennes.csv", CSV),
    ("marius", STAT, "analyse_loyers.R",
     "library(tidyverse)\n\nloyers <- read_csv(\"loyers_rennes.csv\")\n\n# Descriptif\nsummary(loyers)\n"
     "ggplot(loyers, aes(surface_m2, loyer_eur, colour = factor(meuble))) + geom_point() + geom_smooth(method = \"lm\")\n\n"
     "# Test : les meublés sont-ils plus chers ?\nt.test(loyer_eur ~ meuble, data = loyers)\n\n"
     "# Modèle\nmod <- lm(loyer_eur ~ surface_m2 + meuble + distance_ensai_km, data = loyers)\nsummary(mod)\npar(mfrow = c(2, 2)); plot(mod)\n"),
    ("remi", STAT, "Plan_du_rapport.md",
     "1. Introduction et problématique\n2. Données : source, nettoyage, variables\n3. Analyse descriptive\n"
     "4. Tests d'hypothèses\n5. Régression linéaire multiple\n6. Limites et conclusion\n"),
    ("alexis", "Probabilités", "Fiche_lois_usuelles.md",
     "# Fiche — Lois usuelles\n- Discrètes : Bernoulli, binomiale, géométrique, Poisson\n- Continues : uniforme, exponentielle, normale\n"
     "- Espérance, variance, fonction caractéristique\n- TCL : (X̄ − μ) / (σ/√n) → N(0, 1)\n"),
    ("marius", "Questions macroéconomiques contemporaines", "Sujet_projet_economie.md",
     "# Projet d'économie\n\n**Sujet** : l'inflation de 2022-2024 a-t-elle réduit le pouvoir d'achat des étudiants ?\n\n"
     "- Données INSEE (IPC, loyers, alimentation) et budget type d'un étudiant\n- Rapport de 8 pages, sources citées\n"),
]

# --- Questionnaires -------------------------------------------------------------------------------------------
WEEKDAYS = lambda periods, weekend: [periods] * 5 + [weekend] * 2  # noqa: E731
PROFILES = {
    "alexis": dict(skills={"code": 4, "stats": 4, "redaction": 3, "oral": 3, "biblio": 2, "forme": 3, "orga": 3},
                   likes=["stats", "code"], avoids=["biblio"], availability=WEEKDAYS(["aprem", "soir"], ["aprem"]),
                   wake_week="07:30", sleep_week="00:00", wake_weekend="10:00", sleep_weekend="01:00",
                   chronotype="soir", meeting_mode="presentiel", meeting_freq="1/sem", contact="Messenger",
                   lunch_time="12:30", dinner_time="20:00", class_break=15, heavy_day=6),
    "remi": dict(skills={"code": 5, "stats": 3, "redaction": 2, "oral": 3, "biblio": 3, "forme": 4, "orga": 2},
                 likes=["code", "forme"], avoids=["redaction"], availability=WEEKDAYS(["matin", "aprem"], []),
                 wake_week="07:00", sleep_week="23:00", wake_weekend="09:00", sleep_weekend="00:00",
                 chronotype="matin", meeting_mode="visio", meeting_freq="2/sem", contact="Discord",
                 lunch_time="12:00", dinner_time="19:00", class_break=0, heavy_day=0),
    "marius": dict(skills={"code": 2, "stats": 4, "redaction": 5, "oral": 4, "biblio": 4, "forme": 3, "orga": 4},
                   likes=["redaction", "oral"], avoids=["code"], availability=WEEKDAYS(["aprem", "soir"], ["soir"]),
                   wake_week="07:30", sleep_week="01:00", wake_weekend="10:30", sleep_weekend="02:00",
                   chronotype="soir", meeting_mode="presentiel", meeting_freq="1/sem", contact="WhatsApp",
                   lunch_time="13:00", dinner_time="20:30", class_break=30, heavy_day=7),
}
# Projet statistique (attentes volontairement différentes -> « à discuter » dans la charte)
ANSWERS = {
    "alexis": dict(role="stats", wanted_skills=["stats"], avoid_skills=["biblio"], familiarity="aise", work_mode="binome",
                   max_hours_week=5, target="bien", buffer_days=2, note="Job le jeudi soir"),
    "remi": dict(role="code", wanted_skills=["code", "forme"], avoid_skills=["redaction"], familiarity="expert",
                 work_mode="seul", max_hours_week=6, target="max", buffer_days=3),
    "marius": dict(role="redaction", wanted_skills=["redaction", "oral"], avoid_skills=["code"], familiarity="decouverte",
                   work_mode="ensemble", max_hours_week=6, target="valider", buffer_days=2),
}
# Projet d'économie : il ne manque que la réponse d'Alexis
ANSWERS_ECO = {
    "remi": dict(role="biblio", wanted_skills=["biblio", "forme"], avoid_skills=["redaction"], familiarity="aise",
                 work_mode="seul", max_hours_week=4, target="bien", buffer_days=3),
    "marius": dict(role="redaction", wanted_skills=["redaction", "oral"], avoid_skills=["code"], familiarity="aise",
                   work_mode="ensemble", max_hours_week=5, target="max", buffer_days=2, note="Plutôt dispo le soir"),
}

# --- Travail personnel : (titre, matière, jours avant échéance, heure, minutes, priorité, état) ------------------------
# état : "todo" | "done" (terminée cette semaine) | "done_old"
PERSONAL = {
    "alexis": [
        ("Finir la feuille de TD 6", "Probabilités", 0, "18:00", 90, "high", "todo"),
        ("Relire le CM sur les lois continues", "Probabilités", 0, "22:00", 45, "medium", "todo"),
        ("Exercices de complexité (tri fusion)", "Algorithmique et complexité", 2, "23:59", 120, "high", "todo"),
        ("Compte rendu du TP de SQL (jointures)", "Bases de données relationnelles", 4, "23:59", 90, "medium", "todo"),
        ("Fiche de vocabulaire", "Anglais S1", 6, "23:59", 30, "low", "todo"),
        ("Dossier de demande APL (CAF)", "Administratif", -1, "23:59", 40, "high", "todo"),
        ("Lecture : inflation et politique monétaire", "Questions macroéconomiques contemporaines", -2, "20:00", 60, "medium", "done"),
        ("Quiz Moodle sur l'ACP", "Méthodes d'analyse factorielle", -3, "23:59", 30, "medium", "done"),
    ],
    "remi": [
        ("Requêtes SQL du TP 3 (jointures)", "Bases de données relationnelles", 0, "20:00", 75, "high", "todo"),
        ("Implémenter le tri rapide", "Algorithmique et complexité", 0, "23:00", 45, "medium", "todo"),
        ("Fiche de synthèse : ACP et AFC", "Méthodes d'analyse factorielle", 3, "23:59", 60, "medium", "todo"),
        ("Préparer l'oral (5 min)", "Anglais S1", 5, "14:00", 90, "high", "todo"),
        ("Exercices sur l'équilibre du consommateur", "Modélisation microéconomique", 8, "23:59", 60, "low", "todo"),
        ("Renouveler la carte Korrigo", "Administratif", 1, "18:00", 20, "low", "todo"),
        ("Exercices sur les lois discrètes", "Probabilités", -1, "23:59", 90, "medium", "done"),
        ("Corriger le TP 2", "Algorithmique et complexité", -2, "23:59", 60, "medium", "done"),
    ],
    "marius": [
        ("DM : vecteurs gaussiens", "Probabilités", 0, "23:59", 120, "high", "todo"),
        ("Revoir l'AFC du TD 4", "Méthodes d'analyse factorielle", 1, "23:59", 60, "medium", "todo"),
        ("TP : complexité des tris", "Algorithmique et complexité", 3, "23:59", 120, "high", "todo"),
        ("Résumé du chapitre 4", "Questions macroéconomiques contemporaines", 4, "23:59", 45, "low", "todo"),
        ("Candidature stage de 1A (lettre + CV)", "Administratif", 9, "23:59", 90, "medium", "todo"),
        ("Flashcards de probas", "Probabilités", -1, "23:59", 30, "low", "todo"),
        ("Modèle E/A du TP", "Bases de données relationnelles", -2, "23:59", 60, "high", "done"),
        ("Vocabulaire unit 5", "Anglais S1", -4, "23:59", 30, "low", "done_old"),
    ],
}
# Difficulté ressentie des 2 partiels (algorithmique, probabilités)
DIFFICULTY = {"alexis": (2, 2), "remi": (1, 3), "marius": (3, 3)}


def _hm(s: str) -> time:
    h, m = map(int, s.split(":"))
    return time(h, m)


def _holiday(d: date) -> bool:
    return (d.month == 12 and d.day >= 19) or (d.month == 1 and d.day <= 3)


def _weekday(d: datetime) -> datetime:
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d


def seed_timetable(s: Session, users: dict[str, User], now: datetime, exams) -> int:
    """Cours de 3 semaines avant à 8 semaines après (hors vacances de Noël) + activités perso + partiels."""
    monday = (now - timedelta(days=now.weekday())).date()
    n = 0
    for login, _, _, td in TEAM:
        u = users[login]
        for w in range(-3, 9):
            week = monday + timedelta(weeks=w)
            for i, (day, a, b, subject, slot, room, groups) in enumerate(WEEK):
                d = week + timedelta(days=day)
                st, en = datetime.combine(d, _hm(a)), datetime.combine(d, _hm(b))
                if td not in groups or _holiday(d) or any(st < xe and xs < en for _, xs, xe in exams):
                    continue
                s.add(Event(owner_id=u.id, title=subject, start=st, end=en, kind=SLOT_TO_KIND[slot], slot_type=slot,
                            subject=subject, location=room, uid=f"edt-{login}-{st:%Y%m%d%H%M}-{i}"))
                n += 1
        for subject, xs, xe in exams:
            s.add(Event(owner_id=u.id, title=f"Partiel — {subject}", start=xs, end=xe, kind=SLOT_TO_KIND["autre"],
                        slot_type="autre", subject=subject, location="Amphi"))
        s.flush()
        assign_colors(s, u.id)
    s.commit()
    return n


def _meeting(s: Session, g: Group, users: dict[str, User], title: str, st: datetime, minutes: int,
             location: str, pending: tuple[int, ...] = ()) -> None:
    for u in users.values():
        s.add(Event(owner_id=u.id, title=title, kind="reunion", slot_type="reunion", group_id=g.id, start=st,
                    end=st + timedelta(minutes=minutes), location=location, uid=f"seed-{title}",
                    rsvp="pending" if u.id in pending else "accepted"))


def seed_meetings(s: Session, g: Group, users: dict[str, User], now: datetime) -> None:
    """Lancement (passé), point d'avancement (mercredi, tout le monde a accepté), lancement du projet d'éco
    proposé par Rémi : Alexis n'a pas encore répondu (accepter / refuser depuis le tableau de bord)."""
    a, r = users["alexis"], users["remi"]
    monday = datetime.combine((now - timedelta(days=now.weekday())).date(), time(0))
    _meeting(s, g, users, "Réunion de lancement — Projet statistique", monday - timedelta(days=5, hours=-14), 60, "Salle 117")
    wed = monday + timedelta(days=2, hours=14)
    if wed <= now + timedelta(hours=2):
        wed += timedelta(days=7)
    _meeting(s, g, users, "Point d'avancement — Projet statistique", wed, 60, "Salle 117")
    eco = "Lancement — Projet d'économie"
    _meeting(s, g, users, eco, wed + timedelta(minutes=90), 60, "Visio (Discord)", pending=(a.id,))
    when = f"{wed + timedelta(minutes=90):%d/%m/%Y · %H:%M}–{wed + timedelta(minutes=150):%H:%M}"
    s.add(Notification(user_id=a.id, kind="meeting", actor_id=r.id, excerpt=f"{eco} — {when}", created_at=now - timedelta(hours=3)))
    s.add(Notification(user_id=users["marius"].id, kind="meeting", actor_id=r.id, excerpt=f"{eco} — {when}",
                       created_at=now - timedelta(hours=3), read=True))
    s.commit()


def seed_stat_project(s: Session, g: Group, users: dict[str, User], now: datetime) -> tuple[Project, list[Task]]:
    """Projet planifié il y a 5 jours, rendu dans 12 jours, responsables choisis d'après les questionnaires."""
    a, m = users["alexis"], users["marius"]
    ids = [u.id for u in users.values()]
    start = now - timedelta(days=5)
    deadline = datetime.combine((now + timedelta(days=12)).date(), time(23, 59))
    p = Project(group_id=g.id, title="Projet statistique : les loyers étudiants à Rennes", deadline=deadline,
                type="mixte", created_at=start, status="active", created_by=a.id)
    s.add(p)
    s.flush()
    for login, ans in ANSWERS.items():
        s.add(ProjectAnswer(project_id=p.id, user_id=users[login].id, **ans))
    s.flush()
    planned = [{"title": t.title, "phase": t.phase, "skill": SKILL_OF.get(t.title), "est_hours": t.est_hours,
                "start": t.start, "due": t.due} for t in plan_project(ids, start, deadline, "mixte", total_hours=36)]
    planned = assign_tasks(planned, member_contexts(s, p, list(users.values())), start, deadline)
    tasks = []
    for i, t in enumerate(planned):
        task = Task(project_id=p.id, title=t["title"], phase=t["phase"], skill=t["skill"], est_hours=t["est_hours"],
                    assignee_id=t["assignee_id"], start=t["start"], due=t["due"],
                    status="done" if t["due"] < now else "todo", order=i)
        s.add(task)
        tasks.append(task)
    s.flush()
    people = {(t.id, t.assignee_id) for t in tasks}

    def add_member(t: Task, u: User) -> None:
        if (t.id, u.id) not in people:
            s.add(TaskMember(task_id=t.id, user_id=u.id))
            people.add((t.id, u.id))

    # Tâche à deux : les slides de soutenance
    slides = next((t for t in tasks if "Slides" in t.title), tasks[-1])
    add_member(slides, a if slides.assignee_id != a.id else m)
    # Une tâche commencée, à rendre demain (léger retard ⛅ + rappel automatique), Alexis est dessus
    doing = next((t for t in tasks if t.status == "todo" and t.start <= now), None)
    if doing:
        doing.status = "doing"
        doing.due = max(doing.start + timedelta(hours=2), (now + timedelta(hours=22)).replace(minute=0))
        add_member(doing, a)
        doing.done_hours = round(doing.est_hours * 0.4 * 2) / 2  # avancement partiel déclaré
    s.flush()
    for t in tasks:
        schedule_task(s, t, p)
    s.commit()
    return p, tasks


def seed_eco_project(s: Session, g: Group, users: dict[str, User], now: datetime) -> Project:
    p = Project(group_id=g.id, title="Projet d'économie : inflation et pouvoir d'achat étudiant", type="rapport",
                deadline=datetime.combine((now + timedelta(days=26)).date(), time(23, 59)),
                created_at=now - timedelta(days=1), status="draft", created_by=users["remi"].id)
    s.add(p)
    s.flush()
    for login, ans in ANSWERS_ECO.items():
        s.add(ProjectAnswer(project_id=p.id, user_id=users[login].id, **ans))
    s.commit()
    return p


# Gros projet de janvier (informatique) : tout le monde a répondu, rétroplanning sur 8 semaines
ANSWERS_INFO = {
    "alexis": dict(role="stats", wanted_skills=["code", "stats"], avoid_skills=["oral"], familiarity="aise",
                   work_mode="binome", max_hours_week=5, target="max", buffer_days=4, note="Job le jeudi soir"),
    "remi": dict(role="code", wanted_skills=["code"], avoid_skills=["redaction"], familiarity="expert",
                 work_mode="seul", max_hours_week=7, target="max", buffer_days=5, note="Je peux avancer pendant les vacances"),
    "marius": dict(role="redaction", wanted_skills=["redaction", "oral"], avoid_skills=["code"], familiarity="decouverte",
                   work_mode="ensemble", max_hours_week=5, target="bien", buffer_days=3, note="Absent du 24 au 27 décembre"),
}


def seed_info_project(s: Session, g: Group, users: dict[str, User], now: datetime) -> tuple[Project, list[Task]]:
    """Projet informatique à rendre fin janvier : 72 h, 9 tâches réparties selon les profils, démarré il y a 4 jours."""
    r = users["remi"]
    ids = [u.id for u in users.values()]
    start = now - timedelta(days=4)
    deadline = datetime.combine((now + timedelta(weeks=7, days=4)).date(), time(23, 59))
    p = Project(group_id=g.id, title="Projet informatique : appli de covoiturage pour Ker Lann", deadline=deadline,
                type="code", created_at=start, status="active", created_by=r.id)
    s.add(p)
    s.flush()
    for login, ans in ANSWERS_INFO.items():
        a = dict(ans)
        if login == "marius":  # vacances : absent quelques jours
            a["unavailable"] = [d.isoformat() for d in (date(deadline.year if deadline.month == 12 else deadline.year - 1, 12, x)
                                                        for x in range(24, 28))]
        s.add(ProjectAnswer(project_id=p.id, user_id=users[login].id, **a))
    s.flush()
    planned = [{"title": t.title, "phase": t.phase, "skill": SKILL_OF.get(t.title), "est_hours": t.est_hours,
                "start": t.start, "due": t.due} for t in plan_project(ids, start, deadline, "code", total_hours=72)]
    planned = assign_tasks(planned, member_contexts(s, p, list(users.values())), start, deadline)
    tasks = []
    for i, t in enumerate(planned):
        task = Task(project_id=p.id, title=t["title"], phase=t["phase"], skill=t["skill"], est_hours=t["est_hours"],
                    assignee_id=t["assignee_id"], start=t["start"], due=t["due"],
                    status="done" if t["due"] < now else "todo", order=i)
        s.add(task)
        tasks.append(task)
    s.flush()
    first = next((t for t in tasks if t.status == "todo"), None)
    if first:
        first.status = "doing"
        first.done_hours = round(first.est_hours * 0.5 * 2) / 2
    for t in tasks:
        schedule_task(s, t, p)
    by_id = {u.id: u for u in users.values()}
    s.add(Activity(project_id=p.id, actor_id=r.id, kind="project_created", label=p.title, created_at=start))
    s.add(Activity(project_id=p.id, actor_id=r.id, kind="plan", label=str(len(tasks)), created_at=start + timedelta(hours=2)))
    if first:
        who = by_id.get(first.assignee_id, r)
        s.add(Activity(project_id=p.id, actor_id=who.id, kind="task_status", label=f"doing|{first.title}", task_id=first.id,
                       created_at=now - timedelta(days=2)))
        s.add(Activity(project_id=p.id, actor_id=who.id, kind="task_progress",
                       label=f"{first.done_hours:g}/{first.est_hours:g}|{first.title}", task_id=first.id,
                       created_at=now - timedelta(hours=5)))
    c = Channel(project_id=p.id, name="Général", is_default=True, created_by=r.id, created_at=start)
    s.add(c)
    s.flush()
    for who, hours, body in [
        (r, 90, "Projet de janvier lancé 🚗 : rétroplanning généré, chacun a ses sessions, même pendant les vacances."),
        (users["marius"], 70, "Merci ! J'ai noté mon absence du 24 au 27, l'appli en a tenu compte 👍"),
        (users["alexis"], 30, "Je prends les specs avec Rémi cette semaine."),
    ]:
        s.add(Message(channel_id=c.id, author_id=who.id, body=body, created_at=now - timedelta(hours=hours)))
    s.commit()
    return p, tasks


def seed_collab(s: Session, p: Project, eco: Project, tasks: list[Task], users: dict[str, User], now: datetime) -> None:
    """Commentaires @mentions, sondage ouvert (Alexis n'a pas voté) et clos, tchats, notifications, fil d'activité."""
    a, r, m = users["alexis"], users["remi"], users["marius"]
    ago = lambda **kw: now - timedelta(**kw)  # noqa: E731
    slides = next((t for t in tasks if "Slides" in t.title), tasks[-1])
    doing = next((t for t in tasks if t.status == "doing"), tasks[0])

    # Commentaires sur la tâche en cours
    s.add(TaskComment(task_id=doing.id, author_id=r.id, created_at=ago(hours=20),
                      body="J'ai nettoyé le jeu de données (16 logements, aucun manquant). @marius tu peux relire la problématique ?"))
    s.add(TaskComment(task_id=doing.id, author_id=m.id, created_at=ago(hours=18),
                      body="Relu ✅ juste une coquille page 2. @alexis tu me passes le graphique des loyers par quartier ?"))
    s.add(Notification(user_id=m.id, kind="task_mention", actor_id=r.id, project_id=p.id, task_id=doing.id, read=True,
                       excerpt=f"{doing.title} — J'ai nettoyé le jeu de données…", created_at=ago(hours=20)))
    s.add(Notification(user_id=a.id, kind="task_mention", actor_id=m.id, project_id=p.id, task_id=doing.id,
                       excerpt=f"{doing.title} — Relu ✅ juste une coquille page 2. @alexis tu me passes le graphique ?",
                       created_at=ago(hours=18)))
    # Tâche à deux : la personne ajoutée est prévenue
    added = next(tm.user_id for tm in s.exec(select(TaskMember).where(TaskMember.task_id == slides.id)))
    s.add(Notification(user_id=added, kind="task_added", actor_id=slides.assignee_id, project_id=p.id, task_id=slides.id,
                       excerpt=slides.title, created_at=ago(days=5)))

    # Sondage ouvert (Rémi + Marius ont voté, Alexis peut voter en démo)
    poll = Poll(project_id=p.id, author_id=r.id, question="On fait la répétition de la soutenance quand ?", created_at=ago(hours=6))
    s.add(poll)
    s.flush()
    opts = [PollOption(poll_id=poll.id, label=label, order=i)
            for i, label in enumerate(["Mardi 17 h 15", "Mercredi 14 h", "Vendredi 17 h 15"])]
    s.add_all(opts)
    s.flush()
    for who in (r, m):
        s.add(PollVote(option_id=opts[1].id, user_id=who.id, poll_id=poll.id))
    s.add(Notification(user_id=a.id, kind="poll", actor_id=r.id, project_id=p.id, poll_id=poll.id, excerpt=poll.question,
                       created_at=ago(hours=6)))
    s.add(Notification(user_id=m.id, kind="poll", actor_id=r.id, project_id=p.id, poll_id=poll.id, excerpt=poll.question,
                       created_at=ago(hours=6), read=True))
    # Sondage clos (décision visible dans le bilan)
    closed = Poll(project_id=p.id, author_id=m.id, question="Quel outil pour les graphiques ?", closed=True, created_at=ago(days=4))
    s.add(closed)
    s.flush()
    copts = [PollOption(poll_id=closed.id, label=label, order=i) for i, label in enumerate(["R (ggplot2)", "Excel", "Python"])]
    s.add_all(copts)
    s.flush()
    for who, k in ((a, 0), (r, 0), (m, 2)):
        s.add(PollVote(option_id=copts[k].id, user_id=who.id, poll_id=closed.id))

    # Tchats
    c = Channel(project_id=p.id, name="Général", is_default=True, created_by=a.id, created_at=ago(days=5))
    s.add(c)
    s.flush()
    for who, hours, body in [
        (a, 30, "Salut l'équipe ! Le rétroplanning est en ligne, chacun a ses sessions dans l'agenda 🙌"),
        (r, 29, "Top. Je m'occupe du script R ce week-end."),
        (m, 8, "J'ai mis le plan du rapport dans les fichiers. @tous dites-moi si ça vous va"),
        (r, 5, "Votez pour la date de la répétition 📊 (sondage sur la page du projet)"),
    ]:
        s.add(Message(channel_id=c.id, author_id=who.id, body=body, created_at=ago(hours=hours)))
    c2 = Channel(project_id=eco.id, name="Général", is_default=True, created_by=r.id, created_at=ago(days=1))
    s.add(c2)
    s.flush()
    s.add(Message(channel_id=c2.id, author_id=r.id, created_at=ago(hours=20),
                  body="J'ai créé le projet d'éco : répondez au questionnaire pour qu'on lance le rétroplanning 🙏"))
    ping = Message(channel_id=c2.id, author_id=m.id, created_at=ago(hours=2), body="Fait ✅ @alexis il ne manque plus que toi !")
    s.add(ping)
    s.flush()
    s.add(Notification(user_id=a.id, kind="mention", actor_id=m.id, project_id=eco.id, channel_id=c2.id, message_id=ping.id,
                       excerpt=ping.body, created_at=ping.created_at))

    # Fil d'activité (chronologique)
    by_id = {u.id: u for u in users.values()}
    acts = [(ago(days=7), a, p, "project_created", p.title, None),
            (ago(days=7) + timedelta(minutes=5), a, p, "plan", str(len(tasks)), None),
            (ago(days=5), by_id.get(slides.assignee_id, a), p, "task_people", f"set|{slides.title}", slides.id),
            (ago(days=4), m, p, "poll_created", closed.question, None),
            (ago(days=3), m, p, "poll_closed", closed.question, None),
            (ago(days=2), a, p, "task_people", f"join|{doing.title}", doing.id),
            (ago(hours=20), r, p, "comment", doing.title, doing.id),
            (ago(hours=18), m, p, "comment", doing.title, doing.id),
            (ago(hours=6), r, p, "poll_created", poll.question, None),
            (ago(days=1), r, eco, "project_created", eco.title, None)]
    for t in tasks:
        who = by_id.get(t.assignee_id, a)
        if t.status == "done":
            acts.append((min(t.due, ago(days=1)) - timedelta(hours=3), who, p, "task_status", f"done|{t.title}", t.id))
        elif t.status == "doing":
            acts.append((ago(hours=26), who, p, "task_status", f"doing|{t.title}", t.id))
            acts.append((ago(hours=4), who, p, "task_progress", f"{t.done_hours:g}/{t.est_hours:g}|{t.title}", t.id))
    for at, who, proj, kind, label, tid in sorted(acts, key=lambda x: x[0]):
        s.add(Activity(project_id=proj.id, actor_id=who.id, kind=kind, label=label[:200], task_id=tid, created_at=at))
    s.commit()


def seed_personal(s: Session, users: dict[str, User], now: datetime) -> int:
    monday = datetime.combine((now - timedelta(days=now.weekday())).date(), time(9))
    n = 0
    for login, tasks in PERSONAL.items():
        for title, subject, days, hhmm, minutes, prio, state in tasks:
            due = datetime.combine((now + timedelta(days=days)).date(), _hm(hhmm))
            done_at = None
            if state == "done":  # terminée cette semaine (au plus tôt lundi)
                done_at = max(monday, min(due, now) - timedelta(hours=3))
            elif state == "done_old":
                done_at = due - timedelta(hours=5)
            s.add(PersonalTask(owner_id=users[login].id, title=title, subject=subject, due=due, est_minutes=minutes,
                               priority=prio, done=done_at is not None, done_at=done_at, created_at=now - timedelta(days=7)))
            n += 1
    s.commit()
    return n


def seed_exams(s: Session, users: dict[str, User], now: datetime, exams) -> int:
    """Les 2 partiels pour chacun, difficulté ressentie différente ; le 1er déjà entamé (2 séances passées)."""
    n = 0
    for login, u in users.items():
        for k, ((subject, xs, _), diff) in enumerate(zip(exams, DIFFICULTY[login])):
            exam = Exam(owner_id=u.id, subject=subject, title="Partiel", date=xs, difficulty=diff,
                        prep_hours=DEFAULT_HOURS[diff], created_at=now - timedelta(days=4))
            s.add(exam)
            s.flush()
            if k == 0:
                busy = [(e.start, e.end) for e in s.exec(select(Event).where(Event.owner_id == u.id))]
                for back, mins in ((2, 90), (1, 60)):
                    day = datetime.combine((now - timedelta(days=back)).date(), time(17))
                    slot = next(iter(free_slots(busy, day, day.replace(hour=23), timedelta(minutes=mins), 17, 23)), None)
                    if slot and slot[0] + timedelta(minutes=mins) <= now:
                        st = slot[0]
                        busy.append((st, st + timedelta(minutes=mins)))
                        s.add(Event(owner_id=u.id, title=f"Révisions · {subject}", start=st, end=st + timedelta(minutes=mins),
                                    kind="perso", slot_type="revision", subject=subject, uid=f"exam-{exam.id}"))
                s.flush()
            schedule_exam(s, exam)
            n += 1
    s.commit()
    return n


def main() -> None:
    SQLModel.metadata.drop_all(engine)
    shutil.rmtree(UPLOAD_DIR, ignore_errors=True)
    init_db()
    now = _clock.now().replace(second=0, microsecond=0)
    algo = datetime.combine(_weekday(now + timedelta(days=6)).date(), time(9))
    proba = datetime.combine(_weekday(now + timedelta(days=13)).date(), time(9))
    exams = [("Algorithmique et complexité", algo, algo + timedelta(hours=2)),
             ("Probabilités", proba, proba + timedelta(hours=3))]
    ANSWERS["marius"]["note"] = f"Partiel de probas le {proba:%d/%m} : je bosserai moins cette semaine-là"

    with Session(engine) as s:
        users: dict[str, User] = {}
        for login, name, color, _ in TEAM:
            u = User(username=login, password_hash=hash_password(PASSWORD), display_name=name, color=color)
            s.add(u)
            s.flush()
            users[login] = u
            s.add(UserProfile(user_id=u.id, **PROFILES[login]))
        s.commit()
        courses = seed_timetable(s, users, now, exams)
        # activités récurrentes : posées depuis 3 semaines (historique de l'agenda) jusqu'à +16 semaines
        from app.models import Routine
        from app.routers.life import materialize
        since = (now - timedelta(days=now.weekday() + 21)).date()
        for login, title, kind, days, a, b in ROUTINES:
            r = Routine(owner_id=users[login].id, title=title, kind=kind, days=days, start=a, end=b)
            s.add(r)
            s.flush()
            materialize(s, r, since)
        s.commit()

        g = Group(name="Équipe projets 1A", invite_code="STAT1A", created_by=users["alexis"].id, created_at=now - timedelta(days=7))
        s.add(g)
        s.flush()
        for login, u in users.items():
            s.add(Membership(user_id=u.id, group_id=g.id, role="owner" if login == "alexis" else "member"))
        s.commit()

        seed_meetings(s, g, users, now)  # avant le rétroplanning : les sessions évitent les réunions
        p, tasks = seed_stat_project(s, g, users, now)
        eco = seed_eco_project(s, g, users, now)
        info, info_tasks = seed_info_project(s, g, users, now)
        for who, subject, name, content in FILES:
            ctype = "text/csv" if name.endswith(".csv") else "text/markdown" if name.endswith(".md") else "text/plain"
            save_group_file(s, g.id, users[who].id, name, content.encode(), subject, ctype)
        seed_collab(s, p, eco, tasks, users, now)
        perso = seed_personal(s, users, now)
        n_exams = seed_exams(s, users, now, exams)
        group_name = g.name
        info_deadline = info.deadline

    print(f"  {courses} cours (S1 de 1A, vraies matières), activités perso, partiels le {algo:%d/%m} et le {proba:%d/%m}")
    print(f"  Projet de janvier : {len(info_tasks)} tâches jusqu'au {info_deadline:%d/%m/%Y}")
    print(f"  Groupe « {group_name} » (code STAT1A) : projet statistique ({len(tasks)} tâches) + projet d'économie"
          " en attente du questionnaire d'Alexis")
    print(f"  3 réunions, {len(FILES)} fichiers, 2 sondages, commentaires, tchats, notifications, {perso} tâches perso,"
          f" {n_exams} examens avec révisions")
    print(f"Base prête. Comptes : {', '.join(t[0] for t in TEAM)} — mot de passe : {PASSWORD}")


if __name__ == "__main__":
    main()
