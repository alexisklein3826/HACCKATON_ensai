"""Réinitialise la base avec des données de démo réalistes.

Usage : python seed.py   (depuis backend/)
Comptes : lea / hugo / ines — mot de passe : demo1234
"""
import shutil
from datetime import datetime, time, timedelta
from pathlib import Path

from sqlmodel import Session, SQLModel

from app.auth import hash_password
from app.db import BASE_DIR, UPLOAD_DIR, engine, init_db
from app.models import Event, Group, Membership, Project, Task, User
from app.routers.events import import_ics_for_user
from app.routers.files import save_group_file
from app.routers.projects import schedule_task
from app.services.ics import build_ics
from app.services.planner import plan_project

SEED_DIR = BASE_DIR / "seed_data"
PASSWORD = "demo1234"

SLOTS = [(time(8, 30), time(10, 0)), (time(10, 15), time(11, 45)),
         (time(13, 45), time(15, 15)), (time(15, 30), time(17, 0))]
# Emploi du temps type 2A ENSAI : jour -> [(créneau, matière, salle)]
WEEK = {
    0: [(0, "Économétrie (CM)", "Amphi 1"), (1, "Économétrie (TD)", "Salle 120"), (2, "Machine Learning (CM)", "Amphi 2")],
    1: [(0, "Statistique bayésienne (CM)", "Amphi 1"), (2, "Base de données (TP)", "Salle info 3"), (3, "Anglais", "Salle 204")],
    2: [(0, "Séries temporelles (CM)", "Amphi 2"), (1, "Séries temporelles (TD)", "Salle 118")],
    3: [(1, "Machine Learning (TP)", "Salle info 1"), (2, "Statistique bayésienne (TD)", "Salle 120"), (3, "Sport", "Gymnase")],
    4: [(0, "Économétrie (CM)", "Amphi 1"), (1, "LV2 Espagnol", "Salle 210")],
}


def generate_edt(monday: datetime, weeks: int = 4) -> bytes:
    events = []
    for w in range(weeks):
        for wd, courses in WEEK.items():
            day = (monday + timedelta(weeks=w, days=wd)).date()
            for slot, title, room in courses:
                s, e = SLOTS[slot]
                events.append({"uid": f"edt-2a-{day.isoformat()}-{slot}@ensai-demo", "title": title,
                               "start": datetime.combine(day, s), "end": datetime.combine(day, e),
                               "location": room})
    return build_ics(events, "EDT 2A ENSAI (démo)")


def main() -> None:
    # Remise à zéro
    SQLModel.metadata.drop_all(engine)
    shutil.rmtree(UPLOAD_DIR, ignore_errors=True)
    init_db()

    now = datetime.now().replace(second=0, microsecond=0)
    monday = datetime.combine((now - timedelta(days=now.weekday())).date(), time(0))
    SEED_DIR.mkdir(exist_ok=True)
    ics_path: Path = SEED_DIR / "edt_demo.ics"
    ics_path.write_bytes(generate_edt(monday))

    with Session(engine) as s:
        people = [("lea", "Léa Martin", "#6366f1"), ("hugo", "Hugo Bernard", "#f59e0b"), ("ines", "Inès Dubois", "#10b981")]
        users = []
        for username, name, color in people:
            u = User(username=username, password_hash=hash_password(PASSWORD), display_name=name, color=color)
            s.add(u)
            users.append(u)
        s.commit()
        for u in users:
            s.refresh(u)
        lea, hugo, ines = users

        # Emploi du temps importé depuis le .ics (même promo)
        for u in users:
            import_ics_for_user(s, u.id, ics_path.read_bytes())

        # Contraintes perso (rendent la recherche de créneaux intéressante)
        perso = [
            (hugo, "Job étudiant (Carrefour)", [1, 3], time(17, 30), time(21, 0)),
            (ines, "Entraînement handball", [0, 2], time(18, 0), time(20, 0)),
            (lea, "BDE : réunion", [2], time(13, 30), time(15, 0)),
            (lea, "Cours particulier (maths)", [4], time(16, 0), time(18, 0)),
        ]
        for w in range(4):
            for u, title, days, st, et in perso:
                for d in days:
                    day = (monday + timedelta(weeks=w, days=d)).date()
                    s.add(Event(owner_id=u.id, title=title, kind="perso",
                                start=datetime.combine(day, st), end=datetime.combine(day, et)))
        s.commit()

        # Groupe de projet
        g = Group(name="Projet Économétrie — Groupe 7", invite_code="ENSAI7", created_by=lea.id,
                  created_at=now - timedelta(days=5))
        s.add(g)
        s.commit()
        s.refresh(g)
        for u in users:
            s.add(Membership(user_id=u.id, group_id=g.id, role="owner" if u is lea else "member"))
        s.commit()

        # Projet planifié il y a 4 jours, rendu dans 10 jours
        start, deadline = now - timedelta(days=4), datetime.combine((now + timedelta(days=10)).date(), time(23, 59))
        p = Project(group_id=g.id, title="Rapport : déterminants du loyer étudiant", deadline=deadline,
                    type="rapport", created_at=start)
        s.add(p)
        s.flush()
        planned = plan_project([u.id for u in users], start, deadline, "rapport")
        tasks = []
        for i, t in enumerate(planned):
            status = "done" if t.due < now else "todo"
            task = Task(project_id=p.id, title=t.title, phase=t.phase, est_hours=t.est_hours,
                        assignee_id=t.assignee_id, start=t.start, due=t.due, status=status, order=i)
            s.add(task)
            tasks.append(task)
        s.flush()
        # Un peu de réalisme : une tâche en cours, une en retard
        current = [t for t in tasks if t.status == "todo" and t.start <= now]
        if current:
            current[0].status = "doing"
        done = [t for t in tasks if t.status == "done"]
        if done:
            done[-1].status = "todo"  # en retard -> alerte dans la météo
        for task in tasks:
            schedule_task(s, task, p)
        s.commit()

        # Réunion de lancement déjà passée + prochaine réunion
        for title, dt in [("Réunion de lancement", now - timedelta(days=4)), ("Point d'avancement", now + timedelta(days=2))]:
            st = datetime.combine(dt.date(), time(12, 0))
            for u in users:
                s.add(Event(owner_id=u.id, title=title, kind="reunion", group_id=g.id, start=st,
                            end=st + timedelta(hours=1), uid=f"seed-{title}"))
        s.commit()

        # Fichiers partagés
        files = [
            (lea, "Économétrie", "Consignes_projet.md",
             "# Projet d'économétrie\n\nSujet : déterminants du loyer étudiant.\nRendu : rapport PDF de 15 pages max.\n"),
            (hugo, "Économétrie", "loyers_rennes.csv",
             "ville,quartier,surface,loyer\nRennes,Centre,18,520\nRennes,Villejean,22,480\nBruz,Centre,25,450\n"),
            (ines, "Économétrie", "Plan_du_rapport.md",
             "1. Introduction\n2. Données\n3. Modèle (MCO, effets fixes)\n4. Résultats\n5. Conclusion\n"),
            (lea, "Machine Learning", "Fiche_revision_ML.md",
             "# Fiche ML\n- Biais / variance\n- Validation croisée\n- Random forest vs boosting\n"),
            (hugo, "Séries temporelles", "TD3_corrige.txt", "ARIMA(1,1,1) : ...\n"),
        ]
        for u, subject, name, content in files:
            ctype = "text/csv" if name.endswith(".csv") else "text/markdown" if name.endswith(".md") else "text/plain"
            save_group_file(s, g.id, u.id, name, content.encode(), subject, ctype)

    print("Base de démo prête. Comptes : lea / hugo / ines — mot de passe :", PASSWORD, "— code groupe : ENSAI7")


if __name__ == "__main__":
    main()
