# CLAUDE.md — Hackathon ENSAI (24h, équipe de 3)

## Projet : Confluence (ex-GroupPilot) — le copilote des projets de groupe
- DA : 5 thèmes dans `frontend/src/theme.tsx` (défaut « Nuit fluviale »), couleurs via variables CSS → classes Tailwind `slate-*`, `brand-*`, `surface`, `onbrand` (ne pas coder de couleurs en dur).
- Agenda perso (+ import .ics), groupes (code d'invitation), fichiers partagés par matière,
  questionnaires (compte + projet) puis **rétroplanning** équitable, **créneaux communs** + « Créer la réunion »,
  suivi du planning (jauge), tâches à plusieurs, commentaires @mentions, sondages, tchat, notifications (push/mail), Google.
- Plan complet : voir `docs/DECISIONS.md` ; contrat d'API : `docs/API.md` (source de vérité front/back).
- Backend `backend/` : FastAPI + SQLModel/SQLite, JWT. Logique métier pure dans `app/services/` (slots, planner, ics).
- Frontend `frontend/` : React + Vite + TS + Tailwind, FullCalendar, TanStack Query. Textes UI : toujours via `t("cle")` de `src/i18n.tsx` (ajouter la clé en fr, en, es). Dates : helpers de `src/lib/dates.ts` (jj/mm/aaaa).
- Windows, Python : `C:\Users\alexi\AppData\Local\Programs\Python\Python312\python.exe` (pas dans le PATH).

## Commandes
- Backend (depuis `backend/`) : `.venv\Scripts\python.exe -m pytest -q` · `.venv\Scripts\python.exe seed.py` (reset + démo) · `.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`
- Frontend (depuis `frontend/`) : `npm install` · `npm run dev` (http://localhost:5173, proxy `/api` → 8000) · `npm run build`
- Démo (`seed.py`, efface tout) : comptes `alexis` / `remi` / `marius`, mot de passe `demo1234`, EDT de démo propre (vraies matières du S1) ; groupe « Équipe projets 1A » (code `STAT1A`) : projet stat planifié (tâche à deux, commentaires, sondages, tchat, activité, bilan) + projet d'éco en attente du questionnaire d'Alexis ; réunions, fichiers, travail perso, 2 partiels avec révisions.

## Travail à plusieurs
- Toujours `git pull --rebase` avant de commencer ; tests (`pytest`) + `npx tsc -b` avant de pousser.
- Changement d'API → modifier `docs/API.md` + 1 ligne dans `docs/DECISIONS.md`.

## Règles d'économie de tokens (pour Claude)
- Réponses courtes, en français, sans récapitulatif ni explication non demandée.
- Ne lire que les fichiers nécessaires ; utiliser Grep/Glob avant de lire, et lire par plages de lignes pour les gros fichiers.
- Ne pas relire un fichier juste modifié. Pas d'exploration globale du repo sans demande.
- Modifier par Edit ciblé plutôt que réécrire des fichiers entiers.
- Pas de sous-agents sauf demande explicite.
- Ne pas générer de docs, commentaires ou tests non demandés.
- Ignorer : `node_modules/`, `.venv/`, `dist/`, `build/`, données volumineuses (`data/raw/`).

## Conventions d'équipe
- Une branche par fonctionnalité : `feat/<nom>`, merge sur `main` via PR (ou merge rapide si urgent).
- Commits courts et fréquents : `feat: ...`, `fix: ...`, `docs: ...`.
- `git pull --rebase` avant de pousser.
- Ne jamais committer de secrets (`.env`, clés API).

## Structure
- `frontend/` — interface
- `backend/` — API / logique
- `data/` — données (raw non versionné)
- `docs/` — notes, pitch

## Équipe (3 codeurs, chacun avec Claude Code)
- alexisklein3826, mamariuss, remiprtz (Rémi Pratz)

## Mémoire partagée (à suivre par Claude)
Ce fichier change rarement (stable = pas de conflits). La mémoire vivante est dans `docs/` :
- `docs/DECISIONS.md` — journal des décisions. **Ajouter en fin de fichier uniquement**, 1 ligne : `- AAAA-MM-JJ HH:MM [pseudo] décision — raison`. Ne jamais modifier/supprimer une ligne existante (fusion git automatique `merge=union`).
- `docs/avancement/<pseudo>.md` — avancement de chaque codeur. **Ne modifier que son propre fichier.**
- Début de session : lire `docs/DECISIONS.md` + les fichiers d'avancement (courts) avant de proposer quoi que ce soit ; ne pas re-débattre une décision déjà actée.
- Fin de tâche : mettre à jour son fichier d'avancement (fait / en cours / bloqué / prochaine étape, 5 lignes max) et ajouter les décisions prises, puis commit + `git pull --rebase` + push.
- Garder ces fichiers courts : résumer, pas de détails de code.
