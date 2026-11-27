# Journal des décisions
Ajouter en fin de fichier, 1 ligne par décision. Ne jamais modifier une ligne existante.
Format : `- AAAA-MM-JJ HH:MM [pseudo] décision — raison`

- 2026-11-27 [alexisklein3826] Repo GitHub privé, branche main, mémoire partagée dans docs/ — éviter de re-réfléchir et les conflits
- 2026-11-27 [alexisklein3826] Idée : GroupPilot, copilote des projets de groupe (agenda perso + .ics, groupes, fichiers, rétroplanning auto, créneaux communs, météo/équité en bonus) — se démarquer des apps "todo" classiques
- 2026-11-27 [alexisklein3826] Stack : FastAPI + SQLModel/SQLite + JWT / React + Vite + TS + Tailwind — Claude code tout, 2 comptes en parallèle back/front
- 2026-11-27 [alexisklein3826] Rétroplanning : gabarit de phases par type de projet + attribution gloutonne au moins chargé ; aperçu avec select de membre par tâche (pas de drag & drop) — simple et fiable
- 2026-11-27 [alexisklein3826] Datetimes naïfs = heure de Paris partout (API, DB, .ics converti) — éviter les bugs de fuseau
- 2026-11-27 [alexisklein3826] Backend complet + 11 tests OK + seed démo (lea/hugo/ines, demo1234, groupe ENSAI7)
- 2026-11-27 [alexisklein3826] Frontend complet (login, dashboard, agenda+ics, groupes, rétroplanning, créneaux, fichiers, projet météo/kanban) codé par un seul compte — le 2e compte sert au polish/bonus
- 2026-11-27 [alexisklein3826] Horaires des sessions/phases arrondis au quart d'heure — lisibilité de l'agenda
- 2026-11-27 [alexisklein3826] Node 22 portable (MSI bloqué) dans %LOCALAPPDATA%\Programs\node, ajouté au PATH ; lancement via start.ps1
- 2026-11-27 [alexisklein3826] Renommage GroupPilot → Confluence ; logo « delta » (C de 3 arcs concentriques dans un carré arrondi) — DA fleuve, sérieuse
- 2026-11-27 [alexisklein3826] 5 DA sélectionnables (Nuit fluviale par défaut, Lagune, Estuaire, Forêt & rivière, Glacier) via src/theme.tsx + variables CSS, choix mémorisé dans le navigateur — jamais de couleur codée en dur
- 2026-11-27 [alexisklein3826] i18n FR/EN/ES (src/i18n.tsx, clés typées) ; dates affichées en jj/mm/aaaa ; tâches du rétroplanning générées dans la langue de l'utilisateur ; alertes météo renvoyées en {code, params}
- 2026-11-27 [alexisklein3826] Page Paramètres (/parametres, roue à côté du compte) : apparence, langue, changement de mot de passe, déconnexion
- 2026-11-27 [alexisklein3826] Cache Vite déplacé hors OneDrive (%LOCALAPPDATA%\vite-cache) — OneDrive verrouillait les fichiers (crash EPERM)
- 2026-11-27 [alexisklein3826] Démo = comptes alexis/remi/marius avec vrais EDT Pamplemousse (backend/seed_data/*.ics, versionnés), sans groupe ni projet — démo en direct
- 2026-11-27 16:05 [remiprtz] « Météo du projet » (émojis) remplacée par « Suivi du planning » : pastille de statut + écart en points vs planning — jugé trop enfantin ; API inchangée (champ weather conservé)
- 2026-11-27 [alexisklein3826] Seed : groupe « Projet Stat — 1A » (STAT1A) + projet « Statistique avec R : loyers étudiants à Rennes » (mixte, rendu J+12, météo ⛅ volontaire), 2 réunions sur vrais créneaux communs, 5 fichiers — montrer toutes les fonctionnalités
- 2026-11-27 [alexisklein3826] Onglet « Travail personnel » (/travail) : tâches privées (PersonalTask), stats, ajout rapide (durée « 1h30 »), filtres/tri, Pomodoro 25/5 qui cumule focus_minutes ; tâches du jour dans « Aujourd'hui » (badge Perso vert) et dans l'agenda (ligne journée) ; le type d'événement « perso » est renommé « Activité » pour ne pas confondre
- 2026-11-27 16:38 [remiprtz] Suivi du planning affiché en jauge semi-circulaire (composant ScheduleGauge : réel vs attendu, retard en pts et heures, cadence requise), même taille que la carte équité
- 2026-11-27 16:47 [remiprtz] Couleurs de la jauge définies par thème (theme.gauge dans theme.tsx) — lisible sur les 5 DA, halo seulement en sombre
- 2026-11-27 [alexisklein3826] Agenda : matière + type (CM amphi / TP salle « * » / TD autre salle / Groupe projets / Info vacances) déduits des titres Pamplemousse ; couleur par matière sans doublon dans une même semaine ; filtres par type + légende matières ; travail perso retiré de l'agenda et regroupé dans une section du tableau de bord ; mini-migration SQLite au démarrage
- 2026-11-27 17:21 [remiprtz] PWA installable (manifest, icônes, sw.js minimal sans cache API) + barre d'onglets en bas sur mobile ; démo sur téléphone via tunnel cloudflared gratuit (https requis pour installer)
- 2026-11-27 [alexisklein3826] Agenda : une seule couleur pour tous les cours (CM/TD/TP, bleu), couleur par type pour le reste ; légende/sélecteur de couleur par matière retirés (trop de couleurs). Jauge : filtres SVG en userSpaceOnUse (l'arc de progression était rogné)
- 2026-11-27 [alexisklein3826] Agenda : CM en bleu, TD/TP en violet ; nouveau type « sport » séparé des devoirs (orange, badge + filtre), travail de groupe passé en jaune ; migration auto perso→sport au démarrage
- 2026-11-27 [alexisklein3826] Salle 013 = CM (comme les amphis) ; au démarrage, les cours importés (.ics) sont reclassés selon les règles en vigueur (les créneaux saisis à la main ne bougent pas)
- 2026-11-27 [alexisklein3826] Travail personnel : session focus (Pomodoro) retirée de l'interface ; liste des tâches affichée avant le formulaire d'ajout (API focus conservée côté backend, inutilisée)
- 2026-11-27 17:38 [remiprtz] Mobile : vue semaine de l'agenda défilable horizontalement (112 px/jour, heures fixes à gauche, barre de nav dédiée) ; règle CSS globale .grid > * { min-width: 0 } pour éviter le dézoom ; sélecteurs langue/thème du login sous l'encoche
- 2026-11-27 18:14 [remiprtz] Pauses protégées dans free_slots (créneaux communs + sessions du rétroplanning) : 45 min dans 11h30-14h et 1 h dans 18h30-21h30, rien affiché dans l'agenda ; ignorées si déjà impossibles (cours)
- 2026-11-27 [alexisklein3826] 2 questionnaires : compte (compétences/goûts, habitudes, sommeil, chronotype, style) et projet (envies par tâche, rôle, h max/sem, note visée, absences, marge). Tâches de projet saisies à la main ; gabarit = suggestions. Répartition = charge/capacité × affinité bornée [0.8;1.3] (départage par affinité brute). Sessions : heures d'éveil (±1 h), créneaux préférés d'abord, chronotype, absences, plafond hebdo. Projet « brouillon » → « Répartir et valider »
- 2026-11-27 18:30 [remiprtz] Réunions : chaque invité accepte/refuse (Event.rsvp, POST /events/{id}/rsvp, GET /events/{id}/attendees) ; refusée = masquée de l'agenda et ne bloque plus créneaux/sessions ; carte « Invitations » sur le tableau de bord
- 2026-11-27 18:43 [remiprtz] Codes d'invitation sans caractères ambigus (ACEFHJKMNPRWXY34679) + jonction tolérante I↔1, O↔0, S↔5, B↔8… et espaces — échecs « code invalide » dus à des confusions de lecture
- 2026-11-27 19:11 [remiprtz] Profil : pseudo (= display_name) modifiable et photo de profil (User.avatar, data URL 256 px recadrée côté front), PATCH /auth/me ; l'identifiant de connexion ne change pas
