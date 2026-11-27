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
from app.models import Event, Group, Membership, Project, Task, User
from app.routers.events import import_ics_for_user
from app.routers.files import save_group_file
from app.routers.projects import schedule_task
from app.services.planner import plan_project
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
                    type="mixte", created_at=start)
        s.add(p)
        s.flush()
        tasks = []
        for i, t in enumerate(plan_project(ids, start, deadline, "mixte", total_hours=36)):
            task = Task(project_id=p.id, title=t.title, phase=t.phase, est_hours=t.est_hours, assignee_id=t.assignee_id,
                        start=t.start, due=t.due, status="done" if t.due < now else "todo", order=i)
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
                s.add(Event(owner_id=u.id, title=title, kind="reunion", group_id=g.id, start=st,
                            end=st + timedelta(hours=1), uid=f"seed-{title}"))
        s.commit()

        # Fichiers partagés
        for who, subject, name, content in FILES:
            ctype = "text/csv" if name.endswith(".csv") else "text/markdown" if name.endswith(".md") else "text/plain"
            save_group_file(s, g.id, users[who].id, name, content.encode(), subject, ctype)

        print(f"  Groupe « {g.name} » (code {g.invite_code}) : {len(tasks)} tâches, 2 réunions, {len(FILES)} fichiers")

    print(f"Base prête. Comptes : {', '.join(t[0] for t in TEAM)} — mot de passe : {PASSWORD}")


if __name__ == "__main__":
    main()
