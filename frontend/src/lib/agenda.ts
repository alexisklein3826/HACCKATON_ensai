// Affichage des créneaux : couleur par matière + badge de type (CM, TD, TP, Devoirs, Groupe, Réunion, Info)
import type { CalEvent, SlotType } from "../api";
import type { Key } from "../i18n";

export const SLOT: Record<SlotType, { badge: Key; long: Key; fallback: string }> = {
  cm: { badge: "slot_cm", long: "slot_cm_long", fallback: "#3b82f6" },
  td: { badge: "slot_td", long: "slot_td_long", fallback: "#0ea5e9" },
  tp: { badge: "slot_tp", long: "slot_tp_long", fallback: "#6366f1" },
  perso: { badge: "slot_perso", long: "slot_perso_long", fallback: "#10b981" },
  groupe: { badge: "slot_groupe", long: "slot_groupe_long", fallback: "#f59e0b" },
  reunion: { badge: "slot_reunion", long: "slot_reunion_long", fallback: "#ec4899" },
  autre: { badge: "slot_autre", long: "slot_autre_long", fallback: "#94a3b8" },
};

/** Types proposés dans le formulaire de création */
export const CREATABLE: SlotType[] = ["cm", "td", "tp", "perso", "groupe", "reunion"];

/** Filtres de la barre au-dessus du calendrier */
export const FILTERS: { id: string; label: Key; types: SlotType[] | null }[] = [
  { id: "all", label: "filter_all_types", types: null },
  { id: "cm", label: "slot_cm", types: ["cm"] },
  { id: "tdtp", label: "filter_tdtp", types: ["td", "tp"] },
  { id: "perso", label: "filter_perso", types: ["perso"] },
  { id: "groupe", label: "slot_groupe_long", types: ["groupe"] },
  { id: "reunion", label: "filter_reunions", types: ["reunion"] },
];

/** Palette proposée dans le sélecteur de couleur (identique à celle du backend) */
export const PALETTE = ["#3b82f6", "#f97316", "#10b981", "#ec4899", "#8b5cf6", "#eab308", "#06b6d4", "#ef4444",
  "#84cc16", "#6366f1", "#14b8a6", "#f43f5e", "#a855f7", "#0ea5e9", "#d97706", "#22c55e"];

const KIND_TO_SLOT: Record<CalEvent["kind"], SlotType> = { cours: "td", perso: "perso", tache: "groupe", reunion: "reunion" };

export const slotOf = (e: CalEvent): SlotType => e.slot_type ?? KIND_TO_SLOT[e.kind];
export const colorOf = (e: CalEvent): string => e.color ?? SLOT[slotOf(e)].fallback;
/** Libellé court à afficher dans la grille : la matière pour un cours importé, sinon le titre */
export const labelOf = (e: CalEvent): string =>
  (e.subject && e.slot_type && ["cm", "td", "tp"].includes(e.slot_type) ? e.subject : e.title);
