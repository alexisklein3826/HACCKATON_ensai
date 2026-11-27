import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, BookOpen, CalendarDays, Check, Clock, Hammer, ListChecks, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, personalApi, type CalEvent, type PersonalTask } from "../api";
import { useAuth } from "../auth";
import { AvatarStack, Card, EmptyState, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { KIND, PERSO, PRIORITY } from "../lib/constants";
import { addDays, fmtDayLong, fmtMinutes, fmtTime, sameDay, startOfDay, toLocalISO } from "../lib/dates";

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

/** Pastille de type : Cours / Travail projet / Réunion / Activité / Perso */
function KindBadge({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={{ backgroundColor: `${color}1f`, color }}>{children}</span>
  );
}

function EventRow({ e }: { e: CalEvent }) {
  const { t } = useI18n();
  const k = KIND[e.kind];
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-700">{fmtTime(e.start)}</span>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: k.color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{e.title}</p>
        <p className="text-xs text-slate-500">{e.location ? `${e.location} · ` : ""}{t("until", { time: fmtTime(e.end) })}</p>
      </div>
      <KindBadge color={k.color}>{t(k.label)}</KindBadge>
    </div>
  );
}

function PersoRow({ task, onDone }: { task: PersonalTask; onDone: () => void }) {
  const { t } = useI18n();
  const d = new Date(task.due);
  const timed = !(d.getHours() === 23 && d.getMinutes() === 59);
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="flex w-12 shrink-0 justify-end">
        <button onClick={onDone} title={t("mark_done")}
          className="flex h-5 w-5 items-center justify-center rounded-md border-2 border-slate-300 text-transparent transition hover:border-emerald-500 hover:text-emerald-500">
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
      </span>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: PERSO.color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{task.title}</p>
        <p className="flex items-center gap-1 text-xs text-slate-500">
          {task.subject} · <Clock className="h-3 w-3" />{fmtMinutes(task.est_minutes)}
          {timed && <> · {t("at_time", { time: fmtTime(d) })}</>}
          {task.priority === "high" && <span className={clsx("ml-1 rounded-full px-1.5 text-[10px] font-semibold ring-1", PRIORITY.high.cls)}>{t("prio_high")}</span>}
        </p>
      </div>
      <KindBadge color={PERSO.color}>{t("badge_perso")}</KindBadge>
    </div>
  );
}

export default function Dashboard() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t, tErr } = useI18n();
  const today = startOfDay(new Date());
  const in7 = addDays(today, 7);
  const { data: events, isLoading } = useQuery({
    queryKey: ["events", toLocalISO(today), toLocalISO(in7)],
    queryFn: () => api.events.list(toLocalISO(today), toLocalISO(in7)),
  });
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  const { data: personal = [] } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });

  const complete = useMutation({
    mutationFn: (id: number) => personalApi.update(id, { done: true }),
    onSuccess: () => { toast.success(t("task_completed")); qc.invalidateQueries({ queryKey: ["personal"] }); },
    onError: (e) => toast.error(tErr(e)),
  });

  const now = new Date();
  const upcoming = (events ?? []).filter((e) => new Date(e.end) > now);
  const todayEvents = upcoming.filter((e) => sameDay(new Date(e.start), now));
  const todayPerso = personal.filter((x) => !x.done && sameDay(new Date(x.due), now))
    .sort((a, b) => PRIORITY[a.priority].rank - PRIORITY[b.priority].rank);
  const next = upcoming.filter((e) => e.kind === "tache" || e.kind === "reunion").filter((e) => !sameDay(new Date(e.start), now)).slice(0, 6);
  const count = (k: CalEvent["kind"]) => (events ?? []).filter((e) => e.kind === k).length;
  const workHours = (events ?? []).filter((e) => e.kind === "tache")
    .reduce((s, e) => s + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 3_600_000, 0);
  const firstName = user?.display_name.split(" ")[0] ?? "";
  const personalLeft = personal.filter((x) => !x.done).length;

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
        <Stat icon={<ListChecks className="h-5 w-5" />} label={t("stat_todo")} value={personalLeft} tone="bg-emerald-50 text-emerald-600" />
        <Stat icon={<Users className="h-5 w-5" />} label={t("stat_groups")} value={groups?.length ?? 0} tone="bg-brand-50 text-brand-600" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-slate-800">{t("today")}</h2>
            <Link to="/agenda" className="text-sm font-medium text-brand-600 hover:underline">{t("agenda_link")}</Link>
          </div>
          {isLoading ? <Spinner /> : todayEvents.length || todayPerso.length ? (
            <div className="divide-y divide-slate-100">
              {todayEvents.map((e) => <EventRow key={`e${e.id}`} e={e} />)}
              {todayPerso.map((x) => <PersoRow key={`p${x.id}`} task={x} onDone={() => complete.mutate(x.id)} />)}
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{t("today_empty")}</p>}
          {todayPerso.length > 0 && (
            <Link to="/travail" className="mt-2 inline-block text-xs font-medium text-brand-600 hover:underline">{t("open_personal")}</Link>
          )}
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
