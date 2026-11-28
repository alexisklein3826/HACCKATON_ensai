import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowRight, Check, ClipboardList, GraduationCap, ListChecks, Mail, Users } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, examApi, personalApi, surveyApi, type CalEvent, type PersonalTask } from "../api";
import { useAuth } from "../auth";
import { RsvpButtons } from "../components/MeetingRsvp";
import { AvatarStack, Card, EmptyState, ErrorState, MoreButton, PageHeader, Spinner } from "../components/ui";
import { abbreviate } from "../lib/agenda";
import WeekBalance from "../components/WeekBalance";
import { useI18n } from "../i18n";
import { colorOf, labelOf } from "../lib/agenda";
import { PERSO, PRIORITY } from "../lib/constants";
import { addDays, fmtDate, fmtDay, fmtDayLong, fmtH, fmtTime, sameDay, startOfDay, toLocalISO } from "../lib/dates";

function EventRow({ e }: { e: CalEvent }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="w-12 shrink-0 text-right tabular-nums">
        <span className="block text-sm font-semibold text-slate-700">{fmtTime(e.start)}</span>
        <span className="block text-xs text-slate-400">{fmtTime(e.end)}</span>
      </span>
      <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: colorOf(e) }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-800" title={e.title}>{e.kind === "tache" ? e.title.split(" · ")[0] : labelOf(e)}</p>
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
        <p className={clsx("text-xs", late ? "font-semibold text-rose-600" : sameDay(d, now) ? "font-semibold text-brand-700" : "text-slate-500")}>{due}</p>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { t, tErr } = useI18n();
  const today = startOfDay(new Date());
  const in7 = addDays(today, 7);
  const [moreNext, setMoreNext] = useState(false);
  const [morePerso, setMorePerso] = useState(false);
  const [dayOffset, setDayOffset] = useState(0); // 0 = aujourd'hui, 1 = demain, …
  const { data: events, isLoading, error: eventsError, refetch } = useQuery({
    queryKey: ["events", toLocalISO(today), toLocalISO(in7)],
    queryFn: () => api.events.list(toLocalISO(today), toLocalISO(in7)),
  });
  const { data: groups } = useQuery({ queryKey: ["groups"], queryFn: api.groups.list });
  // Réunions auxquelles je n'ai pas encore répondu (2 mois à venir)
  const { data: invitations = [] } = useQuery({
    queryKey: ["invitations"],
    queryFn: async () => (await api.events.list(toLocalISO(new Date()), toLocalISO(addDays(today, 60))))
      .filter((e) => e.kind === "reunion" && e.rsvp === "pending"),
  });
  const { data: personal = [], isLoading: loadingPerso } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });
  const { data: exams = [] } = useQuery({ queryKey: ["exams"], queryFn: examApi.list });

  const complete = useMutation({
    mutationFn: (id: number) => personalApi.update(id, { done: true }),
    onSuccess: () => { toast.success(t("task_completed")); qc.invalidateQueries({ queryKey: ["personal"] }); },
    onError: (e) => toast.error(tErr(e)),
  });

  const now = new Date();
  const upcoming = (events ?? []).filter((e) => new Date(e.end) > now && e.slot_type !== "autre");
  const selectedDay = addDays(today, dayOffset);
  // Aujourd'hui : seulement ce qui reste ; autres jours : toute la journée
  const todayEvents = (dayOffset === 0 ? upcoming : (events ?? []).filter((e) => e.slot_type !== "autre"))
    .filter((e) => sameDay(new Date(e.start), selectedDay));
  const next = upcoming.filter((e) => e.kind === "tache" || e.kind === "reunion").filter((e) => !sameDay(new Date(e.start), now)).slice(0, 10);
  const firstName = user?.display_name.split(" ")[0] ?? "";
  const coursesToday = (events ?? []).filter((e) => e.kind === "cours" && sameDay(new Date(e.start), now)).length;

  // Travail personnel : à faire triées par échéance (retards d'abord), priorité en départage
  const { data: pending = [] } = useQuery({ queryKey: ["pending"], queryFn: surveyApi.pending });
  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: surveyApi.profile });
  const todo = personal.filter((x) => !x.done)
    .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime() || PRIORITY[a.priority].rank - PRIORITY[b.priority].rank);

  return (
    <>
      <PageHeader
        title={t(now.getHours() < 18 ? "hello_day" : "hello_evening", { name: firstName })}
        subtitle={<>
          <span className="capitalize">{fmtDayLong(now)}</span>
          <span className="mt-3 flex flex-wrap gap-2">
            <Link to="/agenda" className="cf-chip">
              {coursesToday ? t("hero_courses", { n: coursesToday }) : t("hero_no_courses")}
            </Link>
            {invitations.length > 0 && <span className="cf-chip">{t("hero_invites", { n: invitations.length })}</span>}
            {exams[0] && (
              <Link to="/travail" className="cf-chip">
                {t("hero_exam", { subject: abbreviate(exams[0].subject, 22), n: exams[0].days_left })}
              </Link>
            )}
          </span>
        </>}
      />

      {invitations.length > 0 && (
        <Card className="mb-3 p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Mail className="h-4 w-4 text-brand-600" /> {t("rsvp_invitations", { n: invitations.length })}
          </p>
          <div className="divide-y divide-slate-100">
            {invitations.map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{e.title}</p>
                  <p className="text-xs capitalize text-slate-500">{fmtDayLong(e.start)} · {fmtTime(e.start)} – {fmtTime(e.end)}</p>
                </div>
                <RsvpButtons e={e} size="sm" />
              </div>
            ))}
          </div>
        </Card>
      )}

      {pending.map((p) => (
        <Card key={p.project_id} className="mb-3 flex flex-wrap items-center gap-3 border-brand-300 bg-brand-50 p-4">
          <ClipboardList className="h-5 w-5 text-brand-700" />
          <p className="flex-1 text-sm font-medium text-brand-700">{t("pending_banner", { title: p.project_title })} · {p.group_name}</p>
          <Link to={`/projets/${p.project_id}`} className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-semibold text-onbrand">{t("pending_cta")}</Link>
        </Card>
      ))}
      {(() => {
        // Pic de forme selon le chronotype déclaré
        const h = now.getHours();
        const peak = profile?.exists && ((profile.chronotype === "matin" && h >= 8 && h < 12) || (profile.chronotype === "soir" && h >= 18 && h < 23));
        const next = todo[0]?.title ?? upcoming.find((e) => e.kind === "tache")?.title;
        return peak && next ? (
          <p className="mb-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-slate-700">
            {t(profile!.chronotype === "matin" ? "peak_matin" : "peak_soir", { title: next })}
          </p>
        ) : null;
      })()}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card accent className="p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold capitalize text-slate-800">
              {dayOffset === 0 ? t("today") : dayOffset === 1 ? t("due_tomorrow") : fmtDayLong(selectedDay)}
            </h2>
            <Link to="/agenda" className="text-sm font-medium text-brand-600 hover:underline">{t("agenda_link")}</Link>
          </div>
          {/* Choix du jour : aujourd'hui, demain, puis les jours suivants */}
          <div className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {Array.from({ length: 5 }, (_, i) => {
              const d = addDays(today, i);
              return (
                <button key={i} onClick={() => setDayOffset(i)}
                  className={clsx("shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold capitalize ring-1 ring-inset transition",
                    dayOffset === i ? "bg-brand-600 text-onbrand ring-brand-600" : "text-slate-600 ring-slate-200 hover:bg-slate-100")}>
                  {i === 0 ? t("today") : i === 1 ? t("due_tomorrow") : fmtDay(d).split(" ")[0]}
                </button>
              );
            })}
          </div>
          {eventsError ? <ErrorState error={eventsError} onRetry={refetch} /> : isLoading ? <Spinner /> : todayEvents.length ? (
            <div className="divide-y divide-slate-100">{todayEvents.map((e) => <EventRow key={e.id} e={e} />)}</div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{dayOffset === 0 ? t("today_empty") : t("day_empty")}</p>}
        </Card>

        <Card accent className="p-5">
          <h2 className="mb-2 font-semibold text-slate-800">{t("upcoming_title")}</h2>
          {isLoading ? <Spinner /> : next.length ? (
            <div>
              {next.slice(0, moreNext ? next.length : 4).map((e, i) => {
                const newDay = i === 0 || !sameDay(new Date(e.start), new Date(next[i - 1].start));
                return (
                  <div key={e.id}>
                    {newDay && <DayHeader date={e.start} first={i === 0} />}
                    <EventRow e={e} />
                  </div>
                );
              })}
              {next.length > 4 && <MoreButton className="mt-2" open={moreNext} count={next.length - 4} onClick={() => setMoreNext(!moreNext)} />}
            </div>
          ) : <p className="py-8 text-center text-sm text-slate-500">{t("upcoming_empty")}</p>}
        </Card>
      </div>

      <WeekBalance />

      {/* Travail personnel */}
      <Card accent className="mt-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-slate-800">
            <ListChecks className="h-4 w-4" style={{ color: PERSO.color }} /> {t("personal_section")}
          </h2>
          <Link to="/travail" className="text-sm font-medium text-brand-600 hover:underline">{t("see_all")}</Link>
        </div>
        {exams[0] && (
          <Link to="/travail" className="mb-3 flex items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800 hover:bg-teal-100">
            <GraduationCap className="h-4 w-4 shrink-0" />
            <span className="truncate">{t("next_exam", { subject: exams[0].subject, n: exams[0].days_left })}</span>
            <span className="ml-auto shrink-0 text-xs">{t("exam_progress", { done: fmtH(exams[0].done_hours), total: fmtH(exams[0].prep_hours) })}</span>
          </Link>
        )}
        {loadingPerso ? <Spinner /> : todo.length ? (
          <div className="grid gap-x-8 lg:grid-cols-2">
            {todo.slice(0, morePerso ? 12 : 4).map((x) => (
              <div key={x.id} className="border-b border-slate-100 last:border-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-0">
                <PersoRow task={x} onDone={() => complete.mutate(x.id)} />
              </div>
            ))}
          </div>
        ) : <p className="py-6 text-center text-sm text-slate-500">{t("personal_none")}</p>}
        {todo.length > 4 && <MoreButton className="mt-2" open={morePerso} count={Math.min(todo.length, 12) - 4} onClick={() => setMorePerso(!morePerso)} />}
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
