// Affichage des créneaux : couleur par matière + badge de type (CM, TD, TP, Devoirs, Groupe, Réunion, Info)
import type { CalEvent, SlotType } from "../api";
import type { Key } from "../i18n";

const CM = "#3b82f6"; // cours magistraux : bleu
const TDTP = "#8b5cf6"; // TD et TP : violet

export const SLOT: Record<SlotType, { badge: Key; long: Key; fallback: string }> = {
  // 2 couleurs de cours : CM d’un côté, TD/TP de l’autre (le badge précise TD ou TP)
  cm: { badge: "slot_cm", long: "slot_cm_long", fallback: CM },
  td: { badge: "slot_td", long: "slot_td_long", fallback: TDTP },
  tp: { badge: "slot_tp", long: "slot_tp_long", fallback: TDTP },
  perso: { badge: "slot_perso", long: "slot_perso_long", fallback: "#10b981" },
  sport: { badge: "slot_sport", long: "slot_sport_long", fallback: "#f97316" },
  groupe: { badge: "slot_groupe", long: "slot_groupe_long", fallback: "#eab308" },
  reunion: { badge: "slot_reunion", long: "slot_reunion_long", fallback: "#ec4899" },
  autre: { badge: "slot_autre", long: "slot_autre_long", fallback: "#94a3b8" },
  revision: { badge: "slot_revision", long: "slot_revision_long", fallback: "#14b8a6" }, // sarcelle : séances de révision d'un examen
};

/** Types proposés dans le formulaire de création */
export const CREATABLE: SlotType[] = ["cm", "td", "tp", "perso", "sport", "groupe", "reunion"];

/** Filtres de la barre au-dessus du calendrier */
export const FILTERS: { id: string; label: Key; types: SlotType[] | null }[] = [
  { id: "all", label: "filter_all_types", types: null },
  { id: "cm", label: "slot_cm", types: ["cm"] },
  { id: "tdtp", label: "filter_tdtp", types: ["td", "tp"] },
  { id: "perso", label: "filter_perso", types: ["perso", "revision"] },
  { id: "sport", label: "slot_sport", types: ["sport"] },
  { id: "groupe", label: "slot_groupe_long", types: ["groupe"] },
  { id: "reunion", label: "filter_reunions", types: ["reunion"] },
];


const KIND_TO_SLOT: Record<CalEvent["kind"], SlotType> = { cours: "td", perso: "perso", tache: "groupe", reunion: "reunion" };

export const slotOf = (e: CalEvent): SlotType => e.slot_type ?? KIND_TO_SLOT[e.kind];
/** Couleur d'affichage : une couleur par type de créneau (tous les cours en bleu) */
export const colorOf = (e: CalEvent): string => SLOT[slotOf(e)].fallback;
/** Libellé court à afficher dans la grille : la matière pour un cours importé, sinon le titre */
export const labelOf = (e: CalEvent): string =>
  (e.subject && e.slot_type && ["cm", "td", "tp"].includes(e.slot_type) ? e.subject : e.title);

const VOWELS = /[aeiouyàâäéèêëîïôöûü]+$/i;
/** Abrège les mots longs (après le premier) d'un libellé trop long : « Questions macroéc. contemp. » */
export function abbreviate(s: string, max = 24): string {
  if (s.length <= max) return s;
  return s.split(" ").map((w, i) => (i > 0 && w.length > 10 ? `${w.slice(0, 8).replace(VOWELS, "")}.` : w)).join(" ");
}

/** Libellé compact pour la grille (le titre complet reste dans l'infobulle et la fenêtre de détail) */
export function shortOf(e: CalEvent): string {
  const slot = slotOf(e);
  if (slot === "groupe" && e.title.includes(" · ")) return abbreviate(e.title.split(" · ")[0], 30); // sans le nom du projet
  if (slot === "revision") return abbreviate(e.subject ?? e.title.replace(/^[^·]*·\s*/, ""));
  return abbreviate(labelOf(e));
}
