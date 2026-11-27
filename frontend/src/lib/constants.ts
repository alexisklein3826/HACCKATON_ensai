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

export const WEATHER = {
  soleil: { emoji: "☀️", label: "weather_soleil", tone: "text-emerald-700 bg-emerald-50 ring-emerald-200" },
  nuageux: { emoji: "⛅", label: "weather_nuageux", tone: "text-amber-700 bg-amber-50 ring-amber-200" },
  pluie: { emoji: "🌧️", label: "weather_pluie", tone: "text-rose-700 bg-rose-50 ring-rose-200" },
} as const satisfies Record<string, { emoji: string; label: Key; tone: string }>;
