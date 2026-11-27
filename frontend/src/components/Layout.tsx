import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, LayoutDashboard, ListChecks, Settings, Users } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { api, surveyApi } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Logo } from "./Logo";
import { NotificationBell, NotificationsProvider } from "./Notifications";
import ProfileSurvey from "./ProfileSurvey";
import { Avatar } from "./ui";

const linkCls = ({ isActive }: { isActive: boolean }) =>
  clsx(
    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
    isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  );

export default function Layout() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  // Questionnaire de compte : proposé tant qu'il n'est pas rempli (« Plus tard » mémorisé sur l'appareil)
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: surveyApi.profile });
  const laterKey = `confluence_profile_later_${user?.id}`;
  const joining = useLocation().pathname.startsWith("/rejoindre/"); // questionnaire après avoir rejoint le groupe
  const [dismissed, setDismissed] = useState(() => { try { return !!localStorage.getItem(laterKey); } catch { return false; } });
  const NAV = [
    { to: "/", label: t("nav_dashboard"), icon: LayoutDashboard, end: true },
    { to: "/agenda", label: t("nav_agenda"), icon: CalendarDays, end: false },
    { to: "/travail", label: t("nav_personal"), icon: ListChecks, end: true },
    { to: "/groupes", label: t("nav_groups"), icon: Users, end: true },
  ];

  return (
    <NotificationsProvider>
    <div className="min-h-screen md:flex">
      {/* Barre latérale (desktop) */}
      <aside className="sticky top-0 z-40 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-surface px-3 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2 px-3">
          <Logo className="h-9 w-9" />
          <div>
            <p className="font-head text-[17px] font-bold leading-tight text-slate-900">Confluence</p>
            <p className="text-[11px] leading-tight text-slate-500">{t("app_tagline")}</p>
          </div>
          <div className="ml-auto"><NotificationBell align="left" /></div>
        </div>
        <nav className="space-y-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        {!!groups?.length && (
          <div className="mt-6 min-h-0 overflow-y-auto">
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("sidebar_groups")}</p>
            <div className="space-y-0.5">
              {groups.map((g) => (
                <NavLink key={g.id} to={`/groupes/${g.id}`} className={linkCls}>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-brand-400" />
                  <span className="truncate">{g.name}</span>
                </NavLink>
              ))}
            </div>
          </div>
        )}
        <div className="mt-auto flex items-center gap-3 rounded-lg border border-slate-200 p-2.5">
          {user && <Avatar user={user} />}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-800">{user?.display_name}</p>
            <p className="truncate text-xs text-slate-500">@{user?.username}</p>
          </div>
          <NavLink to="/parametres" title={t("nav_settings")}
            className={({ isActive }) => clsx("rounded-md p-1.5 transition",
              isActive ? "bg-brand-50 text-brand-700" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")}>
            <Settings className="h-4 w-4" />
          </NavLink>
        </div>
      </aside>

      {/* Barre du haut (mobile) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-surface/90 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2 font-head font-bold text-slate-900">
            <Logo className="h-7 w-7" /> Confluence
          </div>
          <div className="flex items-center gap-1">
            <NotificationBell />
            <Link to="/parametres" className="flex items-center gap-2 rounded-lg p-1 text-slate-500" title={t("nav_settings")}>
              {user && <Avatar user={user} size={6} />} <Settings className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Barre d'onglets (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => clsx("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition",
              isActive ? "text-brand-600" : "text-slate-500")}>
            <Icon className="h-5 w-5" />
            <span className="max-w-full truncate px-1">{label}</span>
          </NavLink>
        ))}
      </nav>

      <main className="min-w-0 flex-1 px-4 pb-24 pt-5 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
      <ProfileSurvey open={!!profile && !profile.exists && !dismissed && !joining} onClose={() => setDismissed(true)}
        onLater={() => { try { localStorage.setItem(laterKey, "1"); } catch { /* privé */ } setDismissed(true); }} />
    </div>
    </NotificationsProvider>
  );
}
