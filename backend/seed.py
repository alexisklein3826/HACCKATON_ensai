"""Réinitialise la base avec les comptes de l'équipe et leurs vrais emplois du temps (.ics Pamplemousse).

Usage : python seed.py   (depuis backend/)
Comptes : alexis / remi / marius — mot de passe : demo1234
Aucun groupe ni projet : ils sont créés en direct pendant la démo.
"""
import shutil

from sqlmodel import Session, SQLModel

from app.auth import hash_password
from app.db import BASE_DIR, UPLOAD_DIR, engine, init_db
from app.models import User
from app.routers.events import import_ics_for_user

SEED_DIR = BASE_DIR / "seed_data"
PASSWORD = "demo1234"

# (identifiant, nom affiché, couleur, fichier .ics dans seed_data/)
TEAM = [
    ("alexis", "Alexis", "#22d3ee", "alexis.ics"),
    ("remi", "Rémi", "#f59e0b", "remi.ics"),
    ("marius", "Marius", "#a78bfa", "marius.ics"),
]


def main() -> None:
    SQLModel.metadata.drop_all(engine)
    shutil.rmtree(UPLOAD_DIR, ignore_errors=True)
    init_db()

    with Session(engine) as s:
        for username, name, color, ics in TEAM:
            u = User(username=username, password_hash=hash_password(PASSWORD), display_name=name, color=color)
            s.add(u)
            s.commit()
            s.refresh(u)
            r = import_ics_for_user(s, u.id, (SEED_DIR / ics).read_bytes())
            print(f"  {name:<7} {r.imported} cours importés depuis {ics}")

    print(f"Base prête. Comptes : {', '.join(t[0] for t in TEAM)} — mot de passe : {PASSWORD} — aucun groupe ni projet.")


if __name__ == "__main__":
    main()
