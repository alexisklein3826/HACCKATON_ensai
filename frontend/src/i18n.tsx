// Traductions FR / EN / ES. Le français est la source : toute clé ajoutée ici doit l'être dans en et es (vérifié par TypeScript).
import { createContext, Fragment, useContext, useState, type ReactNode } from "react";
import { setDateLocale } from "./lib/dates";

const fr = {
  app_tagline: "Copilote des projets de groupe",
  nav_dashboard: "Tableau de bord", nav_agenda: "Mon agenda", nav_groups: "Mes groupes", nav_settings: "Paramètres",
  sidebar_groups: "Groupes", logout: "Se déconnecter",
  cancel: "Annuler", save: "Enregistrer", close: "Fermer", delete: "Supprimer", edit: "Modifier", create: "Créer",
  join: "Rejoindre", search_ph: "Rechercher…", search_btn: "Chercher", nobody: "— Personne —", optional: "Optionnel",
  members_n: "{n} membre(s)", unit_b: "o", unit_kb: "Ko", unit_mb: "Mo",

  // Connexion
  login_hero_title: "Là où vos projets de groupe se rejoignent.",
  login_hero_sub: "Planning automatique, répartition équitable, réunions calées en un clic.",
  feat_plan_title: "Rétroplanning automatique", feat_plan_text: "Entrez la date de rendu : les étapes sont créées et réparties équitablement.",
  feat_slots_title: "Créneaux communs", feat_slots_text: "Trouvez en un clic quand tout le groupe est libre.",
  feat_files_title: "Fichiers partagés", feat_files_text: "Cours, données et brouillons rangés par matière.",
  feat_health_title: "Équité & suivi du planning", feat_health_text: "Qui fait quoi, et êtes-vous dans les temps ?",
  login_welcome: "Bon retour 👋", register_title: "Créer un compte",
  login_sub: "Connectez-vous pour retrouver vos groupes.", register_sub: "Quelques secondes et c'est parti.",
  display_name: "Nom affiché", username: "Nom d'utilisateur", password: "Mot de passe",
  login_btn: "Se connecter", register_btn: "Créer mon compte",
  no_account: "Pas encore de compte ? ", have_account: "Déjà inscrit ? ", signup: "S'inscrire", demo_accounts: "Comptes de démo",

  // Tableau de bord
  hello_day: "Bonjour {name} 👋", hello_evening: "Bonsoir {name} 👋",
  stat_courses: "cours sur 7 jours", stat_work: "h de travail projet planifiées", stat_meetings: "réunions à venir", stat_groups: "groupes",
  today: "Aujourd'hui", agenda_link: "Agenda →", today_empty: "Plus rien aujourd'hui. Profitez-en 🌿",
  upcoming_title: "Prochaines sessions de travail & réunions", upcoming_empty: "Rien de prévu cette semaine.",
  no_group_title: "Pas encore de groupe", no_group_link: "Créer ou rejoindre un groupe", until: "jusqu'à {time}",

  // Agenda
  agenda_sub: "Vos cours, vos activités, les réunions et les sessions de travail planifiées par vos groupes.",
  import_ics: "Importer mon EDT (.ics)", new_event: "Nouvel événement", edit_event: "Modifier l'événement",
  imported_n: "{n} cours importé(s)", skipped_n: " · {n} déjà présent(s)",
  event_saved: "Événement enregistré", event_deleted: "Événement supprimé",
  task_session_note: "Session de travail posée automatiquement par le rétroplanning.",
  see_group: "Voir le groupe", see_group_arrow: "Voir le groupe →",
  title: "Titre", title_ph: "Sport, job, révisions…", date: "Date", start: "Début", end: "Fin", type: "Type", location: "Lieu",
  kind_cours: "Cours", kind_perso: "Perso", kind_reunion: "Réunion", kind_tache: "Travail projet",

  // Groupes
  groups_sub: "Un groupe par projet ou par binôme/trinôme de TD.", create_group: "Créer un groupe",
  group_name_ph: "Projet Économétrie — Groupe 7", join_with_code: "Rejoindre avec un code",
  group_created: "Groupe créé — code d'invitation : {code}", welcome_group: "Bienvenue dans « {name} »",
  no_groups_title: "Aucun groupe pour l'instant", no_groups_text: "Créez un groupe et partagez son code à vos coéquipiers.",
  members_code: "{n} membre(s) · code", invite_code: "Code d'invitation", code_copied: "Code copié", code_is: "Code : {code}",
  group_not_found: "Groupe introuvable",
  tab_projects: "Projets", tab_planner: "Rétroplanning auto", tab_slots: "Créneaux communs", tab_files: "Fichiers",

  // Projets
  tasks_count: "{done}/{total} tâches", due_on: "Rendu {date}", d_minus: "J-{n}", due_today: "aujourd'hui", overdue: "dépassé",
  no_projects_title: "Aucun projet planifié",
  no_projects_text: "Indiquez la date de rendu : Confluence découpe le travail et le répartit équitablement.",
  create_plan: "Créer un rétroplanning",
  type_rapport: "Rapport", type_oral: "Oral", type_code: "Code", type_mixte: "Mixte",
  desc_rapport: "Dossier écrit, mémoire", desc_oral: "Exposé, soutenance", desc_code: "Projet informatique", desc_mixte: "Rapport + code + oral",

  // Rétroplanning
  planner_title: "Nouveau rétroplanning",
  planner_sub: "Confluence découpe le projet en étapes, les répartit entre les {n} membres selon leur charge, puis pose des sessions de travail dans leurs créneaux libres.",
  project_name: "Nom du projet", project_name_ph: "Rapport d'économétrie", deliverable_type: "Type de rendu",
  due_date: "Date de rendu", due_time: "Heure limite", total_hours: "Charge totale (h)", auto: "Auto",
  generate: "Générer le planning",
  plan_summary: "{n} tâches · {h} h · rendu le {date} — ajustez les responsables puis validez.",
  regenerate: "Regénérer", load_per_member: "Charge par membre", load_live: "Mise à jour en direct quand vous réassignez.",
  validate_plan: "Valider le planning", validate_note: "Les sessions de travail seront ajoutées aux agendas.",
  plan_validated: "Planning validé : les sessions de travail sont dans les agendas de chacun 🎉",
  responsible_of: "Responsable de {title}", responsible: "Responsable",

  // Créneaux
  find_slot: "Trouver un créneau", slots_sub: "Croise les agendas (cours, perso, réunions, sessions de travail) de tous les membres.",
  from: "Du", to: "Au", meeting_duration: "Durée de la réunion", not_before: "Pas avant", not_after: "Pas après",
  slots_intro_title: "Fini les sondages interminables",
  slots_intro_text: "Lancez une recherche : seuls les créneaux où tout le monde est libre s'affichent.",
  no_slots_title: "Aucun créneau commun", no_slots_text: "Élargissez la période, la plage horaire ou réduisez la durée.",
  slots_found: "{n} créneau(x) où les {m} membres sont disponibles.", free_for_all: "{d} libres pour tous",
  create_meeting: "Créer la réunion", meeting_default: "Réunion de groupe", add_all_agendas: "Ajouter à tous les agendas",
  free_window: "fenêtre libre {a} – {b}", start_with_duration: "Début ({d})",
  meeting_must_fit: "La réunion doit tenir dans la fenêtre libre.", will_be_added: "sera ajoutée dans l'agenda de chacun.",
  meeting_created: "Réunion ajoutée dans l'agenda des {n} membres 📅",

  // Fichiers
  subject: "Matière", subject_default: "Général", drop_here: "Glissez vos fichiers ici ou cliquez", uploading: "Envoi…",
  files_hint: "Cours, données, brouillons — 25 Mo max", files_shared: "{n} fichier(s) partagé(s)", all_n: "Tout ({n})",
  no_match: "Aucun fichier ne correspond", no_files: "Aucun fichier partagé",
  no_files_text: "Déposez les consignes, les données ou vos fiches pour que tout le groupe y ait accès.", download: "Télécharger",

  // Page projet
  project_sub: "{type} · rendu le {date} · {left}", deadline_passed: "échéance dépassée",
  schedule_title: "Suivi du planning", schedule_gap: "pts d’écart avec le planning", days_left: "{n} jour(s) restants",
  real_progress: "Avancement réel", expected_progress: "Où vous devriez en être",
  equity_title: "Équité de la répartition (heures)", chart_assigned: "Assignées", chart_done: "Faites",
  all_good: "Rien à signaler : répartition équilibrée et planning tenu 👏",
  alert_late: "{count} tâche(s) en retard : {titles}", alert_unassigned: "{count} tâche(s) sans responsable",
  alert_overloaded: "{name} porte {hours} h, bien au-dessus de la moyenne ({avg} h)",
  alert_underloaded: "{name} n'a que {hours} h assignées (moyenne {avg} h)",
  alert_behind: "Retard de {points} points sur le planning théorique",
  status_soleil: "Dans les temps", status_nuageux: "À surveiller", status_pluie: "En retard",
  status_todo: "À faire", status_doing: "En cours", status_done: "Terminé",
  late_prefix: "En retard · ", before_prefix: "Avant le ", move_back: "Reculer", move_forward: "Avancer", empty_col: "Vide",
  task_done_toast: "Bravo, une tâche de moins ✅", task_reassigned: "Tâche réassignée : sessions replanifiées dans l'agenda",
  project_deleted: "Projet supprimé", delete_project_q: "Supprimer le projet ?",
  delete_project_text: "Les tâches et les sessions de travail posées dans les agendas seront supprimées.",

  // Paramètres
  settings_sub: "Votre compte, l'apparence et la langue de l'application.", profile: "Profil",
  appearance: "Apparence", appearance_sub: "Choisissez la direction artistique de l'application (mémorisée sur cet appareil).",
  appearance_current: "Apparence : {name}",
  language: "Langue", language_sub: "Langue de l'interface (mémorisée sur cet appareil).",
  security: "Sécurité", change_password: "Changer le mot de passe",
  current_password: "Mot de passe actuel", new_password: "Nouveau mot de passe", confirm_password: "Confirmer le nouveau mot de passe",
  passwords_mismatch: "Les mots de passe ne correspondent pas", password_too_short: "6 caractères minimum",
  password_changed: "Mot de passe modifié ✅", update_password: "Mettre à jour",
  session: "Session", logout_sub: "Vous pourrez vous reconnecter à tout moment.",
  theme_nuit: "Nuit fluviale", theme_nuit_desc: "Sombre, accents cyan",
  theme_lagune: "Lagune", theme_lagune_desc: "Clair, bleu → sarcelle",
  theme_estuaire: "Estuaire", theme_estuaire_desc: "Marine & sable, éditorial",
  theme_foret: "Forêt & rivière", theme_foret_desc: "Vert sapin, calme",
  theme_glacier: "Glacier", theme_glacier_desc: "Très clair, minimaliste",

  // Erreurs serveur
  err_not_auth: "Non authentifié", err_username_taken: "Ce nom d'utilisateur est déjà pris", err_bad_credentials: "Identifiants incorrects",
  err_event_not_found: "Événement introuvable", err_end_before_start: "La fin doit être après le début",
  err_ics_too_big: "Fichier trop volumineux (5 Mo max)", err_ics_invalid: "Fichier .ics illisible",
  err_not_member: "Vous n'êtes pas membre de ce groupe", err_bad_code: "Code d'invitation invalide",
  err_deadline_past: "La deadline doit être dans le futur", err_assignee_outside: "Une tâche est assignée à un non-membre du groupe",
  err_project_not_found: "Projet introuvable", err_task_not_found: "Tâche introuvable", err_file_not_found: "Fichier introuvable",
  err_file_missing: "Fichier absent du serveur", err_file_too_big: "Fichier trop volumineux (25 Mo max)",
  err_bad_password: "Mot de passe actuel incorrect", err_generic: "Une erreur est survenue",
};

export type Key = keyof typeof fr;
type Dict = Record<Key, string>;

const en: Dict = {
  app_tagline: "Group project copilot",
  nav_dashboard: "Dashboard", nav_agenda: "My calendar", nav_groups: "My groups", nav_settings: "Settings",
  sidebar_groups: "Groups", logout: "Log out",
  cancel: "Cancel", save: "Save", close: "Close", delete: "Delete", edit: "Edit", create: "Create",
  join: "Join", search_ph: "Search…", search_btn: "Search", nobody: "— Nobody —", optional: "Optional",
  members_n: "{n} member(s)", unit_b: "B", unit_kb: "KB", unit_mb: "MB",
  login_hero_title: "Where your group projects come together.",
  login_hero_sub: "Automatic planning, fair task split, meetings scheduled in one click.",
  feat_plan_title: "Automatic backward planning", feat_plan_text: "Enter the due date: steps are created and split fairly.",
  feat_slots_title: "Common time slots", feat_slots_text: "Find in one click when the whole group is free.",
  feat_files_title: "Shared files", feat_files_text: "Lectures, data and drafts organised by subject.",
  feat_health_title: "Fairness & schedule tracking", feat_health_text: "Who does what, and are you on track?",
  login_welcome: "Welcome back 👋", register_title: "Create an account",
  login_sub: "Log in to get back to your groups.", register_sub: "A few seconds and you're in.",
  display_name: "Display name", username: "Username", password: "Password",
  login_btn: "Log in", register_btn: "Create my account",
  no_account: "No account yet? ", have_account: "Already registered? ", signup: "Sign up", demo_accounts: "Demo accounts",
  hello_day: "Hello {name} 👋", hello_evening: "Good evening {name} 👋",
  stat_courses: "classes in 7 days", stat_work: "h of project work planned", stat_meetings: "upcoming meetings", stat_groups: "groups",
  today: "Today", agenda_link: "Calendar →", today_empty: "Nothing left today. Enjoy 🌿",
  upcoming_title: "Upcoming work sessions & meetings", upcoming_empty: "Nothing planned this week.",
  no_group_title: "No group yet", no_group_link: "Create or join a group", until: "until {time}",
  agenda_sub: "Your classes, activities, meetings and the work sessions planned by your groups.",
  import_ics: "Import my timetable (.ics)", new_event: "New event", edit_event: "Edit event",
  imported_n: "{n} class(es) imported", skipped_n: " · {n} already there",
  event_saved: "Event saved", event_deleted: "Event deleted",
  task_session_note: "Work session added automatically by the backward planning.",
  see_group: "Open the group", see_group_arrow: "Open the group →",
  title: "Title", title_ph: "Sport, job, revision…", date: "Date", start: "Start", end: "End", type: "Type", location: "Location",
  kind_cours: "Class", kind_perso: "Personal", kind_reunion: "Meeting", kind_tache: "Project work",
  groups_sub: "One group per project or per study team.", create_group: "Create a group",
  group_name_ph: "Econometrics project — Group 7", join_with_code: "Join with a code",
  group_created: "Group created — invite code: {code}", welcome_group: "Welcome to “{name}”",
  no_groups_title: "No group yet", no_groups_text: "Create a group and share its code with your teammates.",
  members_code: "{n} member(s) · code", invite_code: "Invite code", code_copied: "Code copied", code_is: "Code: {code}",
  group_not_found: "Group not found",
  tab_projects: "Projects", tab_planner: "Auto planning", tab_slots: "Common slots", tab_files: "Files",
  tasks_count: "{done}/{total} tasks", due_on: "Due {date}", d_minus: "D-{n}", due_today: "today", overdue: "overdue",
  no_projects_title: "No project planned yet",
  no_projects_text: "Enter the due date: Confluence breaks the work down and splits it fairly.",
  create_plan: "Create a backward plan",
  type_rapport: "Report", type_oral: "Presentation", type_code: "Code", type_mixte: "Mixed",
  desc_rapport: "Written report, thesis", desc_oral: "Talk, defence", desc_code: "Software project", desc_mixte: "Report + code + talk",
  planner_title: "New backward plan",
  planner_sub: "Confluence splits the project into steps, shares them among the {n} members according to their workload, then books work sessions in their free time.",
  project_name: "Project name", project_name_ph: "Econometrics report", deliverable_type: "Deliverable type",
  due_date: "Due date", due_time: "Deadline time", total_hours: "Total workload (h)", auto: "Auto",
  generate: "Generate the plan",
  plan_summary: "{n} tasks · {h} h · due {date} — adjust who does what, then confirm.",
  regenerate: "Regenerate", load_per_member: "Workload per member", load_live: "Updates live when you reassign.",
  validate_plan: "Confirm the plan", validate_note: "Work sessions will be added to everyone's calendar.",
  plan_validated: "Plan confirmed: work sessions are in everyone's calendar 🎉",
  responsible_of: "Owner of {title}", responsible: "Owner",
  find_slot: "Find a time slot", slots_sub: "Cross-checks every member's calendar (classes, personal, meetings, work sessions).",
  from: "From", to: "To", meeting_duration: "Meeting length", not_before: "Not before", not_after: "Not after",
  slots_intro_title: "No more endless polls",
  slots_intro_text: "Run a search: only slots where everyone is free are shown.",
  no_slots_title: "No common slot", no_slots_text: "Widen the period or time range, or shorten the meeting.",
  slots_found: "{n} slot(s) where all {m} members are available.", free_for_all: "{d} free for everyone",
  create_meeting: "Create meeting", meeting_default: "Group meeting", add_all_agendas: "Add to everyone's calendar",
  free_window: "free window {a} – {b}", start_with_duration: "Start ({d})",
  meeting_must_fit: "The meeting must fit within the free window.", will_be_added: "will be added to everyone's calendar.",
  meeting_created: "Meeting added to the calendars of all {n} members 📅",
  subject: "Subject", subject_default: "General", drop_here: "Drop your files here or click", uploading: "Uploading…",
  files_hint: "Lectures, data, drafts — 25 MB max", files_shared: "{n} file(s) shared", all_n: "All ({n})",
  no_match: "No file matches", no_files: "No shared file yet",
  no_files_text: "Drop the instructions, data or study notes so the whole group can access them.", download: "Download",
  project_sub: "{type} · due {date} · {left}", deadline_passed: "deadline passed",
  schedule_title: "Schedule tracking", schedule_gap: "pts vs. plan", days_left: "{n} day(s) left",
  real_progress: "Actual progress", expected_progress: "Where you should be",
  equity_title: "Fairness of the split (hours)", chart_assigned: "Assigned", chart_done: "Done",
  all_good: "All good: balanced split and plan on track 👏",
  alert_late: "{count} late task(s): {titles}", alert_unassigned: "{count} task(s) without an owner",
  alert_overloaded: "{name} carries {hours} h, well above average ({avg} h)",
  alert_underloaded: "{name} only has {hours} h assigned (average {avg} h)",
  alert_behind: "{points} points behind the planned schedule",
  status_soleil: "On track", status_nuageux: "At risk", status_pluie: "Behind",
  status_todo: "To do", status_doing: "In progress", status_done: "Done",
  late_prefix: "Late · ", before_prefix: "Before ", move_back: "Move back", move_forward: "Move forward", empty_col: "Empty",
  task_done_toast: "Nice, one task less ✅", task_reassigned: "Task reassigned: sessions rescheduled in the calendar",
  project_deleted: "Project deleted", delete_project_q: "Delete this project?",
  delete_project_text: "Tasks and the work sessions added to calendars will be deleted.",
  settings_sub: "Your account, appearance and app language.", profile: "Profile",
  appearance: "Appearance", appearance_sub: "Choose the app's visual style (saved on this device).",
  appearance_current: "Appearance: {name}",
  language: "Language", language_sub: "Interface language (saved on this device).",
  security: "Security", change_password: "Change password",
  current_password: "Current password", new_password: "New password", confirm_password: "Confirm new password",
  passwords_mismatch: "Passwords don't match", password_too_short: "At least 6 characters",
  password_changed: "Password updated ✅", update_password: "Update",
  session: "Session", logout_sub: "You can log back in at any time.",
  theme_nuit: "River Night", theme_nuit_desc: "Dark, cyan accents",
  theme_lagune: "Lagoon", theme_lagune_desc: "Light, blue → teal",
  theme_estuaire: "Estuary", theme_estuaire_desc: "Navy & sand, editorial",
  theme_foret: "Forest & River", theme_foret_desc: "Pine green, calm",
  theme_glacier: "Glacier", theme_glacier_desc: "Very light, minimal",
  err_not_auth: "Not authenticated", err_username_taken: "This username is already taken", err_bad_credentials: "Wrong username or password",
  err_event_not_found: "Event not found", err_end_before_start: "End must be after start",
  err_ics_too_big: "File too large (5 MB max)", err_ics_invalid: "Unreadable .ics file",
  err_not_member: "You are not a member of this group", err_bad_code: "Invalid invite code",
  err_deadline_past: "The deadline must be in the future", err_assignee_outside: "A task is assigned to someone outside the group",
  err_project_not_found: "Project not found", err_task_not_found: "Task not found", err_file_not_found: "File not found",
  err_file_missing: "File missing on the server", err_file_too_big: "File too large (25 MB max)",
  err_bad_password: "Current password is incorrect", err_generic: "Something went wrong",
};

const es: Dict = {
  app_tagline: "Copiloto de proyectos en grupo",
  nav_dashboard: "Panel", nav_agenda: "Mi agenda", nav_groups: "Mis grupos", nav_settings: "Ajustes",
  sidebar_groups: "Grupos", logout: "Cerrar sesión",
  cancel: "Cancelar", save: "Guardar", close: "Cerrar", delete: "Eliminar", edit: "Editar", create: "Crear",
  join: "Unirse", search_ph: "Buscar…", search_btn: "Buscar", nobody: "— Nadie —", optional: "Opcional",
  members_n: "{n} miembro(s)", unit_b: "B", unit_kb: "KB", unit_mb: "MB",
  login_hero_title: "Donde confluyen tus proyectos en grupo.",
  login_hero_sub: "Planificación automática, reparto equitativo, reuniones en un clic.",
  feat_plan_title: "Planificación inversa automática", feat_plan_text: "Indica la fecha de entrega: las etapas se crean y se reparten de forma justa.",
  feat_slots_title: "Huecos comunes", feat_slots_text: "Encuentra en un clic cuándo está libre todo el grupo.",
  feat_files_title: "Archivos compartidos", feat_files_text: "Apuntes, datos y borradores ordenados por asignatura.",
  feat_health_title: "Equidad y seguimiento del plan", feat_health_text: "¿Quién hace qué y vais a tiempo?",
  login_welcome: "Bienvenido de nuevo 👋", register_title: "Crear una cuenta",
  login_sub: "Inicia sesión para volver a tus grupos.", register_sub: "Unos segundos y listo.",
  display_name: "Nombre visible", username: "Nombre de usuario", password: "Contraseña",
  login_btn: "Iniciar sesión", register_btn: "Crear mi cuenta",
  no_account: "¿Aún no tienes cuenta? ", have_account: "¿Ya registrado? ", signup: "Registrarse", demo_accounts: "Cuentas de demostración",
  hello_day: "Hola {name} 👋", hello_evening: "Buenas noches {name} 👋",
  stat_courses: "clases en 7 días", stat_work: "h de trabajo de proyecto planificadas", stat_meetings: "reuniones próximas", stat_groups: "grupos",
  today: "Hoy", agenda_link: "Agenda →", today_empty: "Nada más por hoy. Aprovecha 🌿",
  upcoming_title: "Próximas sesiones de trabajo y reuniones", upcoming_empty: "Nada previsto esta semana.",
  no_group_title: "Todavía sin grupo", no_group_link: "Crear o unirse a un grupo", until: "hasta las {time}",
  agenda_sub: "Tus clases, actividades, reuniones y las sesiones de trabajo planificadas por tus grupos.",
  import_ics: "Importar mi horario (.ics)", new_event: "Nuevo evento", edit_event: "Editar evento",
  imported_n: "{n} clase(s) importada(s)", skipped_n: " · {n} ya presente(s)",
  event_saved: "Evento guardado", event_deleted: "Evento eliminado",
  task_session_note: "Sesión de trabajo añadida automáticamente por la planificación inversa.",
  see_group: "Ver el grupo", see_group_arrow: "Ver el grupo →",
  title: "Título", title_ph: "Deporte, trabajo, repaso…", date: "Fecha", start: "Inicio", end: "Fin", type: "Tipo", location: "Lugar",
  kind_cours: "Clase", kind_perso: "Personal", kind_reunion: "Reunión", kind_tache: "Trabajo de proyecto",
  groups_sub: "Un grupo por proyecto o por equipo de prácticas.", create_group: "Crear un grupo",
  group_name_ph: "Proyecto de Econometría — Grupo 7", join_with_code: "Unirse con un código",
  group_created: "Grupo creado — código de invitación: {code}", welcome_group: "Bienvenido a «{name}»",
  no_groups_title: "Todavía no hay grupos", no_groups_text: "Crea un grupo y comparte su código con tus compañeros.",
  members_code: "{n} miembro(s) · código", invite_code: "Código de invitación", code_copied: "Código copiado", code_is: "Código: {code}",
  group_not_found: "Grupo no encontrado",
  tab_projects: "Proyectos", tab_planner: "Planificación auto", tab_slots: "Huecos comunes", tab_files: "Archivos",
  tasks_count: "{done}/{total} tareas", due_on: "Entrega {date}", d_minus: "D-{n}", due_today: "hoy", overdue: "vencido",
  no_projects_title: "Ningún proyecto planificado",
  no_projects_text: "Indica la fecha de entrega: Confluence divide el trabajo y lo reparte de forma justa.",
  create_plan: "Crear una planificación",
  type_rapport: "Informe", type_oral: "Oral", type_code: "Código", type_mixte: "Mixto",
  desc_rapport: "Trabajo escrito, memoria", desc_oral: "Exposición, defensa", desc_code: "Proyecto informático", desc_mixte: "Informe + código + oral",
  planner_title: "Nueva planificación inversa",
  planner_sub: "Confluence divide el proyecto en etapas, las reparte entre los {n} miembros según su carga y reserva sesiones de trabajo en sus huecos libres.",
  project_name: "Nombre del proyecto", project_name_ph: "Informe de econometría", deliverable_type: "Tipo de entrega",
  due_date: "Fecha de entrega", due_time: "Hora límite", total_hours: "Carga total (h)", auto: "Auto",
  generate: "Generar la planificación",
  plan_summary: "{n} tareas · {h} h · entrega el {date} — ajusta los responsables y confirma.",
  regenerate: "Regenerar", load_per_member: "Carga por miembro", load_live: "Se actualiza en directo al reasignar.",
  validate_plan: "Confirmar la planificación", validate_note: "Las sesiones de trabajo se añadirán a las agendas.",
  plan_validated: "Planificación confirmada: las sesiones están en la agenda de cada uno 🎉",
  responsible_of: "Responsable de {title}", responsible: "Responsable",
  find_slot: "Buscar un hueco", slots_sub: "Cruza las agendas (clases, personal, reuniones, sesiones de trabajo) de todos los miembros.",
  from: "Del", to: "Al", meeting_duration: "Duración de la reunión", not_before: "No antes de", not_after: "No después de",
  slots_intro_title: "Se acabaron las encuestas interminables",
  slots_intro_text: "Lanza una búsqueda: solo se muestran los huecos en los que todos están libres.",
  no_slots_title: "Ningún hueco común", no_slots_text: "Amplía el periodo o la franja horaria, o reduce la duración.",
  slots_found: "{n} hueco(s) en los que los {m} miembros están disponibles.", free_for_all: "{d} libres para todos",
  create_meeting: "Crear la reunión", meeting_default: "Reunión de grupo", add_all_agendas: "Añadir a todas las agendas",
  free_window: "hueco libre {a} – {b}", start_with_duration: "Inicio ({d})",
  meeting_must_fit: "La reunión debe caber en el hueco libre.", will_be_added: "se añadirá a la agenda de cada uno.",
  meeting_created: "Reunión añadida a la agenda de los {n} miembros 📅",
  subject: "Asignatura", subject_default: "General", drop_here: "Arrastra tus archivos aquí o haz clic", uploading: "Subiendo…",
  files_hint: "Apuntes, datos, borradores — 25 MB máx.", files_shared: "{n} archivo(s) compartido(s)", all_n: "Todo ({n})",
  no_match: "Ningún archivo coincide", no_files: "Ningún archivo compartido",
  no_files_text: "Sube las consignas, los datos o tus apuntes para que todo el grupo tenga acceso.", download: "Descargar",
  project_sub: "{type} · entrega el {date} · {left}", deadline_passed: "plazo vencido",
  schedule_title: "Seguimiento del plan", schedule_gap: "pts respecto al plan", days_left: "{n} día(s) restantes",
  real_progress: "Avance real", expected_progress: "Dónde deberíais estar",
  equity_title: "Equidad del reparto (horas)", chart_assigned: "Asignadas", chart_done: "Hechas",
  all_good: "Todo en orden: reparto equilibrado y planificación cumplida 👏",
  alert_late: "{count} tarea(s) con retraso: {titles}", alert_unassigned: "{count} tarea(s) sin responsable",
  alert_overloaded: "{name} lleva {hours} h, muy por encima de la media ({avg} h)",
  alert_underloaded: "{name} solo tiene {hours} h asignadas (media {avg} h)",
  alert_behind: "{points} puntos de retraso respecto a la planificación teórica",
  status_soleil: "A tiempo", status_nuageux: "En riesgo", status_pluie: "Con retraso",
  status_todo: "Por hacer", status_doing: "En curso", status_done: "Terminado",
  late_prefix: "Con retraso · ", before_prefix: "Antes del ", move_back: "Retroceder", move_forward: "Avanzar", empty_col: "Vacío",
  task_done_toast: "¡Bien, una tarea menos! ✅", task_reassigned: "Tarea reasignada: sesiones reprogramadas en la agenda",
  project_deleted: "Proyecto eliminado", delete_project_q: "¿Eliminar el proyecto?",
  delete_project_text: "Se eliminarán las tareas y las sesiones de trabajo añadidas a las agendas.",
  settings_sub: "Tu cuenta, la apariencia y el idioma de la aplicación.", profile: "Perfil",
  appearance: "Apariencia", appearance_sub: "Elige el estilo visual de la aplicación (guardado en este dispositivo).",
  appearance_current: "Apariencia: {name}",
  language: "Idioma", language_sub: "Idioma de la interfaz (guardado en este dispositivo).",
  security: "Seguridad", change_password: "Cambiar la contraseña",
  current_password: "Contraseña actual", new_password: "Nueva contraseña", confirm_password: "Confirmar la nueva contraseña",
  passwords_mismatch: "Las contraseñas no coinciden", password_too_short: "Mínimo 6 caracteres",
  password_changed: "Contraseña cambiada ✅", update_password: "Actualizar",
  session: "Sesión", logout_sub: "Podrás volver a conectarte en cualquier momento.",
  theme_nuit: "Noche fluvial", theme_nuit_desc: "Oscuro, acentos cian",
  theme_lagune: "Laguna", theme_lagune_desc: "Claro, azul → verde azulado",
  theme_estuaire: "Estuario", theme_estuaire_desc: "Marino y arena, editorial",
  theme_foret: "Bosque y río", theme_foret_desc: "Verde abeto, tranquilo",
  theme_glacier: "Glaciar", theme_glacier_desc: "Muy claro, minimalista",
  err_not_auth: "No autenticado", err_username_taken: "Este nombre de usuario ya existe", err_bad_credentials: "Usuario o contraseña incorrectos",
  err_event_not_found: "Evento no encontrado", err_end_before_start: "El fin debe ser posterior al inicio",
  err_ics_too_big: "Archivo demasiado grande (5 MB máx.)", err_ics_invalid: "Archivo .ics ilegible",
  err_not_member: "No eres miembro de este grupo", err_bad_code: "Código de invitación no válido",
  err_deadline_past: "La fecha límite debe ser futura", err_assignee_outside: "Una tarea está asignada a alguien ajeno al grupo",
  err_project_not_found: "Proyecto no encontrado", err_task_not_found: "Tarea no encontrada", err_file_not_found: "Archivo no encontrado",
  err_file_missing: "Archivo ausente del servidor", err_file_too_big: "Archivo demasiado grande (25 MB máx.)",
  err_bad_password: "La contraseña actual es incorrecta", err_generic: "Se ha producido un error",
};

// Messages renvoyés par l'API (en français) -> clé de traduction
const SERVER_ERRORS: Record<string, Key> = {
  "Non authentifié": "err_not_auth", "Ce nom d'utilisateur est déjà pris": "err_username_taken",
  "Identifiants incorrects": "err_bad_credentials", "Événement introuvable": "err_event_not_found",
  "end doit être après start": "err_end_before_start", "Fichier trop volumineux (5 Mo max)": "err_ics_too_big",
  "Fichier .ics illisible": "err_ics_invalid", "Groupe introuvable": "group_not_found",
  "Vous n'êtes pas membre de ce groupe": "err_not_member", "Code d'invitation invalide": "err_bad_code",
  "La deadline doit être dans le futur": "err_deadline_past", "Une tâche est assignée à un non-membre du groupe": "err_assignee_outside",
  "Projet introuvable": "err_project_not_found", "Tâche introuvable": "err_task_not_found", "Assigné hors du groupe": "err_assignee_outside",
  "Fichier introuvable": "err_file_not_found", "Fichier absent du serveur": "err_file_missing",
  "Fichier trop volumineux (25 Mo max)": "err_file_too_big", "Mot de passe actuel incorrect": "err_bad_password",
};

export type Lang = "fr" | "en" | "es";
export const LANGS: { id: Lang; label: string; flag: string; locale: string }[] = [
  { id: "fr", label: "Français", flag: "🇫🇷", locale: "fr-FR" },
  { id: "en", label: "English", flag: "🇬🇧", locale: "en-GB" },
  { id: "es", label: "Español", flag: "🇪🇸", locale: "es-ES" },
];
const DICTS: Record<Lang, Dict> = { fr, en, es };
const KEY = "confluence_lang";

type TFn = (key: Key, params?: Record<string, string | number>) => string;
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: TFn; tErr: (e: unknown) => string } | null>(null);

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY) as Lang | null;
    if (saved && saved in DICTS) return saved;
  } catch { /* navigation privée */ }
  return "fr";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);
  setDateLocale(LANGS.find((l) => l.id === lang)!.locale);
  document.documentElement.lang = lang;

  const t: TFn = (key, params) => {
    let s = DICTS[lang][key] ?? fr[key] ?? key;
    if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
  const tErr = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    const k = SERVER_ERRORS[msg];
    return k ? t(k) : msg || t("err_generic");
  };
  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(KEY, l); } catch { /* idem */ }
  };
  // key={lang} : remonte l'arbre pour que toutes les dates/textes se recalculent
  return <Ctx.Provider value={{ lang, setLang, t, tErr }}><Fragment key={lang}>{children}</Fragment></Ctx.Provider>;
}

export function useI18n() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useI18n hors de I18nProvider");
  return ctx;
}
