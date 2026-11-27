import type { Answer, Period, Profile, Reason, Skill } from "../api";
import type { Key } from "../i18n";

export const SKILLS: Skill[] = ["redaction", "stats", "biblio", "oral", "forme", "code", "orga"];
export const PERIODS: Period[] = ["matin", "aprem", "soir"];
export const DAYS = [0, 1, 2, 3, 4, 5, 6];

export const skillKey = (s: Skill) => `skill_${s}` as Key;
export const skillDescKey = (s: Skill) => `skill_${s}_desc` as Key;
export const FAMILIARITY_KEY: Record<string, Key> = { decouverte: "fam_decouverte", aise: "fam_aise", expert: "fam_expert" };
export const WORK_MODE_KEY: Record<string, Key> = { seul: "wm_seul", binome: "wm_binome", ensemble: "wm_ensemble" };
export const periodKey = (p: Period) => `period_${p}` as Key;
export const dayKey = (d: number) => `day_${d}` as Key;
export const FREQ_KEY: Record<string, Key> = { "2/sem": "freq_2sem", "1/sem": "freq_1sem", "1/2sem": "freq_12sem", demande: "freq_demande" };
export const MODE_KEY: Record<string, Key> = { presentiel: "mode_presentiel", visio: "mode_visio", indifferent: "mode_indifferent" };
export const TARGET_KEY: Record<string, Key> = { valider: "target_valider", bien: "target_bien", max: "target_max" };
/** Jours max sans réunion selon la fréquence voulue */
export const FREQ_DAYS: Record<string, number | null> = { "2/sem": 4, "1/sem": 8, "1/2sem": 15, demande: null };

export const defaultProfile = (): Profile => ({
  skills: Object.fromEntries(SKILLS.map((s) => [s, 3])) as Profile["skills"],
  likes: [], avoids: [],
  availability: DAYS.map((d) => (d < 5 ? ["aprem"] : [])) as Period[][],
  wake_week: "07:30", sleep_week: "23:30", wake_weekend: "09:30", sleep_weekend: "00:30",
  chronotype: "neutre", meeting_mode: "indifferent", meeting_freq: "1/sem", contact: "",
});

export const defaultAnswer = (): Answer => ({
  wanted_tasks: [], avoided_tasks: [], role: null, max_hours_week: 6, target: "bien", unavailable: [], buffer_days: 2,
  wanted_skills: [], avoid_skills: [], familiarity: "aise", work_mode: "binome", note: "",
});

/** « Pourquoi ? » d'une proposition de responsable */
export function reasonText(r: Reason, t: (k: Key, p?: Record<string, string | number>) => string): string {
  const skill = r.skill ? t(skillKey(r.skill)) : "";
  switch (r.k) {
    case "wanted": return t("why_wanted");
    case "stars": return t("why_stars", { skill, n: r.n ?? 0 });
    case "likes": return t("why_likes", { skill });
    case "role": return t("why_role", { skill });
    default: return t("why_load");
  }
}
