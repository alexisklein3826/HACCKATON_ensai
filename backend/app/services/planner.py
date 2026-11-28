"""Rétroplanning automatique.

1. Un gabarit d'étapes par type de projet : chaque phase reçoit une fraction du
   temps restant avant la deadline, chaque tâche une fraction des heures totales.
2. Attribution gloutonne : dans chaque phase, les tâches (de la plus longue à la
   plus courte) vont au membre le moins chargé -> répartition équitable.
3. Placement (à la validation) : chaque tâche est découpée en sessions de travail
   posées dans les créneaux libres de son assigné, avant son échéance.
"""
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from typing import Callable, Optional

from app.services.prefs import Prefs
from app.services.slots import Interval, free_in_windows

# (phase, fraction du temps, [(tâche, fraction des heures)])
TEMPLATES: dict[str, dict] = {
    "rapport": {
        "hours": 30,
        "phases": [
            ("Cadrage", 0.10, [("Analyse du sujet & plan détaillé", 0.06), ("Répartition & outils (Overleaf, Drive)", 0.02)]),
            ("Recherche", 0.25, [("Recherche bibliographique", 0.10), ("Collecte & nettoyage des données", 0.12)]),
            ("Rédaction", 0.40, [("Rédaction : introduction & contexte", 0.09), ("Rédaction : méthodologie", 0.12),
                                 ("Rédaction : résultats & analyse", 0.16), ("Rédaction : conclusion", 0.05)]),
            ("Relecture", 0.15, [("Relecture croisée", 0.08), ("Corrections & harmonisation", 0.06)]),
            ("Rendu", 0.10, [("Mise en forme & bibliographie", 0.10), ("Vérification finale & dépôt", 0.04)]),
        ],
    },
    "oral": {
        "hours": 15,
        "phases": [
            ("Cadrage", 0.15, [("Définir le message & le plan", 0.10)]),
            ("Contenu", 0.40, [("Recherche & contenu partie 1", 0.15), ("Recherche & contenu partie 2", 0.15),
                               ("Recherche & contenu partie 3", 0.12)]),
            ("Slides", 0.25, [("Création des slides", 0.18), ("Graphiques & visuels", 0.10)]),
            ("Répétition", 0.20, [("Répétition générale chronométrée", 0.12), ("Préparation des questions du jury", 0.08)]),
        ],
    },
    "code": {
        "hours": 40,
        "phases": [
            ("Conception", 0.15, [("Spécifications & découpage", 0.06), ("Architecture & setup du dépôt", 0.06)]),
            ("Développement", 0.50, [("Développement module 1", 0.16), ("Développement module 2", 0.16),
                                      ("Développement module 3", 0.14)]),
            ("Tests", 0.20, [("Tests & correction de bugs", 0.14), ("Revue de code croisée", 0.08)]),
            ("Livraison", 0.15, [("Documentation & README", 0.06), ("Démo & livraison", 0.06)]),
        ],
    },
    "mixte": {
        "hours": 35,
        "phases": [
            ("Cadrage", 0.10, [("Analyse du sujet & plan", 0.06)]),
            ("Production", 0.45, [("Analyse des données", 0.16), ("Rédaction du rapport", 0.18), ("Code / scripts", 0.14)]),
            ("Finalisation", 0.25, [("Relecture croisée", 0.08), ("Slides de soutenance", 0.12)]),
            ("Soutenance", 0.20, [("Répétition", 0.08), ("Rendu final", 0.04)]),
        ],
    },
}


# Traductions des gabarits (le français est la langue source)
_TR: dict[str, dict[str, tuple[str, str]]] = {  # fr -> (en, es)
    "Cadrage": ("Scoping", "Planteamiento"), "Recherche": ("Research", "Investigación"),
    "Rédaction": ("Writing", "Redacción"), "Relecture": ("Review", "Revisión"), "Rendu": ("Submission", "Entrega"),
    "Contenu": ("Content", "Contenido"), "Slides": ("Slides", "Diapositivas"), "Répétition": ("Rehearsal", "Ensayo"),
    "Conception": ("Design", "Diseño"), "Développement": ("Development", "Desarrollo"), "Tests": ("Testing", "Pruebas"),
    "Livraison": ("Delivery", "Entrega"), "Production": ("Production", "Producción"),
    "Finalisation": ("Finalisation", "Finalización"), "Soutenance": ("Defence", "Defensa"),
    "Analyse du sujet & plan détaillé": ("Topic analysis & detailed outline", "Análisis del tema y plan detallado"),
    "Répartition & outils (Overleaf, Drive)": ("Task split & tools (Overleaf, Drive)", "Reparto y herramientas (Overleaf, Drive)"),
    "Recherche bibliographique": ("Literature review", "Búsqueda bibliográfica"),
    "Collecte & nettoyage des données": ("Data collection & cleaning", "Recogida y limpieza de datos"),
    "Rédaction : introduction & contexte": ("Writing: introduction & context", "Redacción: introducción y contexto"),
    "Rédaction : méthodologie": ("Writing: methodology", "Redacción: metodología"),
    "Rédaction : résultats & analyse": ("Writing: results & analysis", "Redacción: resultados y análisis"),
    "Rédaction : conclusion": ("Writing: conclusion", "Redacción: conclusión"),
    "Relecture croisée": ("Peer review", "Revisión cruzada"),
    "Corrections & harmonisation": ("Corrections & consistency", "Correcciones y armonización"),
    "Mise en forme & bibliographie": ("Formatting & bibliography", "Maquetación y bibliografía"),
    "Vérification finale & dépôt": ("Final check & submission", "Verificación final y entrega"),
    "Définir le message & le plan": ("Define key message & outline", "Definir el mensaje y el plan"),
    "Recherche & contenu partie 1": ("Research & content part 1", "Investigación y contenido parte 1"),
    "Recherche & contenu partie 2": ("Research & content part 2", "Investigación y contenido parte 2"),
    "Recherche & contenu partie 3": ("Research & content part 3", "Investigación y contenido parte 3"),
    "Création des slides": ("Build the slides", "Crear las diapositivas"),
    "Graphiques & visuels": ("Charts & visuals", "Gráficos y visuales"),
    "Répétition générale chronométrée": ("Timed full rehearsal", "Ensayo general cronometrado"),
    "Préparation des questions du jury": ("Prepare for jury questions", "Preparar las preguntas del jurado"),
    "Spécifications & découpage": ("Specs & breakdown", "Especificaciones y desglose"),
    "Architecture & setup du dépôt": ("Architecture & repo setup", "Arquitectura y configuración del repo"),
    "Développement module 1": ("Build module 1", "Desarrollo módulo 1"),
    "Développement module 2": ("Build module 2", "Desarrollo módulo 2"),
    "Développement module 3": ("Build module 3", "Desarrollo módulo 3"),
    "Tests & correction de bugs": ("Testing & bug fixing", "Pruebas y corrección de errores"),
    "Revue de code croisée": ("Peer code review", "Revisión de código cruzada"),
    "Documentation & README": ("Documentation & README", "Documentación y README"),
    "Démo & livraison": ("Demo & delivery", "Demo y entrega"),
    "Analyse du sujet & plan": ("Topic analysis & outline", "Análisis del tema y plan"),
    "Analyse des données": ("Data analysis", "Análisis de datos"),
    "Rédaction du rapport": ("Write the report", "Redacción del informe"),
    "Code / scripts": ("Code / scripts", "Código / scripts"),
    "Slides de soutenance": ("Defence slides", "Diapositivas de la defensa"),
    "Rendu final": ("Final submission", "Entrega final"),
}


def tr(text: str, lang: str) -> str:
    if lang == "fr" or text not in _TR:
        return text
    return _TR[text][0 if lang == "en" else 1]


@dataclass
class Planned:
    title: str
    phase: str
    est_hours: float
    assignee_id: int | None
    start: datetime
    due: datetime
    order: int


def _round_half(x: float) -> float:
    return max(0.5, round(x * 2) / 2)


def _floor_quarter(d: datetime) -> datetime:
    return d.replace(minute=d.minute - d.minute % 15, second=0, microsecond=0)


def _ceil_quarter(d: datetime) -> datetime:
    f = _floor_quarter(d)
    return f if f == d else f + timedelta(minutes=15)


def plan_project(
    member_ids: list[int],
    start: datetime,
    deadline: datetime,
    project_type: str,
    total_hours: float | None = None,
    initial_load: dict[int, float] | None = None,
    lang: str = "fr",
) -> list[Planned]:
    if deadline <= start:
        raise ValueError("La deadline doit être dans le futur")
    tpl = TEMPLATES[project_type]
    total = total_hours or tpl["hours"] * max(1, len(member_ids)) / 3
    hours_sum = sum(h for _, _, tasks in tpl["phases"] for _, h in tasks)
    time_sum = sum(f for _, f, _ in tpl["phases"])
    span = deadline - start
    load = {m: (initial_load or {}).get(m, 0.0) for m in member_ids}

    planned: list[Planned] = []
    cursor = start
    order = 0
    for i, (phase, tfrac, tasks) in enumerate(tpl["phases"]):
        phase_end = deadline if i == len(tpl["phases"]) - 1 else _floor_quarter(cursor + span * (tfrac / time_sum))
        for title, hfrac in sorted(tasks, key=lambda t: -t[1]):
            hours = _round_half(total * hfrac / hours_sum)
            assignee = None
            if member_ids:
                # le moins chargé ; à égalité, l'ordre de la liste des membres
                assignee = min(member_ids, key=lambda m: (load[m], member_ids.index(m)))
                load[assignee] += hours
            planned.append(Planned(tr(title, lang), tr(phase, lang), hours, assignee, cursor, phase_end, order))
            order += 1
        cursor = phase_end
    return planned


def compute_load(tasks: list, member_ids: list[int]) -> dict[int, float]:
    load = {m: 0.0 for m in member_ids}
    for t in tasks:
        if t.assignee_id in load:
            load[t.assignee_id] += t.est_hours
    return load


# Compétence principale de chaque tâche des gabarits (sert à la répartition selon les profils)
SKILL_OF = {
    "Analyse du sujet & plan détaillé": "redaction", "Répartition & outils (Overleaf, Drive)": "forme",
    "Recherche bibliographique": "biblio", "Collecte & nettoyage des données": "code",
    "Rédaction : introduction & contexte": "redaction", "Rédaction : méthodologie": "stats",
    "Rédaction : résultats & analyse": "stats", "Rédaction : conclusion": "redaction",
    "Relecture croisée": "redaction", "Corrections & harmonisation": "forme",
    "Mise en forme & bibliographie": "forme", "Vérification finale & dépôt": "forme",
    "Définir le message & le plan": "oral", "Recherche & contenu partie 1": "biblio",
    "Recherche & contenu partie 2": "biblio", "Recherche & contenu partie 3": "biblio",
    "Création des slides": "oral", "Graphiques & visuels": "forme", "Répétition générale chronométrée": "oral",
    "Préparation des questions du jury": "oral", "Spécifications & découpage": "code",
    "Architecture & setup du dépôt": "code", "Développement module 1": "code", "Développement module 2": "code",
    "Développement module 3": "code", "Tests & correction de bugs": "code", "Revue de code croisée": "code",
    "Documentation & README": "redaction", "Démo & livraison": "oral", "Analyse du sujet & plan": "redaction",
    "Analyse des données": "stats", "Rédaction du rapport": "redaction", "Code / scripts": "code",
    "Slides de soutenance": "oral", "Répétition": "oral", "Rendu final": "orga",
}
# Tâches de coordination -> compétence « organisation »
SKILL_OF.update({"Répartition & outils (Overleaf, Drive)": "orga", "Spécifications & découpage": "orga",
                 "Vérification finale & dépôt": "orga"})


def suggest_tasks(project_type: str, total_hours: float | None, members: int, lang: str = "fr") -> list[dict]:
    """Tâches du gabarit, proposées comme suggestions (sans responsable ni dates)."""
    tpl = TEMPLATES[project_type]
    total = total_hours or tpl["hours"] * max(1, members) / 3
    hours_sum = sum(h for _, _, tasks in tpl["phases"] for _, h in tasks)
    return [{"title": tr(title, lang), "phase": tr(phase, lang), "skill": SKILL_OF.get(title),
             "est_hours": _round_half(total * h / hours_sum)}
            for phase, _, tasks in tpl["phases"] for title, h in tasks]


@dataclass
class MemberCtx:
    id: int
    prefs: Prefs
    capacity: float = 6.0  # heures max par semaine pour ce projet
    wanted: set = field(default_factory=set)  # clés de tâches (id)
    avoided: set = field(default_factory=set)
    role: Optional[str] = None
    roles: set = field(default_factory=set)  # compétences que je veux porter sur ce projet
    avoid_skills: set = field(default_factory=set)  # compétences à éviter sur ce projet


def _affinity(m: MemberCtx, task: dict) -> tuple[float, list[dict], float]:
    """Facteur multiplicatif (< 1 = la tâche lui convient) + raisons lisibles par le front."""
    f, why = 1.0, []
    key, skill = task.get("key"), task.get("skill")
    if key is not None and key in m.wanted:
        f *= 0.6
        why.append({"k": "wanted"})
    if key is not None and key in m.avoided:
        f *= 1.6
    if skill:
        stars = int(m.prefs.skills.get(skill, 3))
        f *= 1 + (3 - stars) * 0.12
        if stars >= 4:
            why.append({"k": "stars", "skill": skill, "n": stars})
        if skill in m.prefs.likes:
            f *= 0.8
            why.append({"k": "likes", "skill": skill})
        if skill in m.prefs.avoids or skill in m.avoid_skills:
            f *= 1.4
        if m.role == skill or skill in m.roles:
            f *= 0.75
            why.append({"k": "role", "skill": skill})
    return min(1.3, max(0.8, f)), why, f  # borné (équité) + valeur brute pour départager


def assign_tasks(tasks: list[dict], members: list[MemberCtx], start: datetime, deadline: datetime,
                 buffer_days: int = 0) -> list[dict]:
    """Complète une liste de tâches saisies à la main.
    - responsable (tâches sans responsable, de la plus longue à la plus courte) : le membre qui minimise
      (charge + durée) / capacité hebdo × affinité (compétences, goûts, envies, rôle) ;
    - dates : les tâches sans échéance sont étalées dans l'ordre jusqu'à la deadline interne
      (deadline − marge), proportionnellement à leur durée."""
    tasks = [dict(t) for t in tasks]
    if members:
        load = {m.id: 0.0 for m in members}
        for t in tasks:
            if t.get("assignee_id") is None and t.get("members"):  # personnes choisies sans responsable
                t["assignee_id"], t["members"] = t["members"][0], t["members"][1:]
            people = [x for x in [t.get("assignee_id"), *(t.get("members") or [])] if x in load]
            for x in people:
                load[x] += t["est_hours"] / len(people)
        for i in sorted(range(len(tasks)), key=lambda i: -tasks[i]["est_hours"]):
            t = tasks[i]
            if t.get("assignee_id") is not None:
                continue
            scored = []
            for m in members:
                factor, why, raw = _affinity(m, t)
                scored.append(((load[m.id] + t["est_hours"]) / max(0.5, m.capacity) * factor, raw, m.id, why))
            _, _, best, why = min(scored, key=lambda x: (round(x[0], 6), x[1], x[2]))
            t["assignee_id"] = best
            t["reasons"] = why or [{"k": "load"}]
            load[best] += t["est_hours"]

    internal = max(start + timedelta(hours=1), deadline - timedelta(days=buffer_days))
    auto = [i for i, t in enumerate(tasks) if not t.get("due")]
    total = sum(tasks[i]["est_hours"] for i in auto) or 1.0
    cum, prev = 0.0, start
    for i, t in enumerate(tasks):
        if t.get("due"):
            t["due"] = min(t["due"], deadline)
            t["start"] = t.get("start") or start
            if t["start"] >= t["due"]:
                t["start"] = start
            continue
        cum += t["est_hours"]
        due = internal if i == auto[-1] else _floor_quarter(start + (internal - start) * (cum / total))
        t["start"], t["due"] = prev, max(due, prev + timedelta(minutes=15))
        prev = t["due"]
    return tasks


def place_sessions(
    est_hours: float,
    start: datetime,
    due: datetime,
    busy: list[Interval],
    max_chunk: timedelta = timedelta(hours=2),
    min_chunk: timedelta = timedelta(minutes=30),
    day_start_hour: int = 9,
    day_end_hour: int = 20,
    allowed: Optional[Callable[[date], list[Interval]]] = None,
    preferred: Optional[Callable[[date], list[Interval]]] = None,
    blocked: frozenset | set = frozenset(),
    weekly_cap: Optional[float] = None,
    week_hours: Optional[dict] = None,
    rank: Optional[Callable[[datetime], float]] = None,
    meals=None,
) -> list[Interval]:
    """Découpe est_hours en sessions de travail dans les créneaux libres de [start, due].
    Ordre des essais : créneaux préférés (1 session/jour puis complément), puis toutes les heures
    autorisées (éveil). Jours bloqués (absences) exclus, plafond d'heures par semaine respecté,
    et dans une journée on commence par le moment le plus favorable (chronotype)."""
    def base(d: date) -> list[Interval]:
        end = (datetime.combine(d + timedelta(days=1), time(0)) if day_end_hour >= 24
               else datetime.combine(d, time(day_end_hour)))
        return [(datetime.combine(d, time(day_start_hour)), end)]

    allowed_fn = allowed or base
    sources: list[Callable[[date], list[Interval]]] = []
    if preferred is not None:
        def pref_src(d: date) -> list[Interval]:
            return [(max(s, a0), min(e, a1)) for s, e in preferred(d) for a0, a1 in allowed_fn(d)
                    if min(e, a1) > max(s, a0)]
        sources.append(pref_src)
    sources.append(allowed_fn)

    days = []
    d = start.date()
    while d <= due.date():
        if d not in blocked:
            days.append(d)
        d += timedelta(days=1)

    week_used = dict(week_hours or {})
    remaining = timedelta(hours=est_hours)
    sessions: list[Interval] = []
    for src in sources:
        for one_per_day in (True, False):
            if remaining <= timedelta(0):
                break
            windows = [(max(s, start), min(e, due)) for day in days for s, e in src(day) if min(e, due) > max(s, start)]
            free = free_in_windows(busy + sessions, windows, min_chunk, meals=meals)
            free.sort(key=lambda w: (w[0].date(), rank(w[0]) if rank else 0, w[0]))
            used_days = {s.date() for s, _ in sessions} if one_per_day else set()
            for ws, we in free:
                if remaining <= timedelta(0):
                    break
                if one_per_day and ws.date() in used_days:
                    continue
                wk = ws.isocalendar()[:2]
                cursor = _ceil_quarter(ws)  # sessions calées sur des heures "rondes"
                while remaining > timedelta(0) and we - cursor >= min(min_chunk, remaining):
                    length = min(max_chunk, remaining, we - cursor)
                    if weekly_cap is not None:
                        left = timedelta(hours=weekly_cap - week_used.get(wk, 0.0))
                        if left < min(min_chunk, remaining):
                            break
                        length = min(length, left)
                    sessions.append((cursor, cursor + length))
                    remaining -= length
                    week_used[wk] = week_used.get(wk, 0.0) + length.total_seconds() / 3600
                    cursor += length + timedelta(minutes=15)
                    if one_per_day:
                        used_days.add(ws.date())
                        break
    return sorted(sessions)



def plan_revisions(hours: float, start: datetime, exam_date: datetime, busy: list[Interval], **prefs) -> list[Interval]:
    """Répétition espacée : 20 % des heures sur les premiers 40 % du temps, 30 % sur les 35 % suivants,
    50 % sur la dernière ligne droite. Jamais le jour de l'examen ; sessions de 1 h 30 max.
    Les heures non placées dans une phase sont reportées sur la suivante."""
    end = datetime.combine(exam_date.date(), time(0))  # la veille au soir au plus tard
    if end <= start or hours <= 0:
        return []
    span = end - start
    sessions: list[Interval] = []
    leftover = 0.0
    start = start + timedelta(minutes=-start.minute % 15)  # au quart d'heure
    span = end - start
    placed = 0.0
    for a, b, share in ((0.0, 0.4, 0.2), (0.4, 0.75, 0.3), (0.75, 1.0, 0.5)):
        # demi-heures entières (pas de séance de 6 min) ; la dernière phase prend tout le reste
        want = round((hours * share + leftover) * 2) / 2 if b < 1 else hours - placed
        got = place_sessions(want, start + span * a, start + span * b, busy + sessions,
                             max_chunk=timedelta(minutes=90), **prefs)
        got_h = sum((e - s).total_seconds() / 3600 for s, e in got)
        placed += got_h
        leftover = max(0.0, want - got_h)
        sessions += got
    return sorted(sessions)
