# Contrat d'API — Confluence
Base : `/api` (Vite proxifie `/api` → `http://localhost:8000`). Doc interactive : http://localhost:8000/docs
Auth : header `Authorization: Bearer <token>` partout sauf register/login.
Dates : ISO 8601 **sans fuseau** = heure locale de Paris, ex. `2026-12-01T08:30:00`.
Erreurs : `{"detail": "message"}` (401 non connecté, 403 pas membre, 404, 409, 422 validation).
Toute modification de ce contrat → 1 ligne dans `docs/DECISIONS.md`.

## Types
```ts
User        { id, username, display_name, color, avatar|null } // color = "#rrggbb" ; avatar = data URL image 256 px ; display_name = pseudo
Event       { id, title, start, end, kind, location|null, group_id|null, task_id|null, subject|null, slot_type|null, color|null, rsvp|null }
            // rsvp (réunions de groupe) : "pending" | "accepted" | "declined"
            // slot_type: "cm"|"td"|"tp"|"perso"|"sport"|"groupe"|"reunion"|"autre" (déduit à l import .ics) ; color = couleur de la matière
            // kind: "cours" | "perso" | "reunion" | "tache"
Group       { id, name, invite_code, created_by, members: User[] }
Slot        { start, end }                                    // fenêtre libre >= durée demandée
PlannedTask { title, phase, est_hours, assignee_id|null, start, due, order }
Task        { id, project_id, title, phase, est_hours, assignee_id|null, start, due, status, order }
            // status: "todo" | "doing" | "done"
Project     { id, group_id, title, deadline, type, created_at, tasks: Task[] }
            // type: "rapport" | "oral" | "code" | "mixte"
FileItem    { id, group_id, subject, filename, content_type, size, uploaded_by: User, uploaded_at }
Health      { progress, expected_progress, weather, days_left,
              members: [{user_id, display_name, color, hours_assigned, hours_done}], alerts: Alert[] }
Alert       { code: "late"|"unassigned"|"overloaded"|"underloaded"|"behind", params: {count?, titles?, name?, hours?, avg?, points?} }
            // le front traduit via les clés i18n alert_<code>
            // progress/expected 0..1 ; weather: "soleil" | "nuageux" | "pluie"
```

## Auth
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/auth/register` | `{username, password(≥6), display_name}` | 201 `{access_token, token_type, user}` |
| POST | `/auth/login` | `{username, password}` | `{access_token, token_type, user}` |
| GET | `/auth/me` | — | `User` |
| PATCH | `/auth/me` | `{display_name?, avatar?}` (avatar `data:image/jpeg\|png\|webp;base64,…` ≤ 400 Ko, `null` = retirer) | `User` |
| POST | `/auth/change-password` | `{current_password, new_password(≥6)}` | 204 (400 si mot de passe actuel faux) |

## Agenda (événements de l'utilisateur connecté)
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/events?start=&end=` | — | `Event[]` (triés, filtrés sur la période) |
| POST | `/events` | `{title, start, end, kind?, location?, subject?, slot_type?, color?}` | 201 `Event` (couleur de la matière reprise si absente) |
| PATCH | `/events/{id}` | champs partiels | `Event` |
| DELETE | `/events/{id}` | — | 204 |
| POST | `/events/{id}/rsvp` | `{status: "accepted"\|"declined"}` | `Event` — réponse à une réunion de groupe (422 sinon) ; une réunion refusée ne bloque plus créneaux ni sessions |
| GET | `/events/{id}/attendees` | — | `[{user_id, display_name, color, rsvp}]` — réponses de tous les invités à cette réunion |
| POST | `/events/import-ics` | multipart `file` (.ics, 5 Mo max) | `{imported, skipped}` (kind=cours, dédoublonné par UID) |

## Groupes
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/groups` | — | `Group[]` (mes groupes) |
| POST | `/groups` | `{name}` | 201 `Group` (code d'invitation 6 caractères) |
| POST | `/groups/join` | `{invite_code}` | `Group` |
| GET | `/groups/invite/{code}` | — | `{id, name, members: User[]}` — **public** (lien / QR code d'invitation `/rejoindre/{code}`), code tolérant comme `/join` ; 404 si inconnu |
| GET | `/groups/{id}` | — | `Group` |
| DELETE | `/groups/{id}/leave` | — | 204 |
| DELETE | `/groups/{id}/members/{user_id}` | — | 204 — **admin** (propriétaire = `created_by`) retire un membre, même nettoyage que « quitter » ; 403 si pas admin, 400 sur soi-même, 404 si pas membre |
| POST | `/groups/{id}/slots` | `{start, end, duration_minutes=60, day_start_hour=8, day_end_hour=22}` | `Slot[]` (40 max, chronologique) — créneaux où **tous** les membres sont libres |
| POST | `/groups/{id}/meetings` | `{title, start, end, location?}` | 201 `Event[]` — réunion ajoutée dans l'agenda de **tous** les membres (`rsvp` : organisateur `accepted`, autres `pending`) |

## Projets & rétroplanning
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/groups/{id}/projects` | — | `Project[]` |
| POST | `/groups/{id}/projects` | `{title, deadline, type, status: "draft", tasks?: TaskDraft[]}` | 201 `Project` en brouillon (création « active » directe refusée si > 1 membre) |
| GET | `/projects/{id}` | — | `Project` |
| DELETE | `/projects/{id}` | — | 204 — réservé au créateur du projet ou au propriétaire du groupe (sinon 403) |
| PATCH | `/tasks/{id}` | `{status?, assignee_id?, title?}` | `Task` (réassigner/terminer → sessions d'agenda recalculées) |
| GET | `/projects/{id}/health` | — | `Health` (suivi du planning + équité) |

Flux du rétroplanning : création du projet en brouillon → chaque membre remplit profil + questionnaire du projet → éditeur de tâches (suggestions, répartition automatique facultative, plusieurs personnes par tâche) → `POST /projects/{id}/plan`.

## Fichiers
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/groups/{id}/files?subject=&q=` | — | `FileItem[]` (récents d'abord) |
| POST | `/groups/{id}/files` | multipart `file`, `subject` | 201 `FileItem` (25 Mo max) |
| GET | `/files/{id}/download` | — | binaire (fetch avec header → blob) |
| DELETE | `/files/{id}` | — | 204 — réservé à l'auteur ou au propriétaire du groupe (sinon 403) |

## Travail personnel (privé : seul le propriétaire voit ses tâches)
```ts
PersonalTask { id, title, subject, due, est_minutes, priority, done, done_at|null, created_at }
             // priority: "low" | "medium" | "high"
```
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/personal-tasks` | — | `PersonalTask[]` (triées par échéance) |
| POST | `/personal-tasks` | `{title, subject, due, est_minutes(5..1440), priority}` | 201 `PersonalTask` |
| PATCH | `/personal-tasks/{id}` | champs partiels + `done` (met à jour `done_at`) | `PersonalTask` |
| DELETE | `/personal-tasks/{id}` | — | 204 |

## Questionnaires & tâches à la main
```ts
Profile   { skills: {code|stats|redaction|oral|biblio|forme|orga: 1..5}, likes: Skill[], avoids: Skill[],
            availability: Period[7][] /* "matin"|"aprem"|"soir" */, wake_week, sleep_week, wake_weekend, sleep_weekend /* "HH:MM" */,
            chronotype: "matin"|"soir"|"neutre", meeting_mode: "presentiel"|"visio"|"indifferent",
            meeting_freq: "2/sem"|"1/sem"|"1/2sem"|"demande", contact }
Answer    { wanted_skills: Skill[] (3 max), avoid_skills: Skill[], familiarity: "decouverte"|"aise"|"expert",
            work_mode: "seul"|"binome"|"ensemble", note, role: Skill|null, max_hours_week, target: "valider"|"bien"|"max",
            unavailable: "AAAA-MM-JJ"[], buffer_days }
TaskDraft { title, phase?, skill?, est_hours, assignee_id?, start?, due?, order? }
```
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET/PUT | `/me/profile` | `Profile` | `Profile & {exists}` |
| GET | `/me/pending-surveys` | — | projets (non échus) de mes groupes sans ma réponse |
| GET/PUT | `/projects/{id}/answer` | `Answer` | `Answer & {exists}` (pré-rempli : rôle = meilleure compétence) |
| GET | `/projects/{id}/answers` | — | `{members: [{user, answered, has_profile}], charter}` |
| GET | `/groups/{id}/team` | — | `{members: [{user, profile, role}], heat: 7×3, meeting_mode, meeting_freq}` |
| GET | `/groups/{id}/projects/suggestions?type=&lang=` | — | tâches du gabarit (titre, phase, compétence, heures) |
| POST | `/groups/{id}/projects/assign` | `{deadline, tasks: TaskDraft[]}` | tâches complétées (responsable + dates + `reasons`), rien n'est enregistré |
| POST | `/groups/{id}/projects` | `{title, deadline, type, tasks: TaskDraft[], status: "draft"|"active"}` | `draft` : tâches sans sessions ; `active` : répartition + sessions |
| POST | `/projects/{id}/plan` | `{tasks: TaskDraft[]}` | rétroplanning d'un brouillon (409 si quelqu'un n'a pas rempli profil + questionnaire) |
| POST | `/personal-tasks/{id}/schedule` | — | sessions posées dans l'agenda (sommeil / préférences respectés) |

Les créneaux communs (`/groups/{id}/slots`) respectent les heures d'éveil de tous et renvoient `ideal: true` quand le créneau tombe dans les préférences de tous.

## Discussion de projet & notifications
Accès : membres du groupe du projet. Salon « Général » créé automatiquement. Mentions : `@username`, `@pseudo` (sans espaces) ou `@tous`.
```ts
Channel      { id, project_id, name, is_default, created_by|null, unread, mentions, muted, last_message_at|null }
Message      { id, channel_id, author: User, body, created_at, edited_at|null, deleted, pinned, pinned_by|null,
               reply_to: {id, author, excerpt}|null, mentions_me }
Notification { id, kind: "mention"|"reply"|"pin"|"channel", actor: User|null, project_id, project_title, group_id, channel_id,
               channel_name, message_id|null, excerpt, created_at, read }
```
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/projects/{id}/channels` | — | `Channel[]` (Général en premier) |
| POST | `/projects/{id}/channels` | `{name}` | 201 `Channel` (409 si nom pris) — notifie les autres membres |
| DELETE | `/channels/{id}` | — | 204 (créateur du salon ou du projet ; pas Général) |
| POST | `/channels/{id}/mute` | `{muted}` | `Channel` — les non-lus du salon ne comptent plus |
| GET | `/channels/{id}/messages?after_id=&before_id=&limit=100` | — | `Message[]` chronologiques |
| POST | `/channels/{id}/messages` | `{body, reply_to_id?}` | 201 `Message` — notifie mentions / réponse |
| PATCH / DELETE | `/messages/{id}` | `{body}` / — | `Message` / 204 (auteur seulement) |
| POST / DELETE | `/messages/{id}/pin` | — | `Message` (épingler notifie l'auteur) |
| GET | `/channels/{id}/pins` | — | `Message[]` épinglés |
| POST | `/channels/{id}/read` | `{message_id}` | 204 — lu jusqu'à ce message (+ notifications du salon lues) |
| GET | `/notifications` | — | `{items: Notification[], unread_notifications, unread_messages, projects: [{project_id, group_id, project_title, unread, mentions}]}` |
| POST | `/notifications/read` | `{ids?}` | 204 (sans ids = tout) |

Front : onglet « Discussion » de la page groupe (`?tab=discussion&projet=&salon=&msg=`) ; interrogation toutes les 3 s (salon ouvert) / 8 s (notifications) ; toasts, notifications système (option, onglet en arrière-plan), son, pastille sur l'onglet et l'icône de l'appli.

## Google : mails, push, connexion (backend/.env, voir backend/.env.example)
Le compte (`/auth/me`, login, register) renvoie `MeRead` = `User` + `{email|null, email_notifs, google}` (champs privés, jamais dans les listes de membres).
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/auth/config` | — | `{google_client_id|null, push_key|null, email: bool, demo: bool, app_url|null}` — ce que le serveur sait faire (`app_url` = `GP_APP_URL`, adresse publique pour les liens d'invitation) |
| POST | `/auth/register` | `+ email?` | (inchangé sinon) |
| PATCH | `/auth/me` | `+ email?` (`null` = retirer, 409 si pris), `email_notifs?` | `MeRead` |
| POST | `/auth/google` | `{credential}` (jeton Google Identity Services) | `{access_token, user}` — crée / relie le compte par `google_sub` puis e-mail |
| POST | `/push/subscribe` | `PushSubscription.toJSON()` | 204 (503 si push non configuré) |
| POST | `/push/unsubscribe` | `{endpoint}` | 204 |
| POST | `/push/test` | — | `{sent}` |
Envois hors appli (`app/services/notify.dispatch`, en arrière-plan) : mention / réponse → push + mail ; épingle / nouveau salon → push ; nouvelle réunion → push + mail + `Notification` kind `meeting`. Sans SMTP : mail écrit dans la console.

## Collaboration (tâches, sondages)
```ts
TaskDraft  { title, skill?, est_hours, assignee_id?, members?: id[] /* co-équipiers */, due? }
Task       { …, members: id[], comments_count }   // heures partagées entre responsable + co-équipiers
Comment    { id, task_id, author: User, body, created_at }   // @pseudo ou @tous = notification
Poll       { id, project_id, author, question, multiple, closed, options: [{id, label, voters: User[]}], my_votes, voters_count, members_count }
```
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET/POST | `/tasks/{id}/comments` | `{body}` | commentaires ; notifie les mentionnés (`task_mention`) et les personnes de la tâche (`task_comment`) |
| DELETE | `/comments/{id}` | — | 204 (auteur seulement) |
| POST / DELETE | `/tasks/{id}/join` | — | se mettre sur / se retirer d'une tâche (heures replanifiées) |
| PUT | `/tasks/{id}/people` | `{user_ids}` | choisir directement les personnes (1er = responsable) ; notifie (`task_added`) |
| GET/POST | `/projects/{id}/polls` | `{question, options[2..8], multiple}` | sondages ; notifie le groupe (`poll`) |
| POST | `/polls/{id}/vote` | `{option_ids}` | remplace mon vote |
| POST | `/polls/{id}/close` · DELETE `/polls/{id}` | — | auteur seulement |

Quitter un groupe (`DELETE /groups/{id}/leave`) : on est retiré de ses tâches (le co-équipier suivant prend le relais), ses
sessions et réunions futures du groupe sont supprimées ; si on était propriétaire, le membre le plus ancien le devient.

## Révisions, activité, bilan, rappels

| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET | `/exams` | — | mes examens à venir : `{id, subject, title, date, difficulty, prep_hours, planned_hours, done_hours, days_left, sessions, next_session}` |
| POST | `/exams` | `{subject, title?, date, difficulty 1..3, prep_hours?}` | 201 ; heures par défaut 4/8/12 selon la difficulté ; pose des séances `slot_type="revision"` (uid `exam-{id}`) espacées 20/30/50 %, jamais le jour J, 1 h 30 max |
| POST | `/exams/{id}/reschedule` | — | replanifie les séances futures (heures restantes) |
| DELETE | `/exams/{id}` | — | 204 ; séances futures supprimées, passées gardées |
| GET | `/projects/{id}/activity?limit=30` | — | `[{id, kind, actor, label, task_id, created_at}]` ; kind : `task_status` (label `statut\|titre`), `task_people` (`join\|leave\|set` + titre), `comment`, `poll_created`, `poll_closed`, `plan`, `project_created` |
| GET | `/projects/{id}/report` | — | bilan : `{title, type, created_at, deadline, progress, total_hours, done_hours, members[{user, hours_planned, hours_done, share_done, comments, tasks[{title, status, hours, shared}]}], polls[{question, winner, votes}], generated_at}` (heures au prorata des tâches partagées) |

Rappels automatiques (boucle de fond toutes les 10 min, `GP_REMINDERS=0` pour couper) : notifications `reminder_task` (tâche < 24 h),
`reminder_project` (rendu < 24 h), `reminder_meeting` (réunion < 1 h), `reminder_exam` (examen < 24 h) + push + mail, une seule fois (table `reminders_sent`).

## Compte
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/auth/delete-account` | `{password}` (inutile pour un compte Google) | 204 ; quitte ses groupes (tâches transmises, propriété transmise ; groupe supprimé si dernier membre), supprime ses messages, commentaires, sondages, votes et toutes ses données perso ; les fichiers partagés restent au groupe |

## Avancement partiel et heures de révision
- `PATCH /tasks/{id}` accepte `done_hours` (heures déjà faites, plafonnées à `est_hours`, au quart d'heure) : seules les heures restantes sont replanifiées ; une tâche « à faire » passe « en cours » ; activité `task_progress` (label `fait/estimé|titre`). `TaskRead.done_hours`, `ReportTask.hours_done`. La météo et le bilan comptent les heures déclarées.
- `PATCH /exams/{id}` `{prep_hours?, date?, difficulty?}` : modifie l'examen et replanifie les séances futures (422 si date passée).

## Coup dur, défis
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| POST | `/projects/{id}/setback/preview` | `{start, end}` (dates d'absence, pour soi) | `{lost_hours, unplaced_hours, feasible, actions[{task_id, title, kind: help\|transfer, to, hours}], members[{user, before, after}]}` |
| POST | `/projects/{id}/setback/apply` | idem | même plan appliqué : jours ajoutés à `unavailable`, aides/transferts, tout le monde replanifié, activité `setback` + `task_people backup\|…`, notification `setback` (push/mail) |
| GET | `/projects/{id}/challenges` | — | `{streak, best_streak, badges[{code: reliable\|backup\|engine, user}]}` (calculé, rien de stocké) |

## Travail personnel : avancement et planification au choix
- `PATCH /personal-tasks/{id}` accepte `done_minutes` (plafonné à `est_minutes`) ; terminer une tâche supprime ses séances à venir. `PersonalTaskRead` ajoute `done_minutes`, `planned_minutes` (séances à venir), `next_session`.
- `GET /personal-tasks/{id}/slots?minutes=60` : jusqu'à 6 créneaux libres (2 par jour) avant l'échéance (ou 7 jours si elle est passée), heures d'éveil ; `ideal` = dans les créneaux préférés.
- `POST /personal-tasks/{id}/schedule` : corps `{start, minutes}` = une séance à l'heure choisie (409 si l'agenda est pris, 422 si passé) ; sans corps = tout le reste (estimé − fait) replanifié automatiquement. Séances liées par `uid = perso-{id}`.

## Rythme de vie
| Méthode | Route | Corps | Réponse |
|---|---|---|---|
| GET/POST | `/routines` | `{title, kind: sport\|job\|asso\|trajet\|autre, days[0..6], start "HH:MM", end "HH:MM"}` | activités récurrentes ; posées dans l'agenda sur 16 semaines (`uid routine-{id}`, sport → `slot_type sport`) |
| PATCH / DELETE | `/routines/{id}` | idem | reposées / retirées (événements futurs) |
| GET / PATCH | `/me/life` | `{lunch_time, dinner_time, class_break (min), heavy_day (h, 0 = non)}` | repas et récupération, respectés par tous les planificateurs (`services/life.busy_with_life`, `meals` dans `place_sessions`) |
| GET | `/me/week?start=` | — | bilan lundi→dimanche : par jour `{classes, work, activities, free, sleep, late}`, totaux, `alerts` (`late`, `overloaded`, `no_rest`, `short_sleep`) |

## Sous-groupes
- `POST /groups/{id}/slots` et `POST /groups/{id}/meetings` acceptent `member_ids` (participants ; vide = tout le groupe, l'organisateur est toujours inclus ; 422 si quelqu'un n'est pas du groupe).
- `POST /projects/{id}/channels` accepte `member_ids` : salon privé (sous-groupe). Invisible et inaccessible (404) pour les autres ; mentions et notifications limitées à ses membres. `ChannelOut.member_ids` (null = tout le groupe).
