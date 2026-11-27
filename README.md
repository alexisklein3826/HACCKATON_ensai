# Confluence — le copilote des projets de groupe

Les projets de groupe, c'est souvent : une personne qui fait tout, des deadlines ratées, et 40 messages pour caler une réunion.
**Confluence** planifie, répartit équitablement et centralise, en tenant compte de l'emploi du temps, du sommeil et des envies de chacun.

## Fonctionnalités
- **Questionnaires** : profil de compte (compétences, habitudes, sommeil, style) et questionnaire par projet (envies, implication, absences, marge).
  Le rétroplanning ne se débloque que quand tout le groupe a répondu.
- **Rétroplanning** : tâches saisies à la main (ou suggestions), répartition automatique équitable selon les profils,
  plusieurs personnes par tâche (heures partagées), sessions posées dans les créneaux libres de chacun.
- **Agenda** : import `.ics` de l'emploi du temps (matière + type CM/TD/TP déduits), sessions de travail, réunions, sommeil grisé.
- **Créneaux communs** : heures où tout le groupe est libre et éveillé, « idéal pour tous », création de réunion pour tous + réponses (accepter/refuser).
- **Suivi du projet** : jauge réel vs attendu, équité des heures, charte du groupe, kanban.
- **Collaboration** : commentaires de tâche avec `@mentions`, sondages, tchat par projet, fichiers partagés.
- **Travail personnel** : devoirs, révisions, démarches, avec bouton « Planifier » dans l'agenda.
- **Mode révisions** : un examen (date, difficulté) → séances de révision espacées posées automatiquement dans les créneaux libres, compte à rebours et progression.
- **Activité & bilan** : fil « qui a fait quoi » par projet et bilan imprimable (heures prévues/faites par membre, répartition, décisions des sondages).
- **Notifications & rappels** : centre de notifications, push (même appli fermée), mails ; rappels automatiques (tâche ou rendu dans 24 h, réunion dans 1 h, examen demain) ; connexion avec Google.
- 3 langues (FR/EN/ES), 5 thèmes, installable sur téléphone (PWA).

## Lancer l'app (Windows)
```powershell
.\start.ps1          # installe si besoin, crée une clé secrète, lance l'API (8000) + le front (5173)
.\start.ps1 -Seed    # idem en réinitialisant les données de démo
```
Comptes de démo : `alexis`, `remi`, `marius` — mot de passe `demo1234` (boutons sur la page de connexion, désactivables avec `GP_DEMO=0`).
Groupe de démo « Projet Stat — 1A », code `STAT1A`.

Options (fichier `backend/.env`, voir `backend/.env.example`) : mails Gmail, notifications push, connexion Google, `GP_SECRET`.
Le push, l'installation PWA et Google nécessitent HTTPS (ex. `cloudflared tunnel --url http://localhost:5173`).

### À la main
```bash
cd backend && python -m venv .venv && .venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python seed.py && .venv\Scripts\python -m uvicorn app.main:app --port 8000
.venv\Scripts\python -m pytest -q
cd frontend && npm install && npm run dev        # http://localhost:5173
```

## Stack
FastAPI · SQLModel/SQLite · JWT · icalendar · pywebpush — React 18 · Vite · TypeScript · Tailwind · TanStack Query · FullCalendar · Recharts.
Contrat d'API : [`docs/API.md`](docs/API.md) · décisions : [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Équipe
alexisklein3826 · mamariuss · remiprtz
