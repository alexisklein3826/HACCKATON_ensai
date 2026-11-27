# CLAUDE.md — Hackathon ENSAI (24h, équipe de 3)

## Projet
- But : application utile aux étudiants. Idée retenue : _à compléter_
- Stack : _à compléter (ex. Python/FastAPI + React, ou Streamlit)_
- Lancer l'app : _à compléter_
- Tests : _à compléter_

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
