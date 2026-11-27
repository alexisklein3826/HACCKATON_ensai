import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, BookOpen, Check, Clock, Hammer, ListChecks, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, personalApi, type CalEvent, type PersonalTask } from "../api";
import { useAuth } from "../auth";
import { AvatarStack, Card, EmptyState, ProgressBar, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { colorOf, labelOf } from "../lib/agenda";
import { PERSO, PRIORITY } from "../lib/constants";
import { addDays, fmtDate, fmtDayLong, fmtMinutes, fmtTime, sameDay, startOfDay, startOfWeek, toLocalISO } from "../lib/dates";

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
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums text-slate-700">{fmtTime(e.start)}</span>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: colorOf(e) }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{labelOf(e)}</p>
        {e.location && <p className="truncate text-xs text-slate-500">{e.location}</p>}
      </div>
    </div>
  );
}

/** En-tête de jour bien visible : « lundi 30/11/2026 » */
function DayHeader({ date, first }: { date: string; first?: boolean }) {
  return (
    <div className={clsx("flex items-center gap-2", first ? "mt-1" : "mt-4")}>
      <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-semibold capitalize text-brand-700">{fmtDayLong(date)}</span>
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  );
}

function PersoRow({ task, onDone }: { task: PersonalTask; onDone: () => void }) {
  const { t } = useI18n();
  const now = new Date();
  const d = new Date(task.due);
  const late = d < now && !sameDay(d, now);
  const due = late ? `${t("late_label")} · ${fmtDate(d)}` : sameDay(d, now) ? t("due_today_label")
    : sameDay(d, addDays(now, 1)) ? t("due_tomorrow") : fmtDate(d);
  return (
    <div className="flex items-center gap-3 py-2.5">
      <button onClick={onDone} title={t("mark_done")}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 border-slate-300 text-transparent transition hover:border-emerald-500 hover:text-emerald-500">
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800">{task.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className="font-medium" style={{ color: PERSO.color }}>{task.subject}</span>
          <span className={clsx(late ? "font-semibold text-rose-600" : sameDay(d, now) ? "font-semibold text-brand-700" : "text-slate-500")}>{due}</span>
          <span className="flex items-center gap-1 text-slate-500"><Clock className="h-3 w-3" />{fmtMinutes(task.est_minutes)}</span>
        </p>
      </div>
      <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1", PRIORITY[task.priority].cls)}>{t(PRIORITY[task.priority].label)}</span>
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
  const { data: personal = [], isLoading: loadingPerso } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });

  const complete = useMutation({
    mutationFn: (id: number) => personalApi.update(id, { done: true }),
    onSuccess: () => { toast.success(t("task_completed")); qc.invalidateQueries({ queryKey: ["personal"] }); },
    onError: (e) => toast.error(tErr(e)),
  });

  const now = new Date();
  const upcoming = (events ?? []).filter((e) => new Date(e.end) > now && e.slot_type !== "autre");
  const todayEvents = upcoming.filter((e) => sameDay(new Date(e.start), now));
  const next = upcoming.filter((e) => e.kind === "tache" || e.kind === "reunion").filter((e) => !sameDay(new Date(e.start), now)).slice(0, 6);
  const count = (k: CalEvent["kind"]) => (events ?? []).filter((e) => e.kind === k).length;
  const workHours = (events ?? []).filter((e) => e.kind === "tache")
    .reduce((s, e) => s + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 3_600_000, 0);
  const firstName = user?.display_name.split(" ")[0] ?? "";

  // Travail personnel : à faire triées par échéance (retards d'abord), priorité en départage
  const todo = personal.filter((x) => !x.done)
    .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime() || PRIORITY[a.priority].rank - PRIORITY[b.priority].rank);
  const week = startOfWeek(now);
  const doneWeek = personal.filter((x) => x.done && x.done_at && new Date(x.done_at) >= week).length;
  const hoursLeft = Math.round((todo.reduce((s, x) => s + x.est_minutes, 0) / 60) * 10) / 10;
  const weekTotal = doneWeek + todo.filter((x) => new Date(x.due) < addDays(week, 7)).length;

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
        <Stat icon={<ListChecks className="h-5 w-5" />} label={t("stat_todo")} value={todo.length} tone="bg-emerald-50 text-emerald-600" />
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
            <div>
              {next.map((e, i) => {
                const newDay = i === 0 || !sameDay(new Date(e.start), new Date(next[i - 1].start));
                return (
                  <div key={e.id}>
                    {newDay && <DayHeader date={e.start} first={i === 0} />}
                    <EventRow e={e} />
                  </div>
                );
              })}
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{t("upcoming_empty")}</p>}
        </Card>
      </div>

      {/* Travail personnel */}
      <Card className="mt-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800">
            <ListChecks className="h-4 w-4" style={{ color: PERSO.color }} /> {t("personal_section")}
          </h2>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>{t("personal_week", { n: doneWeek })}</span>
            <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{hoursLeft} {t("stat_hours_left")}</span>
            <Link to="/travail" className="text-sm font-medium text-brand-600 hover:underline">{t("see_all")}</Link>
          </div>
        </div>
        <ProgressBar value={weekTotal ? doneWeek / weekTotal : 0} color="bg-emerald-500" className="mb-2" />
        {loadingPerso ? <Spinner /> : todo.length ? (
          <div className="grid gap-x-8 lg:grid-cols-2">
            {todo.slice(0, 8).map((x) => (
              <div key={x.id} className="border-b border-slate-100 last:border-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-0">
                <PersoRow task={x} onDone={() => complete.mutate(x.id)} />
              </div>
            ))}
          </div>
        ) : <p className="py-6 text-center text-sm text-slate-500">{t("personal_none")}</p>}
      </Card>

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
