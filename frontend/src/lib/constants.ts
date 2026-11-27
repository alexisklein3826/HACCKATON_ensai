import type { EventKind, ProjectType, TaskStatus } from "../api";
import type { Key } from "../i18n";

export const KIND: Record<EventKind, { label: Key; color: string; bg: string }> = {
  cours: { label: "kind_cours", color: "#3b82f6", bg: "#dbeafe" },
  perso: { label: "kind_perso", color: "#64748b", bg: "#e2e8f0" },
  reunion: { label: "kind_reunion", color: "#ec4899", bg: "#fce7f3" },
  tache: { label: "kind_tache", color: "#f59e0b", bg: "#fef3c7" },
};

export const PROJECT_TYPES: Record<ProjectType, { label: Key; emoji: string; desc: Key }> = {
  rapport: { label: "type_rapport", emoji: "📄", desc: "desc_rapport" },
  oral: { label: "type_oral", emoji: "🎤", desc: "desc_oral" },
  code: { label: "type_code", emoji: "💻", desc: "desc_code" },
  mixte: { label: "type_mixte", emoji: "🧩", desc: "desc_mixte" },
};

export const STATUS: Record<TaskStatus, { label: Key; dot: string }> = {
  todo: { label: "status_todo", dot: "bg-slate-400" },
  doing: { label: "status_doing", dot: "bg-amber-500" },
  done: { label: "status_done", dot: "bg-emerald-500" },
};

// Statut de planning (clés = champ `weather` de l'API)
export const SCHEDULE_STATUS = {
  soleil: { dot: "bg-emerald-500", label: "status_soleil", tone: "text-emerald-700 bg-emerald-50 ring-emerald-200", text: "text-emerald-600" },
  nuageux: { dot: "bg-amber-500", label: "status_nuageux", tone: "text-amber-700 bg-amber-50 ring-amber-200", text: "text-amber-600" },
  pluie: { dot: "bg-rose-500", label: "status_pluie", tone: "text-rose-700 bg-rose-50 ring-rose-200", text: "text-rose-600" },
} as const satisfies Record<string, { dot: string; label: Key; tone: string; text: string }>;

// Travail personnel
export const PERSO = { color: "#10b981", bg: "#d1fae5" }; // badge « Perso », distinct de Cours / Travail projet
export const PRIORITY: Record<"low" | "medium" | "high", { label: Key; cls: string; rank: number }> = {
  high: { label: "prio_high", cls: "bg-rose-50 text-rose-700 ring-rose-200", rank: 0 },
  medium: { label: "prio_medium", cls: "bg-amber-50 text-amber-700 ring-amber-200", rank: 1 },
  low: { label: "prio_low", cls: "bg-slate-100 text-slate-600 ring-slate-200", rank: 2 },
};
export const SUBJECT_PRESETS = ["Statistique", "Probabilités", "Maths", "Python", "Optimisation", "Bases de données",
  "Économie", "Anglais", "Révisions", "Administratif"];
