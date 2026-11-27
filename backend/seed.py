"""Réinitialise la base avec les comptes de l'équipe, leurs vrais emplois du temps (.ics Pamplemousse)
et un faux projet de statistique pour montrer toutes les fonctionnalités.

Usage : python seed.py   (depuis backend/)
Comptes : alexis / remi / marius — mot de passe : demo1234 — code du groupe : STAT1A
"""
import random
import shutil
from datetime import datetime, time, timedelta

from sqlmodel import Session, SQLModel, select

from app.auth import hash_password
from app.db import BASE_DIR, UPLOAD_DIR, engine, init_db
from app.models import Event, Group, Membership, PersonalTask, Project, ProjectAnswer, Task, User, UserProfile
from app.routers.events import import_ics_for_user
from app.routers.files import save_group_file
from app.routers.projects import schedule_task
from app.routers.profiles import member_contexts
from app.services.planner import SKILL_OF, assign_tasks, plan_project
from app.services.slots import free_slots

SEED_DIR = BASE_DIR / "seed_data"
PASSWORD = "demo1234"

# (identifiant, nom affiché, couleur, fichier .ics dans seed_data/)
TEAM = [
    ("alexis", "Alexis", "#22d3ee", "alexis.ics"),
    ("remi", "Rémi", "#f59e0b", "remi.ics"),
    ("marius", "Marius", "#a78bfa", "marius.ics"),
]

CSV = "quartier,surface_m2,loyer_eur,meuble,distance_ensai_km\n" + "\n".join(
    f"{q},{s},{round(180 + s * 17.5 + (60 if m else 0) - d * 12 + random.Random(i).randint(-40, 40))},{m},{d}"
    for i, (q, s, m, d) in enumerate([
        ("Centre", 18, 1, 6.5), ("Centre", 22, 1, 6.5), ("Villejean", 20, 1, 4.0), ("Villejean", 25, 0, 4.0),
        ("Beaulieu", 19, 1, 5.5), ("Beaulieu", 30, 0, 5.5), ("Bruz", 24, 1, 0.8), ("Bruz", 35, 0, 0.8),
        ("Bruz", 18, 1, 1.2), ("Cleunay", 21, 1, 3.5), ("Cleunay", 28, 0, 3.5), ("Sainte-Anne", 17, 1, 6.8),
        ("Thabor", 26, 1, 7.2), ("Saint-Jacques", 23, 0, 2.5), ("Saint-Jacques", 31, 1, 2.5), ("Ker Lann", 20, 1, 0.3),
    ])
)

FILES = [
    ("alexis", "Statistique avec R", "Consignes_projet.md",
     "# Projet Statistique avec R — 1A\n\n**Sujet** : quels facteurs expliquent le loyer des logements étudiants à Rennes ?\n\n"
     "## Livrables\n- Rapport PDF (12 pages max) : données, méthodologie, résultats, limites\n- Script R commenté et reproductible\n"
     "- Soutenance de 10 min + 5 min de questions\n\n## Attendus\n- Statistiques descriptives et graphiques (ggplot2)\n"
     "- Tests (Student, Wilcoxon, chi²) et intervalles de confiance\n- Régression linéaire multiple, diagnostic des résidus\n"),
    ("remi", "Statistique avec R", "loyers_rennes.csv", CSV),
    ("marius", "Statistique avec R", "analyse_loyers.R",
     "library(tidyverse)\n\nloyers <- read_csv(\"loyers_rennes.csv\")\n\n# Descriptif\nsummary(loyers)\n"
     "ggplot(loyers, aes(surface_m2, loyer_eur, colour = factor(meuble))) + geom_point() + geom_smooth(method = \"lm\")\n\n"
     "# Test : les meublés sont-ils plus chers ?\nt.test(loyer_eur ~ meuble, data = loyers)\n\n"
     "# Modèle\nmod <- lm(loyer_eur ~ surface_m2 + meuble + distance_ensai_km, data = loyers)\nsummary(mod)\npar(mfrow = c(2, 2)); plot(mod)\n"),
    ("remi", "Statistique avec R", "Plan_du_rapport.md",
     "1. Introduction et problématique\n2. Données : source, nettoyage, variables\n3. Analyse descriptive\n"
     "4. Tests d'hypothèses\n5. Régression linéaire multiple\n6. Limites et conclusion\n"),
    ("alexis", "Statistique inférentielle", "Fiche_tests_hypotheses.md",
     "# Fiche — Tests d'hypothèses\n- H0 / H1, risque α, p-valeur\n- Student (moyennes, normalité) vs Wilcoxon (non paramétrique)\n"
     "- Chi² d'indépendance\n- IC à 95 % : x̄ ± t(n-1) · s/√n\n"),
]


# Questionnaire de compte (profils contrastés pour la démo)
WEEKDAYS = lambda periods, weekend: [periods] * 5 + [weekend] * 2  # noqa: E731
PROFILES = {
    "alexis": dict(skills={"code": 4, "stats": 4, "redaction": 3, "oral": 3, "biblio": 2, "forme": 3, "orga": 3},
                   likes=["stats", "code"], avoids=["biblio"], availability=WEEKDAYS(["aprem", "soir"], ["aprem"]),
                   wake_week="07:30", sleep_week="00:00", wake_weekend="10:00", sleep_weekend="01:00",
                   chronotype="soir", meeting_mode="presentiel", meeting_freq="1/sem", contact="Messenger"),
    "remi": dict(skills={"code": 5, "stats": 3, "redaction": 2, "oral": 3, "biblio": 3, "forme": 4, "orga": 2},
                 likes=["code", "forme"], avoids=["redaction"], availability=WEEKDAYS(["matin", "aprem"], []),
                 wake_week="07:00", sleep_week="23:00", wake_weekend="09:00", sleep_weekend="00:00",
                 chronotype="matin", meeting_mode="visio", meeting_freq="2/sem", contact="Discord"),
    "marius": dict(skills={"code": 2, "stats": 4, "redaction": 5, "oral": 4, "biblio": 4, "forme": 3, "orga": 4},
                   likes=["redaction", "oral"], avoids=["code"], availability=WEEKDAYS(["aprem", "soir"], ["soir"]),
                   wake_week="08:30", sleep_week="01:00", wake_weekend="10:30", sleep_weekend="02:00",
                   chronotype="soir", meeting_mode="presentiel", meeting_freq="1/sem", contact="WhatsApp"),
}
# Questionnaire du projet Stat (attentes volontairement différentes -> alerte « à discuter » dans la charte)
ANSWERS = {
    "alexis": dict(role="stats", wanted_skills=["stats"], avoid_skills=["biblio"], familiarity="aise", work_mode="binome",
                   max_hours_week=5, target="bien", buffer_days=2, note="Job le jeudi soir"),
    "remi": dict(role="code", wanted_skills=["code", "forme"], avoid_skills=["redaction"], familiarity="expert",
                 work_mode="seul", max_hours_week=6, target="max", buffer_days=3),
    "marius": dict(role="redaction", wanted_skills=["redaction", "oral"], avoid_skills=["code"], familiarity="decouverte",
                   work_mode="ensemble", max_hours_week=6, target="valider", buffer_days=2, note="Partiel de probas le 10/12"),
}

# Travail personnel : (titre, matière, jours avant échéance, heure, minutes estimées, priorité, état)
# état : "todo" | "done" (terminée cette semaine) | "done_old"
PERSONAL = {
    "alexis": [
        ("Finir la feuille de TD 6 de probas", "Probabilités", 0, "18:00", 90, "high", "todo"),
        ("Relire le cours sur les lois continues", "Probabilités", 0, "22:00", 45, "medium", "todo"),
        ("Exercices sur les intervalles de confiance", "Statistique", 2, "23:59", 120, "high", "todo"),
        ("TP Python : classes et héritage", "Python", 4, "23:59", 150, "medium", "todo"),
        ("Fiche de vocabulaire Anglais S1", "Anglais", 6, "23:59", 30, "low", "todo"),
        ("Dossier de demande APL (CAF)", "Administratif", -1, "23:59", 40, "high", "todo"),
        ("Réviser le partiel d'optimisation", "Révisions", -2, "20:00", 120, "high", "done"),
        ("Rendre le quiz Moodle de BDD", "Bases de données", -3, "23:59", 30, "medium", "done"),
    ],
    "remi": [
        ("Requêtes SQL du TP 3 (jointures)", "Bases de données", 0, "20:00", 75, "high", "todo"),
        ("Revoir la méthode de Newton", "Optimisation", 0, "23:00", 45, "medium", "todo"),
        ("Fiche de synthèse : tests du chi²", "Statistique", 3, "23:59", 60, "medium", "todo"),
        ("Préparer l'oral d'anglais (5 min)", "Anglais", 5, "14:00", 90, "high", "todo"),
        ("Lecture : croissance et développement durable", "Économie", 8, "23:59", 60, "low", "todo"),
        ("Renouveler la carte Korrigo", "Administratif", 1, "18:00", 20, "low", "todo"),
        ("Exercices de probas (lois discrètes)", "Probabilités", -1, "23:59", 90, "medium", "done"),
        ("Corriger le TP Python 2", "Python", -2, "23:59", 60, "medium", "done"),
    ],
    "marius": [
        ("DM de statistique inférentielle", "Statistique", 0, "23:59", 120, "high", "todo"),
        ("Réviser les matrices pour l'optimisation", "Maths", 1, "23:59", 60, "medium", "todo"),
        ("Projet Python : tests unitaires", "Python", 3, "23:59", 120, "high", "todo"),
        ("Résumé du chapitre 4 d'économie", "Économie", 4, "23:59", 45, "low", "todo"),
        ("Candidature stage de 1A (lettre + CV)", "Administratif", 9, "23:59", 90, "medium", "todo"),
        ("Flashcards probabilités", "Révisions", -1, "23:59", 30, "low", "todo"),
        ("Rendre l'exercice de BDD (modèle E/A)", "Bases de données", -2, "23:59", 60, "high", "done"),
        ("Vocabulaire anglais unit 5", "Anglais", -4, "23:59", 30, "low", "done_old"),
    ],
}


def seed_personal(s: Session, users: dict[str, User], now: datetime) -> int:
    monday = datetime.combine((now - timedelta(days=now.weekday())).date(), time(9))
    n = 0
    for username, tasks in PERSONAL.items():
        for i, (title, subject, days, hhmm, minutes, prio, state) in enumerate(tasks):
            h, m = map(int, hhmm.split(":"))
            due = datetime.combine((now + timedelta(days=days)).date(), time(h, m))
            done_at = None
            if state == "done":  # terminée cette semaine (au plus tôt lundi)
                done_at = max(monday, min(due, now) - timedelta(hours=3))
            elif state == "done_old":
                done_at = due - timedelta(hours=5)
            s.add(PersonalTask(owner_id=users[username].id, title=title, subject=subject, due=due,
                               est_minutes=minutes, priority=prio, done=done_at is not None, done_at=done_at,
                               focus_minutes=25 * (i % 3) if done_at or i % 2 else 0,
                               created_at=now - timedelta(days=7)))
            n += 1
    s.commit()
    return n


def seed_collab(s: Session, p, tasks, users: dict, now: datetime) -> None:
    """Collaboration de démo : une tâche à deux, des commentaires avec mention, un sondage en cours, le tchat."""
    from app.models import Activity, Channel, Message, Poll, PollOption, PollVote, TaskComment, TaskMember
    from app.routers.projects import schedule_task

    a, r, m = users["alexis"], users["remi"], users["marius"]
    # Tâche à deux : les slides de soutenance (Marius + Alexis), heures partagées
    slides = next((t for t in tasks if "Slides" in t.title), tasks[-1])
    other = a if slides.assignee_id != a.id else m
    s.add(TaskMember(task_id=slides.id, user_id=other.id))
    s.flush()
    schedule_task(s, slides, p)
    # Commentaires (avec @mention) sur la tâche en cours
    doing = next((t for t in tasks if t.status == "doing"), tasks[0])
    s.add(TaskComment(task_id=doing.id, author_id=r.id, created_at=now - timedelta(hours=20),
                      body="J'ai commencé l'intro et la partie données. @marius tu peux relire la problématique ?"))
    s.add(TaskComment(task_id=doing.id, author_id=m.id, created_at=now - timedelta(hours=18),
                      body="Relu ✅ juste une coquille page 2. @alexis tu me passes le graphique des loyers ?"))
    # Sondage en cours
    poll = Poll(project_id=p.id, author_id=a.id, question="On fait la répétition de la soutenance quand ?",
                created_at=now - timedelta(hours=6))
    s.add(poll)
    s.flush()
    opts = [PollOption(poll_id=poll.id, label=label, order=i)
            for i, label in enumerate(["Mardi midi", "Jeudi 18 h", "Vendredi après-midi"])]
    s.add_all(opts)
    s.flush()
    s.add(PollVote(option_id=opts[1].id, user_id=a.id, poll_id=poll.id))
    s.add(PollVote(option_id=opts[1].id, user_id=r.id, poll_id=poll.id))
    # Tchat du projet
    c = Channel(project_id=p.id, name="Général", is_default=True, created_by=a.id, created_at=now - timedelta(days=5))
    s.add(c)
    s.flush()
    for who, hours, body in [
        (a, 30, "Salut l'équipe ! Le planning est en ligne, chacun a ses sessions dans l'agenda 🙌"),
        (r, 29, "Top. Je m'occupe du script R ce week-end."),
        (m, 8, "J'ai mis le plan du rapport dans les fichiers. @tous dites-moi si ça vous va"),
        (a, 2, "Nickel ! Pensez à voter pour la répétition 📊"),
    ]:
        s.add(Message(channel_id=c.id, author_id=who.id, body=body, created_at=now - timedelta(hours=hours)))
    # Sondage clos (décision visible dans le bilan)
    closed = Poll(project_id=p.id, author_id=m.id, question="Quel outil pour les graphiques ?", closed=True,
                  created_at=now - timedelta(days=4))
    s.add(closed)
    s.flush()
    copts = [PollOption(poll_id=closed.id, label=label, order=i) for i, label in enumerate(["R (ggplot2)", "Excel", "Python"])]
    s.add_all(copts)
    s.flush()
    for who, k in ((a, 0), (r, 0), (m, 2)):
        s.add(PollVote(option_id=copts[k].id, user_id=who.id, poll_id=closed.id))
    # Fil d'activité (chronologique)
    acts = [(now - timedelta(days=7), a, "project_created", p.title, None),
            (now - timedelta(days=7) + timedelta(minutes=5), a, "plan", str(len(tasks)), None),
            (now - timedelta(days=5), a, "task_people", f"set|{slides.title}", slides.id),
            (now - timedelta(days=4), m, "poll_created", closed.question, None),
            (now - timedelta(days=3), m, "poll_closed", closed.question, None),
            (now - timedelta(hours=20), r, "comment", doing.title, doing.id),
            (now - timedelta(hours=18), m, "comment", doing.title, doing.id),
            (now - timedelta(hours=6), a, "poll_created", poll.question, None)]
    by_id = {u.id: u for u in users.values()}
    for t in tasks:
        who = by_id.get(t.assignee_id, a)
        if t.status == "done":
            acts.append((min(t.due, now - timedelta(days=1)) - timedelta(hours=3), who, "task_status", f"done|{t.title}", t.id))
        elif t.status == "doing":
            acts.append((now - timedelta(hours=26), who, "task_status", f"doing|{t.title}", t.id))
    for at, who, kind, label, tid in sorted(acts, key=lambda x: x[0]):
        s.add(Activity(project_id=p.id, actor_id=who.id, kind=kind, label=label[:200], task_id=tid, created_at=at))
    s.commit()


EXAM_SUBJECTS = [("Optimisation et méthodes numériques", "Régression linéaire"),
                 ("Compléments de probabilité", "Statistique avec R"),
                 ("Introduction aux tests statistiques", "Optimisation et méthodes numériques")]


def seed_exams(s: Session, users: dict[str, User], now: datetime) -> int:
    """2 examens par compte (matières les plus présentes dans son emploi du temps) + révisions espacées."""
    from app.models import Exam
    from app.routers.exams import schedule_exam

    n = 0
    for i, u in enumerate(users.values()):
        mine = {e.subject for e in s.exec(select(Event).where(Event.owner_id == u.id, Event.kind == "cours")) if e.subject}
        picks = [x for x in EXAM_SUBJECTS[i % len(EXAM_SUBJECTS)] if x in mine] or ["Probabilités", "Statistique"]
        if len(picks) == 1:
            picks.append("Statistique")
        for (days, hour, diff, past), subject in zip([(6, 9, 2, True), (13, 14, 3, False)], picks):
            d = (now + timedelta(days=days)).date()
            while d.weekday() >= 5:
                d += timedelta(days=1)
            exam = Exam(owner_id=u.id, subject=subject, title="Partiel", date=datetime.combine(d, time(hour)),
                        difficulty=diff, prep_hours={2: 8.0, 3: 12.0}[diff])
            s.add(exam)
            s.flush()
            if past:  # déjà 2 h 30 de révisées : la jauge démarre
                for back, h0, mins in ((2, 20, 90), (1, 19, 60)):
                    st = datetime.combine((now - timedelta(days=back)).date(), time(h0))
                    s.add(Event(owner_id=u.id, title=f"Révisions · {subject}", start=st, end=st + timedelta(minutes=mins),
                                kind="perso", slot_type="revision", subject=subject, uid=f"exam-{exam.id}"))
                s.flush()
            schedule_exam(s, exam)
            n += 1
    s.commit()
    return n


def common_slot(s: Session, user_ids: list[int], start: datetime, end: datetime, minutes: int = 60):
    busy = [(e.start, e.end) for e in s.exec(select(Event).where(Event.owner_id.in_(user_ids), Event.end > start, Event.start < end))]
    for ws, we in free_slots(busy, start, end, timedelta(minutes=minutes), 12, 19):
        if ws.weekday() >= 5:
            continue  # pas de réunion le week-end
        q = ws.replace(minute=(ws.minute + 14) // 15 * 15 % 60, second=0) + timedelta(hours=1 if ws.minute > 45 else 0)
        if q + timedelta(minutes=minutes) <= we:
            return q
    return datetime.combine(start.date(), time(12, 30))


def main() -> None:
    SQLModel.metadata.drop_all(engine)
    shutil.rmtree(UPLOAD_DIR, ignore_errors=True)
    init_db()
    now = datetime.now().replace(second=0, microsecond=0)

    with Session(engine) as s:
        users: dict[str, User] = {}
        for username, name, color, ics in TEAM:
            u = User(username=username, password_hash=hash_password(PASSWORD), display_name=name, color=color)
            s.add(u)
            s.commit()
            s.refresh(u)
            users[username] = u
            r = import_ics_for_user(s, u.id, (SEED_DIR / ics).read_bytes())
            print(f"  {name:<7} {r.imported} cours importés depuis {ics}")
            s.add(UserProfile(user_id=u.id, **PROFILES[username]))
        s.commit()
        ids = [u.id for u in users.values()]

        # Groupe
        g = Group(name="Projet Stat — 1A", invite_code="STAT1A", created_by=users["alexis"].id, created_at=now - timedelta(days=6))
        s.add(g)
        s.commit()
        s.refresh(g)
        for name, u in users.items():
            s.add(Membership(user_id=u.id, group_id=g.id, role="owner" if name == "alexis" else "member"))
        s.commit()

        # Projet planifié il y a 5 jours, rendu dans 12 jours
        start = now - timedelta(days=5)
        deadline = datetime.combine((now + timedelta(days=12)).date(), time(23, 59))
        p = Project(group_id=g.id, title="Statistique avec R : les loyers étudiants à Rennes", deadline=deadline,
                    type="mixte", created_at=start, status="active", created_by=users["alexis"].id)
        s.add(p)
        s.flush()
        for username, ans in ANSWERS.items():
            s.add(ProjectAnswer(project_id=p.id, user_id=users[username].id, **ans))
        s.flush()
        # Dates du gabarit, responsables choisis selon les questionnaires (compétences, goûts, rôle, capacité)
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
        # Réalisme : le cadrage est fait, une tâche de la phase en cours est commencée ->
        # léger retard (météo ⛅) ; terminer des tâches pendant la démo fait revenir le soleil.
        for task in tasks:
            if task.status == "todo" and task.start <= now:
                task.status = "doing"
                break
        for task in tasks:
            schedule_task(s, task, p)
        s.commit()

        # Réunions : lancement (passée) + point d'avancement (à venir), sur un vrai créneau commun
        k0 = now - timedelta(days=6)
        kickoff = common_slot(s, ids, datetime.combine(k0.date(), time(0)), now - timedelta(days=2))
        nxt = common_slot(s, ids, now + timedelta(days=1), now + timedelta(days=5))
        for title, st in [("Réunion de lancement — Projet Stat", kickoff), ("Point d'avancement — Projet Stat", nxt)]:
            for u in users.values():
                s.add(Event(owner_id=u.id, title=title, kind="reunion", slot_type="reunion", group_id=g.id, start=st,
                            end=st + timedelta(hours=1), uid=f"seed-{title}"))
        s.commit()

        # Fichiers partagés
        for who, subject, name, content in FILES:
            ctype = "text/csv" if name.endswith(".csv") else "text/markdown" if name.endswith(".md") else "text/plain"
            save_group_file(s, g.id, users[who].id, name, content.encode(), subject, ctype)

        seed_collab(s, p, tasks, users, now)
        print(f"  Groupe « {g.name} » (code {g.invite_code}) : {len(tasks)} tâches, 2 réunions, {len(FILES)} fichiers,"
              " 1 sondage, commentaires et messages")
        print(f"  {seed_personal(s, users, now)} tâches de travail personnel")
        print(f"  {seed_exams(s, users, now)} examens avec sessions de révision")

    print(f"Base prête. Comptes : {', '.join(t[0] for t in TEAM)} — mot de passe : {PASSWORD}")


if __name__ == "__main__":
    main()
