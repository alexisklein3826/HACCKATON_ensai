import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpen, CalendarDays, Hammer, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, type CalEvent } from "../api";
import { useAuth } from "../auth";
import { AvatarStack, Card, EmptyState, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { KIND } from "../lib/constants";
import { addDays, fmtDayLong, fmtTime, sameDay, startOfDay, toLocalISO } from "../lib/dates";

function Stat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: number | string; tone: string }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>{icon}</span>
      <div>
        <p className="text-2xl font-bold tabular-nums text-slate-900">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </Card>
  );
}

function EventRow({ e }: { e: CalEvent }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-700">{fmtTime(e.start)}</span>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: KIND[e.kind].color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{e.title}</p>
        <p className="text-xs text-slate-500">{t(KIND[e.kind].label)}{e.location ? ` · ${e.location}` : ""} · {t("until", { time: fmtTime(e.end) })}</p>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const today = startOfDay(new Date());
  const in7 = addDays(today, 7);
  const { data: events, isLoading } = useQuery({
    queryKey: ["events", toLocalISO(today), toLocalISO(in7)],
    queryFn: () => api.events.list(toLocalISO(today), toLocalISO(in7)),
  });
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });

  const now = new Date();
  const upcoming = (events ?? []).filter((e) => new Date(e.end) > now);
  const todayEvents = upcoming.filter((e) => sameDay(new Date(e.start), now));
  const next = upcoming.filter((e) => e.kind === "tache" || e.kind === "reunion").filter((e) => !sameDay(new Date(e.start), now)).slice(0, 6);
  const count = (k: CalEvent["kind"]) => (events ?? []).filter((e) => e.kind === k).length;
  const workHours = (events ?? []).filter((e) => e.kind === "tache")
    .reduce((s, e) => s + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 3_600_000, 0);
  const firstName = user?.display_name.split(" ")[0] ?? "";

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          {t(now.getHours() < 18 ? "hello_day" : "hello_evening", { name: firstName })}
        </h1>
        <p className="mt-1 text-sm capitalize text-slate-500">{fmtDayLong(now)}</p>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<BookOpen className="h-5 w-5" />} label={t("stat_courses")} value={count("cours")} tone="bg-blue-50 text-blue-600" />
        <Stat icon={<Hammer className="h-5 w-5" />} label={t("stat_work")} value={Math.round(workHours * 10) / 10} tone="bg-amber-50 text-amber-600" />
        <Stat icon={<CalendarDays className="h-5 w-5" />} label={t("stat_meetings")} value={count("reunion")} tone="bg-pink-50 text-pink-600" />
        <Stat icon={<Users className="h-5 w-5" />} label={t("stat_groups")} value={groups?.length ?? 0} tone="bg-brand-50 text-brand-600" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-slate-800">{t("today")}</h2>
            <Link to="/agenda" className="text-sm font-medium text-brand-600 hover:underline">{t("agenda_link")}</Link>
          </div>
          {isLoading ? <Spinner /> : todayEvents.length ? (
            <div className="divide-y divide-slate-100">{todayEvents.map((e) => <EventRow key={e.id} e={e} />)}</div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{t("today_empty")}</p>}
        </Card>

        <Card className="p-5">
          <h2 className="mb-2 font-semibold text-slate-800">{t("upcoming_title")}</h2>
          {isLoading ? <Spinner /> : next.length ? (
            <div className="divide-y divide-slate-100">
              {next.map((e) => (
                <div key={e.id}>
                  <p className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{fmtDayLong(e.start)}</p>
                  <EventRow e={e} />
                </div>
              ))}
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{t("upcoming_empty")}</p>}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 font-semibold text-slate-800">{t("nav_groups")}</h2>
      {!groups?.length ? (
        <EmptyState icon={<Users className="h-10 w-10" />} title={t("no_group_title")}>
          <Link to="/groupes" className="font-semibold text-brand-600 hover:underline">{t("no_group_link")}</Link>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Link key={g.id} to={`/groupes/${g.id}`}>
              <Card className="group flex items-center justify-between gap-3 p-4 transition hover:border-brand-300 hover:shadow-md">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800">{g.name}</p>
                  <div className="mt-2"><AvatarStack users={g.members} max={4} /></div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-brand-500" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
