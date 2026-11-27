# Confluence — le copilote des projets de groupe

> Hackathon ENSAI 2026 · 24 h · équipe de 3

Les projets de groupe, c'est souvent : une personne qui fait tout, des deadlines ratées, et 40 messages pour caler une réunion.
**Confluence** planifie, répartit équitablement et centralise.

## Fonctionnalités
- **Rétroplanning automatique** : on saisit le type de rendu et la deadline → l'app découpe en étapes, répartit les tâches au membre le moins chargé, puis pose des sessions de travail dans les créneaux libres de chacun. Aperçu modifiable (menu déroulant par tâche, charge recalculée en direct) avant validation.
- **Créneaux communs** : croise les agendas de tous les membres et propose les créneaux où tout le monde est libre ; bouton **« Créer la réunion »** → ajoutée d'un coup dans l'agenda de chacun.
- **Agenda perso** avec **import .ics** de l'emploi du temps (ADE, Google, Outlook), dédoublonné.
- **Groupes** avec code d'invitation, **kanban** des tâches, **fichiers partagés** par matière (glisser-déposer, recherche).
- **Suivi du planning & équité** : avancement réel vs théorique (statut + écart en points), heures assignées/faites par membre, alertes de retard ou de déséquilibre.

## Lancer l'app (Windows)
```powershell
.\start.ps1          # installe si besoin, lance l'API (8000) + le front (5173) et ouvre le navigateur
.\start.ps1 -Seed    # idem en réinitialisant les données de démo
```
Comptes de démo : `alexis`, `remi`, `marius` — mot de passe `demo1234` (boutons de connexion rapide sur la page de login), avec leurs vrais emplois du temps ENSAI (`backend/seed_data/*.ics`). Groupe de démo « Projet Stat — 1A » (code `STAT1A`) avec un projet de statistique déjà planifié, 2 réunions et 5 fichiers.

### À la main
```bash
# Backend (Python 3.11+)
cd backend
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements.txt
python seed.py                      # données de démo
uvicorn app.main:app --reload       # http://localhost:8000/docs
pytest -q                           # tests

# Frontend (Node 18+)
cd frontend
npm install
npm run dev                         # http://localhost:5173
```

## Stack
FastAPI · SQLModel/SQLite · JWT · icalendar — React 18 · Vite · TypeScript · Tailwind · TanStack Query · FullCalendar · Recharts.
Contrat d'API : [`docs/API.md`](docs/API.md).

## Équipe
- alexisklein3826
- mamariuss
- remiprtz
