import type { EventKind, ProjectType, TaskStatus } from "../api";

export const KIND: Record<EventKind, { label: string; color: string; bg: string }> = {
  cours: { label: "Cours", color: "#3b82f6", bg: "#dbeafe" },
  perso: { label: "Perso", color: "#64748b", bg: "#e2e8f0" },
  reunion: { label: "Réunion", color: "#ec4899", bg: "#fce7f3" },
  tache: { label: "Travail projet", color: "#f59e0b", bg: "#fef3c7" },
};

export const PROJECT_TYPES: Record<ProjectType, { label: string; emoji: string; desc: string }> = {
  rapport: { label: "Rapport", emoji: "📄", desc: "Dossier écrit, mémoire" },
  oral: { label: "Oral", emoji: "🎤", desc: "Exposé, soutenance" },
  code: { label: "Code", emoji: "💻", desc: "Projet informatique" },
  mixte: { label: "Mixte", emoji: "🧩", desc: "Rapport + code + oral" },
};

export const STATUS: Record<TaskStatus, { label: string; dot: string }> = {
  todo: { label: "À faire", dot: "bg-slate-400" },
  doing: { label: "En cours", dot: "bg-amber-500" },
  done: { label: "Terminé", dot: "bg-emerald-500" },
};

export const WEATHER = {
  soleil: { emoji: "☀️", label: "Dans les temps", tone: "text-emerald-700 bg-emerald-50 ring-emerald-200" },
  nuageux: { emoji: "⛅", label: "Léger retard", tone: "text-amber-700 bg-amber-50 ring-amber-200" },
  pluie: { emoji: "🌧️", label: "En retard", tone: "text-rose-700 bg-rose-50 ring-rose-200" },
} as const;
