import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, LayoutDashboard, ListChecks, Settings, Users } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { surveyApi } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Logo } from "./Logo";
import { NotificationBell, NotificationsProvider } from "./Notifications";
import ProfileSurvey from "./ProfileSurvey";
import { Avatar } from "./ui";

export default function Layout() {
  const { user } = useAuth();
  const { t } = useI18n();
  // Questionnaire de compte : proposé tant qu'il n'est pas rempli (« Plus tard » mémorisé sur l'appareil)
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: surveyApi.profile });
  const laterKey = `confluence_profile_later_${user?.id}`;
  const joining = useLocation().pathname.startsWith("/rejoindre/"); // questionnaire après avoir rejoint le groupe
  const [dismissed, setDismissed] = useState(() => { try { return !!localStorage.getItem(laterKey); } catch { return false; } });
  const NAV = [
    { to: "/", label: t("nav_dashboard"), icon: LayoutDashboard, end: true },
    { to: "/agenda", label: t("nav_agenda"), icon: CalendarDays, end: false },
    { to: "/travail", label: t("nav_personal"), icon: ListChecks, end: true },
    { to: "/groupes", label: t("nav_groups"), icon: Users, end: false },
  ];

  return (
    <NotificationsProvider>
    <div className="min-h-screen">
      {/* Barre du haut : logo, onglets (desktop), notifications, compte */}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-surface/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="px-4 md:px-8">
          <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 md:h-16">
            <Link to="/" className="flex shrink-0 items-center gap-2">
              <Logo className="h-8 w-8" />
              <span className="font-head text-lg font-bold tracking-tight text-slate-900">Confluence</span>
            </Link>
            <nav className="ml-6 hidden items-center gap-1 md:flex">
              {NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end}
                  className={({ isActive }) => clsx("flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold transition",
                    isActive ? "bg-brand-600 text-onbrand shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
                  <Icon className="h-4 w-4" /> {label}
                </NavLink>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-1.5">
              <NotificationBell />
              <NavLink to="/parametres" title={t("nav_settings")}
                className={({ isActive }) => clsx("flex items-center gap-1.5 rounded-full p-0.5 pr-2 ring-1 transition",
                  isActive ? "ring-brand-500" : "ring-slate-200 hover:ring-slate-300")}>
                {user && <Avatar user={user} size={8} />}
                <Settings className="h-4 w-4 text-slate-500" />
              </NavLink>
            </div>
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

      <main className="min-w-0 px-4 pb-24 pt-5 md:px-8 md:pb-12 md:pt-8">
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
