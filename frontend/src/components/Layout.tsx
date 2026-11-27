import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarDays, Compass, LayoutDashboard, LogOut, Users } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { Avatar } from "./ui";

const NAV = [
  { to: "/", label: "Tableau de bord", icon: LayoutDashboard, end: true },
  { to: "/agenda", label: "Mon agenda", icon: CalendarDays, end: false },
  { to: "/groupes", label: "Mes groupes", icon: Users, end: true },
];

const linkCls = ({ isActive }: { isActive: boolean }) =>
  clsx(
    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
    isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  );

export default function Layout() {
  const { user, logout } = useAuth();
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });

  return (
    <div className="min-h-screen md:flex">
      {/* Barre latérale (desktop) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-3 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2 px-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
            <Compass className="h-5 w-5" />
          </span>
          <div>
            <p className="font-bold leading-tight text-slate-900">GroupPilot</p>
            <p className="text-[11px] leading-tight text-slate-500">Copilote des projets de groupe</p>
          </div>
        </div>
        <nav className="space-y-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
        {!!groups?.length && (
          <div className="mt-6">
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Groupes</p>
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
          <button onClick={logout} title="Se déconnecter" className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Barre du haut (mobile) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Compass className="h-5 w-5 text-brand-600" /> GroupPilot
          </div>
          <button onClick={logout} className="text-slate-500" title="Se déconnecter"><LogOut className="h-5 w-5" /></button>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkCls}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
