"""Rétroplanning automatique.

1. Un gabarit d'étapes par type de projet : chaque phase reçoit une fraction du
   temps restant avant la deadline, chaque tâche une fraction des heures totales.
2. Attribution gloutonne : dans chaque phase, les tâches (de la plus longue à la
   plus courte) vont au membre le moins chargé -> répartition équitable.
3. Placement (à la validation) : chaque tâche est découpée en sessions de travail
   posées dans les créneaux libres de son assigné, avant son échéance.
"""
from dataclasses import dataclass
from datetime import datetime, timedelta

from app.services.slots import Interval, free_slots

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


def place_sessions(
    est_hours: float,
    start: datetime,
    due: datetime,
    busy: list[Interval],
    max_chunk: timedelta = timedelta(hours=2),
    min_chunk: timedelta = timedelta(minutes=30),
    day_start_hour: int = 9,
    day_end_hour: int = 20,
) -> list[Interval]:
    """Découpe est_hours en sessions dans les créneaux libres de [start, due].
    1er passage : au plus une session par jour (étale le travail) ;
    2e passage : complète si besoin dans les fenêtres restantes."""
    remaining = timedelta(hours=est_hours)
    sessions: list[Interval] = []
    for one_per_day in (True, False):
        if remaining <= timedelta(0):
            break
        windows = free_slots(busy + sessions, start, due, min_chunk, day_start_hour, day_end_hour)
        used_days = {s.date() for s, _ in sessions} if one_per_day else set()
        for ws, we in windows:
            if remaining <= timedelta(0):
                break
            if one_per_day and ws.date() in used_days:
                continue
            ws_cursor = _ceil_quarter(ws)  # sessions calées sur des heures "rondes"
            while remaining > timedelta(0) and we - ws_cursor >= min(min_chunk, remaining):
                length = min(max_chunk, remaining, we - ws_cursor)
                sessions.append((ws_cursor, ws_cursor + length))
                remaining -= length
                ws_cursor += length + timedelta(minutes=15)
                if one_per_day:
                    used_days.add(ws.date())
                    break
    return sorted(sessions)
