// L'API échange des dates ISO sans fuseau = heure locale.
// Affichage : jour/mois/année (dd/mm/yyyy) dans toutes les langues.
const pad = (n: number) => String(n).padStart(2, "0");

let LOCALE = "fr-FR";
export const setDateLocale = (l: string) => { LOCALE = l; };

export function toLocalISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
}
export const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toTimeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const fromInputs = (date: string, time: string) => new Date(`${date}T${time || "00:00"}:00`);

export const addDays = (d: Date, n: number) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
export const addMinutes = (d: Date, n: number) => new Date(d.getTime() + n * 60_000);
export const startOfDay = (d: Date) => { const r = new Date(d); r.setHours(0, 0, 0, 0); return r; };

/** 27/11/2026 */
export const fmtDate = (s: string | Date) => {
  const d = new Date(s);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
export const fmtTime = (s: string | Date) => new Date(s).toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
/** ven. 27/11/2026 */
export const fmtDay = (s: string | Date) => `${new Date(s).toLocaleDateString(LOCALE, { weekday: "short" })} ${fmtDate(s)}`;
/** vendredi 27/11/2026 */
export const fmtDayLong = (s: string | Date) => `${new Date(s).toLocaleDateString(LOCALE, { weekday: "long" })} ${fmtDate(s)}`;
export const fmtDateTime = (s: string | Date) => `${fmtDay(s)} · ${fmtTime(s)}`;
export const fmtDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return h ? (m ? `${h} h ${pad(m)}` : `${h} h`) : `${m} min`;
};
export const minutesBetween = (a: string | Date, b: string | Date) =>
  (new Date(b).getTime() - new Date(a).getTime()) / 60_000;

export function daysUntil(s: string): number {
  return Math.ceil((new Date(s).getTime() - Date.now()) / 86_400_000);
}
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "1h30", "1 h 30", "90", "90min", "45 min", "1.5h", "1:30" -> minutes (null si invalide) */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d+(?:\.\d+)?)h(\d{1,2})?(?:min|m)?$/))) return Math.round(parseFloat(m[1]) * 60 + (m[2] ? +m[2] : 0));
  if ((m = s.match(/^(\d+):(\d{2})$/))) return +m[1] * 60 + +m[2];
  if ((m = s.match(/^(\d+)(?:min|mn|m)?$/))) return +m[1];
  return null;
}
/** 90 -> "1h30", 45 -> "45 min", 120 -> "2h" */
export const fmtMinutes = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? pad(m) : ""}` : `${m} min`;
};
/** lundi 00:00 de la semaine courante */
export const startOfWeek = (d = new Date()) => { const r = startOfDay(d); r.setDate(r.getDate() - ((r.getDay() + 6) % 7)); return r; };

/** Heures arrondies à la demi-heure : 7.9 → « 8 h », 2.6 → « 2 h 30 », 0.4 → « 30 min » */
export const fmtH = (hours: number) => {
  const half = Math.round(hours * 2) / 2;
  if (half <= 0) return "0 h";
  const h = Math.floor(half);
  if (!h) return "30 min";
  return half % 1 ? `${h} h 30` : `${h} h`;
};
