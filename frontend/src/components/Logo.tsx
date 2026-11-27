import clsx from "clsx";
import { Check, Palette } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { logoSvg, THEMES, useTheme, type Theme, type ThemeId } from "../theme";

export function Logo({ theme, className }: { theme?: Theme; className?: string }) {
  const { theme: current } = useTheme();
  return <span className={clsx("inline-block shrink-0 [&>svg]:h-full [&>svg]:w-full", className ?? "h-9 w-9")}
    dangerouslySetInnerHTML={{ __html: logoSvg(theme ?? current) }} />;
}

export function ThemePicker({ up = true, className }: { up?: boolean; className?: string }) {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={ref} className={clsx("relative", className)}>
      <button onClick={() => setOpen(!open)} title="Changer l'apparence"
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
        <Palette className="h-4 w-4" /> <span className="truncate">Apparence : {theme.name}</span>
      </button>
      {open && (
        <div className={clsx("absolute z-50 w-64 rounded-xl border border-slate-200 bg-surface p-1.5 shadow-xl", up ? "bottom-full mb-2 left-0" : "top-full mt-2 right-0")}>
          {(Object.keys(THEMES) as ThemeId[]).map((id) => {
            const t = THEMES[id];
            return (
              <button key={id} onClick={() => { setTheme(id); setOpen(false); }}
                className={clsx("flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-slate-100",
                  id === theme.id && "bg-brand-50")}>
                <Logo theme={t} className="h-8 w-8" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800">{t.name}</span>
                  <span className="block text-xs text-slate-500">{t.desc}</span>
                </span>
                {id === theme.id && <Check className="h-4 w-4 text-brand-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
