// Préférences de notification (par appareil)
export type NotifPrefs = {
  browser: boolean; // notifications système (navigateur / téléphone) quand l'onglet n'est pas au premier plan
  sound: boolean; // petit son à l'arrivée d'une notification
  allMessages: boolean; // aussi pour chaque nouveau message (sinon : mentions, réponses, épingles, salons)
};

const KEY = "cf_notif_prefs";
const DEFAULTS: NotifPrefs = { browser: false, sound: true, allMessages: false };

export function loadPrefs(): NotifPrefs {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return DEFAULTS; }
}

export function savePrefs(p: NotifPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* navigation privée */ }
  window.dispatchEvent(new Event("cf-notif-prefs"));
}

export const browserNotifSupported = () => typeof window !== "undefined" && "Notification" in window;

/** Petit « ding » discret (Web Audio, pas de fichier). */
export function ding() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.4);
    o.onended = () => ctx.close();
  } catch { /* audio indisponible */ }
}

/** « il y a 5 min », « 2 h », « hier »… */
export function timeAgo(iso: string, lang: string): string {
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" });
  const abs = Math.abs(diff);
  if (abs < 45) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}
