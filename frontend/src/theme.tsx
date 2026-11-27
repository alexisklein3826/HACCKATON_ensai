// Directions artistiques (DA) de Confluence. Les couleurs sont injectées en variables CSS
// (--slate-*, --brand-*, --surface, --onbrand) consommées par tailwind.config.js.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ThemeId = "nuit" | "lagune" | "estuaire" | "foret" | "glacier";

type Scale = [string, string, string, string, string, string, string, string, string, string]; // 50..900
export type Theme = {
  id: ThemeId; name: string; desc: string; dark: boolean;
  fontHead: string; fontBody: string;
  slate: Scale; brand: Scale; surface: string; onbrand: string;
  hero: string; // dégradé de la page de connexion
  logo: { bg: [string, string]; stroke: [string, string, string]; border?: string };
  chart: { light: string; strong: string; grid: string };
  // jauge « Suivi du planning » : dégradé de progression, objectif, états, piste, halo
  gauge: { from: string; to: string; text: string; target: string; ahead: string; behind: string; critical: string; track: string; glow: boolean };
};

const SLATE: Scale = ["#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#94a3b8", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a"];
const SKY: Scale = ["#f0f9ff", "#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0ea5e9", "#0284c7", "#0369a1", "#075985", "#0c4a6e"];

export const THEMES: Record<ThemeId, Theme> = {
  nuit: {
    id: "nuit", name: "Nuit fluviale", desc: "Sombre, accents cyan", dark: true,
    fontHead: "Sora", fontBody: "DM Sans",
    slate: ["#0b1220", "#131d30", "#1e293b", "#2b3a52", "#64748b", "#94a3b8", "#a9b6c8", "#cbd5e1", "#e2e8f0", "#f1f5f9"],
    brand: ["#0e3a52", "#104a66", "#155e75", "#0e7490", "#06b6d4", "#22d3ee", "#22d3ee", "#67e8f9", "#a5f3fc", "#cffafe"],
    surface: "#0f1a2c", onbrand: "#082f49",
    hero: "linear-gradient(135deg,#061a2e 0%,#0b2e47 50%,#0e4a63 100%)",
    logo: { bg: ["#0b1e33", "#0e3a52"], stroke: ["#67e8f9", "#22d3ee", "#0891b2"], border: "#155e75" },
    chart: { light: "#155e75", strong: "#22d3ee", grid: "#1e293b" },
    gauge: { from: "#0891b2", to: "#22d3ee", text: "#67e8f9", target: "#fbbf24", ahead: "#34d399", behind: "#fbbf24", critical: "#fb7185", track: "#1e293b", glow: true },
  },
  lagune: {
    id: "lagune", name: "Lagune", desc: "Clair, bleu → sarcelle", dark: false,
    fontHead: "Sora", fontBody: "DM Sans",
    slate: SLATE, brand: SKY, surface: "#ffffff", onbrand: "#ffffff",
    hero: "linear-gradient(135deg,#075985 0%,#0369a1 45%,#0d9488 100%)",
    logo: { bg: ["#0369a1", "#14b8a6"], stroke: ["#ffffff", "#ccfbf1", "#99f6e4"] },
    chart: { light: "#bae6fd", strong: "#0284c7", grid: "#e2e8f0" },
    gauge: { from: "#0369a1", to: "#14b8a6", text: "#0369a1", target: "#d97706", ahead: "#0d9488", behind: "#b45309", critical: "#e11d48", track: "#e2e8f0", glow: false },
  },
  estuaire: {
    id: "estuaire", name: "Estuaire", desc: "Marine & sable, éditorial", dark: false,
    fontHead: "Sora", fontBody: "DM Sans",
    slate: ["#faf8f4", "#f3efe7", "#e7e1d6", "#d6cdbd", "#a39a8a", "#6b6558", "#4f4a40", "#3a362e", "#1f2a3a", "#0c2340"],
    brand: ["#fbf1e3", "#f5e3c8", "#b8c6dc", "#c9954a", "#5a77a3", "#2f5080", "#0c2340", "#0c2340", "#0a1c33", "#071426"],
    surface: "#ffffff", onbrand: "#f5d0a0",
    hero: "linear-gradient(135deg,#071426 0%,#0c2340 55%,#1e3a5f 100%)",
    logo: { bg: ["#0c2340", "#1e3a5f"], stroke: ["#f5d0a0", "#e9b872", "#c9954a"] },
    chart: { light: "#e9d5b5", strong: "#0c2340", grid: "#e7e1d6" },
    gauge: { from: "#0c2340", to: "#5a77a3", text: "#0c2340", target: "#c9954a", ahead: "#2f7d6b", behind: "#a16207", critical: "#b91c1c", track: "#e7e1d6", glow: false },
  },
  foret: {
    id: "foret", name: "Forêt & rivière", desc: "Vert sapin, calme", dark: false,
    fontHead: "Sora", fontBody: "DM Sans",
    slate: ["#f6faf8", "#eef5f1", "#dcebe4", "#c3d8ce", "#94a3b8", "#64748b", "#475569", "#334155", "#1e3a32", "#052e24"],
    brand: ["#ecfdf5", "#d1fae5", "#a7f3d0", "#6ee7b7", "#34d399", "#10b981", "#047857", "#065f46", "#064e3b", "#022c22"],
    surface: "#ffffff", onbrand: "#ffffff",
    hero: "linear-gradient(135deg,#022c22 0%,#064e3b 50%,#0f766e 100%)",
    logo: { bg: ["#064e3b", "#0f766e"], stroke: ["#ffffff", "#a7f3d0", "#6ee7b7"] },
    chart: { light: "#a7f3d0", strong: "#047857", grid: "#dcebe4" },
    gauge: { from: "#065f46", to: "#34d399", text: "#047857", target: "#d97706", ahead: "#0e7490", behind: "#b45309", critical: "#dc2626", track: "#dcebe4", glow: false },
  },
  glacier: {
    id: "glacier", name: "Glacier", desc: "Très clair, minimaliste", dark: false,
    fontHead: "Sora", fontBody: "DM Sans",
    slate: ["#f8fbff", "#f0f6fc", "#e0f2fe", "#cfe3f3", "#94a3b8", "#64748b", "#475569", "#334155", "#1e293b", "#0c1a2b"],
    brand: ["#f0f9ff", "#e0f2fe", "#bae6fd", "#7dd3fc", "#38bdf8", "#0ea5e9", "#0ea5e9", "#0369a1", "#075985", "#0c4a6e"],
    surface: "#ffffff", onbrand: "#ffffff",
    hero: "linear-gradient(135deg,#0369a1 0%,#0ea5e9 60%,#7dd3fc 100%)",
    logo: { bg: ["#ffffff", "#f0f9ff"], stroke: ["#0369a1", "#0ea5e9", "#7dd3fc"], border: "#bae6fd" },
    chart: { light: "#bae6fd", strong: "#0ea5e9", grid: "#e0f2fe" },
    gauge: { from: "#0369a1", to: "#7dd3fc", text: "#0369a1", target: "#f59e0b", ahead: "#059669", behind: "#d97706", critical: "#e11d48", track: "#e0f2fe", glow: false },
  },
};

export const DEFAULT_THEME: ThemeId = "nuit";
const KEY = "confluence_da";
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

export function logoSvg(t: Theme): string {
  const [a, b] = t.logo.bg;
  const [s1, s2, s3] = t.logo.stroke;
  const border = t.logo.border ? ` stroke="${t.logo.border}" stroke-width="1.5"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><defs><linearGradient id="lg-${t.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x=".75" y=".75" width="46.5" height="46.5" rx="12.5" fill="url(#lg-${t.id})"${border}/><g fill="none" stroke-linecap="round"><path d="M36 12.5A14.5 14.5 0 1 0 36 35.5" stroke="${s1}" stroke-width="3.6"/><path d="M32.5 17.5A8.8 8.8 0 1 0 32.5 30.5" stroke="${s2}" stroke-width="3.2"/><path d="M29 21.8A3.6 3.6 0 1 0 29 26.2" stroke="${s3}" stroke-width="2.8"/></g></svg>`;
}

function apply(t: Theme) {
  const root = document.documentElement;
  t.slate.forEach((c, i) => root.style.setProperty(`--slate-${STEPS[i]}`, rgb(c)));
  t.brand.forEach((c, i) => root.style.setProperty(`--brand-${STEPS[i]}`, rgb(c)));
  root.style.setProperty("--surface", rgb(t.surface));
  root.style.setProperty("--onbrand", rgb(t.onbrand));
  root.style.setProperty("--hero", t.hero);
  root.style.setProperty("--font-head", `"${t.fontHead}", "Inter", system-ui, sans-serif`);
  root.style.setProperty("--font-body", `"${t.fontBody}", "Inter", system-ui, sans-serif`);
  root.dataset.da = t.id;
  root.dataset.mode = t.dark ? "dark" : "light";
  root.style.colorScheme = t.dark ? "dark" : "light";
  // favicon = logo de la DA
  let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
  if (!link) { link = document.createElement("link"); link.rel = "icon"; document.head.appendChild(link); }
  link.href = `data:image/svg+xml,${encodeURIComponent(logoSvg(t))}`;
}

const Ctx = createContext<{ theme: Theme; setTheme: (id: ThemeId) => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [id, setId] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(KEY) as ThemeId | null;
      return saved && saved in THEMES ? saved : DEFAULT_THEME;
    } catch { return DEFAULT_THEME; }
  });
  const theme = THEMES[id];
  useEffect(() => { apply(theme); }, [theme]);
  const setTheme = (next: ThemeId) => {
    setId(next);
    try { localStorage.setItem(KEY, next); } catch { /* navigation privée */ }
  };
  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export function useTheme() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme hors de ThemeProvider");
  return ctx;
}
