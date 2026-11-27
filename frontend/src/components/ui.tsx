import clsx from "clsx";
import { AlertTriangle, ArrowLeft, ChevronDown, Loader2, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import type { User } from "../api";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-600 text-onbrand hover:bg-brand-700 shadow-sm",
  secondary: "bg-surface text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 shadow-sm",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-rose-600 text-white hover:bg-rose-700 shadow-sm",
};

export function Button({
  variant = "primary", size = "md", loading, className, children, disabled, ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean }) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
        VARIANTS[variant], className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, children, accent }: { className?: string; children: ReactNode; accent?: boolean }) {
  return (
    <div className={clsx("rounded-2xl border border-slate-200/70 bg-surface shadow-card",
      accent && "border-t-[3px] border-t-brand-500", className)}>{children}</div>
  );
}

/** Bandeau de page « rivière » : dégradé du thème, titre, actions, vague en bas */
export function PageHeader({ title, subtitle, actions, back }: {
  title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; back?: { to: string; label: string };
}) {
  return (
    <header className="cf-hero relative -mt-5 mb-6 overflow-hidden pb-14 pt-6 text-white md:-mt-8 md:pb-16 md:pt-9">
      <div className="relative z-10 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          {back && (
            <Link to={back.to} className="mb-2 inline-flex max-w-full items-center gap-1 text-sm text-white/75 hover:text-white print:hidden">
              <ArrowLeft className="h-4 w-4 shrink-0" /> <span className="truncate">{back.label}</span>
            </Link>
          )}
          <h1 className="font-head text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
          {subtitle && <div className="cf-hero-sub mt-1.5 text-sm text-white/80">{subtitle}</div>}
        </div>
        {actions && <div className="cf-hero-actions flex flex-wrap gap-2">{actions}</div>}
      </div>
      <svg className="cf-wave" viewBox="0 0 1440 64" preserveAspectRatio="none" aria-hidden>
        <path d="M0 38C180 14 360 10 540 26S900 58 1080 44 1320 14 1440 22V64H0Z" opacity="0.4" />
        <path d="M0 46C240 30 420 28 620 40S980 62 1180 50 1380 34 1440 38V64H0Z" />
      </svg>
    </header>
  );
}

export function Avatar({ user, size = 8 }: { user: Pick<User, "display_name" | "color"> & { avatar?: string | null }; size?: 6 | 8 | 10 | 20 }) {
  const initials = user.display_name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const dims = { 6: "h-6 w-6 text-[10px]", 8: "h-8 w-8 text-xs", 10: "h-10 w-10 text-sm", 20: "h-20 w-20 text-2xl" }[size];
  if (user.avatar) {
    return <img src={user.avatar} alt={user.display_name} title={user.display_name}
      className={clsx("inline-block shrink-0 rounded-full object-cover ring-2 ring-surface", dims)} />;
  }
  return (
    <span title={user.display_name} style={{ backgroundColor: user.color }}
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-surface", dims)}>
      {initials}
    </span>
  );
}

export function AvatarStack({ users, max = 5 }: { users: User[]; max?: number }) {
  return (
    <div className="flex -space-x-2">
      {users.slice(0, max).map((u) => <Avatar key={u.id} user={u} size={8} />)}
      {users.length > max && (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-600 ring-2 ring-surface">
          +{users.length - max}
        </span>
      )}
    </div>
  );
}

/** Erreur de chargement : message traduit + bouton « Réessayer » */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t, tErr } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-rose-200 px-6 py-10 text-center">
      <AlertTriangle className="mb-2 h-8 w-8 text-rose-400" />
      <p className="font-semibold text-slate-700">{t("error_title")}</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{tErr(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>{t("retry")}</Button>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return (
    <div className={clsx("flex items-center justify-center py-12 text-slate-400", className)}>
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 px-6 py-12 text-center">
      <div className="mb-3 text-slate-400">{icon}</div>
      <p className="font-semibold text-slate-700">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Bouton discret « En savoir plus / Voir N de plus / Voir moins » */
export function MoreButton({ open, onClick, count, className }: { open: boolean; onClick: () => void; count?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onClick}
      className={clsx("inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline", className)}>
      {open ? t("show_less") : count ? t("show_n_more", { n: count }) : t("show_more")}
      <ChevronDown className={clsx("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
    </button>
  );
}

export function ProgressBar({ value, color = "bg-brand-500", className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={clsx("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)}>
      <div className={clsx("h-full rounded-full transition-all duration-500", color)}
        style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center" onMouseDown={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-surface shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: string; icon?: ReactNode }[]; value: T; onChange: (t: T) => void;
}) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)}
          className={clsx(
            "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition",
            value === t.id ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800",
          )}>
          {t.icon}{t.label}
        </button>
      ))}
    </div>
  );
}
