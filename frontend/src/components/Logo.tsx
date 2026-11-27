import clsx from "clsx";
import { Check, Languages, Palette } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LANGS, useI18n, type Key } from "../i18n";
import { logoSvg, THEMES, useTheme, type Theme, type ThemeId } from "../theme";

export function Logo({ theme, className }: { theme?: Theme; className?: string }) {
  const { theme: current } = useTheme();
  return <span className={clsx("inline-block shrink-0 [&>svg]:h-full [&>svg]:w-full", className ?? "h-9 w-9")}
    dangerouslySetInnerHTML={{ __html: logoSvg(theme ?? current) }} />;
}

export const themeName = (id: ThemeId) => `theme_${id}` as Key;
export const themeDesc = (id: ThemeId) => `theme_${id}_desc` as Key;

/** Grille de choix de DA (page Paramètres) */
export function ThemeGrid() {
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {(Object.keys(THEMES) as ThemeId[]).map((id) => (
        <button key={id} onClick={() => setTheme(id)}
          className={clsx("flex items-center gap-3 rounded-xl border p-3 text-left transition",
            id === theme.id ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "border-slate-200 hover:border-slate-300 hover:bg-slate-100")}>
          <Logo theme={THEMES[id]} className="h-10 w-10" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-800">{t(themeName(id))}</span>
            <span className="block text-xs text-slate-500">{t(themeDesc(id))}</span>
          </span>
          {id === theme.id && <Check className="h-4 w-4 text-brand-600" />}
        </button>
      ))}
    </div>
  );
}

function Dropdown({ icon, label, children }: { icon: ReactNode; label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} title={label}
        className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-600 ring-1 ring-inset ring-slate-200 transition hover:bg-slate-100 hover:text-slate-900 sm:py-2 sm:ring-0">
        {icon}<span className="hidden sm:inline">{label}</span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-surface p-1.5 shadow-xl">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Sélecteurs compacts DA + langue (page de connexion) */
export function QuickPickers() {
  const { theme, setTheme } = useTheme();
  const { t, lang, setLang } = useI18n();
  const current = LANGS.find((l) => l.id === lang)!;
  return (
    <div className="flex gap-1">
      <Dropdown icon={<Languages className="h-4 w-4" />} label={`${current.flag} ${current.label}`}>
        {(close) => LANGS.map((l) => (
          <button key={l.id} onClick={() => { setLang(l.id); close(); }}
            className={clsx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-100", l.id === lang && "bg-brand-50 font-semibold")}>
            <span className="text-lg">{l.flag}</span><span className="flex-1 text-slate-800">{l.label}</span>
            {l.id === lang && <Check className="h-4 w-4 text-brand-600" />}
          </button>
        ))}
      </Dropdown>
      <Dropdown icon={<Palette className="h-4 w-4" />} label={t(themeName(theme.id))}>
        {(close) => (Object.keys(THEMES) as ThemeId[]).map((id) => (
          <button key={id} onClick={() => { setTheme(id); close(); }}
            className={clsx("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-100", id === theme.id && "bg-brand-50")}>
            <Logo theme={THEMES[id]} className="h-8 w-8" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-800">{t(themeName(id))}</span>
              <span className="block text-xs text-slate-500">{t(themeDesc(id))}</span>
            </span>
            {id === theme.id && <Check className="h-4 w-4 text-brand-600" />}
          </button>
        ))}
      </Dropdown>
    </div>
  );
}
