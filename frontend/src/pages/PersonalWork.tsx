import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDownUp, CalendarCheck, CalendarPlus, Check, CheckCircle2, Clock, ListChecks, Plus, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { personalApi, surveyApi, type PersonalTask, type Priority } from "../api";
import ExamsSection from "../components/ExamsSection";
import PersonalPlanModal from "../components/PersonalPlanModal";
import { Button, Card, EmptyState, ErrorState, PageHeader, ProgressBar, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { PERSO, PRIORITY, SUBJECT_PRESETS } from "../lib/constants";
import { addDays, fmtDate, fmtH, fmtMinutes, fmtTime, fromInputs, parseDuration, sameDay, startOfWeek, toDateInput, toLocalISO } from "../lib/dates";

type StatusFilter = "todo" | "done" | "all";
type Sort = "due_asc" | "due_desc" | "priority";

function Stat({ icon, value, label, tone }: { icon: ReactNode; value: string | number; label: string; tone: string }) {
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

export default function PersonalWork() {
  const qc = useQueryClient();
  const { t, tErr } = useI18n();
  const { data: tasks = [], isLoading, error, refetch } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });

  // Formulaire d'ajout rapide
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 1)));
  const [duration, setDuration] = useState("1h");
  const [priority, setPriority] = useState<Priority>("medium");

  // Filtres
  const [status, setStatus] = useState<StatusFilter>("todo");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("due_asc");

  const invalidate = () => qc.invalidateQueries({ queryKey: ["personal"] });

  const create = useMutation({
    mutationFn: personalApi.create,
    onSuccess: () => { toast.success(t("task_added")); setTitle(""); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const update = useMutation({
    mutationFn: ({ id, done }: { id: number; done: boolean }) => personalApi.update(id, { done }),
    onSuccess: (task) => { if (task.done) toast.success(t("task_completed")); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const [planId, setPlanId] = useState<number | null>(null); // fenêtre « Planifier » / avancement
  const remove = useMutation({
    mutationFn: personalApi.remove,
    onSuccess: () => { toast.success(t("task_deleted")); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });

  const minutes = parseDuration(duration);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!minutes || minutes < 5) return toast.error(t("duration_invalid"));
    create.mutate({
      title: title.trim(), subject: subject.trim() || SUBJECT_PRESETS[0], due: toLocalISO(fromInputs(date, "23:59")),
      est_minutes: minutes, priority,
    });
  }

  // Statistiques
  const now = new Date();
  const week = startOfWeek(now);
  const todo = tasks.filter((x) => !x.done);
  const doneWeek = tasks.filter((x) => x.done && x.done_at && new Date(x.done_at) >= week).length;
  const hoursLeft = fmtH(todo.reduce((s, x) => s + x.est_minutes, 0) / 60);

  const subjects = useMemo(() => [...new Set(tasks.map((x) => x.subject))].sort(), [tasks]);
  const visible = useMemo(() => {
    const list = tasks.filter((x) =>
      (status === "all" || (status === "done" ? x.done : !x.done)) && (!subjectFilter || x.subject === subjectFilter));
    const byDue = (a: PersonalTask, b: PersonalTask) => new Date(a.due).getTime() - new Date(b.due).getTime();
    return list.sort((a, b) =>
      sort === "due_asc" ? byDue(a, b) : sort === "due_desc" ? byDue(b, a) : PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || byDue(a, b));
  }, [tasks, status, subjectFilter, sort]);
  const scope = tasks.filter((x) => !subjectFilter || x.subject === subjectFilter);
  const scopeDone = scope.filter((x) => x.done).length;

  function dueLabel(x: PersonalTask) {
    const d = new Date(x.due);
    const time = d.getHours() === 23 && d.getMinutes() === 59 ? "" : ` · ${t("at_time", { time: fmtTime(d) })}`;
    if (!x.done && d < now && !sameDay(d, now)) return { text: `${t("late_label")} · ${fmtDate(d)}`, cls: "font-semibold text-rose-600" };
    if (sameDay(d, now)) return { text: t("due_today_label") + time, cls: "font-semibold text-brand-700" };
    if (sameDay(d, addDays(now, 1))) return { text: t("due_tomorrow") + time, cls: "text-slate-600" };
    return { text: fmtDate(d) + time, cls: "text-slate-500" };
  }

  return (
    <>
      <PageHeader title={t("nav_personal")} subtitle={t("personal_sub")} />

      <ExamsSection />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon={<ListChecks className="h-5 w-5" />} value={todo.length} label={t("stat_todo")} tone="bg-brand-50 text-brand-600" />
        <Stat icon={<CheckCircle2 className="h-5 w-5" />} value={doneWeek} label={t("stat_done_week")} tone="bg-emerald-50 text-emerald-600" />
        <Stat icon={<Clock className="h-5 w-5" />} value={hoursLeft} label={t("stat_hours_left")} tone="bg-amber-50 text-amber-600" />
      </div>

      <div className="space-y-5">
        {/* Filtres */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            {(["todo", "done", "all"] as StatusFilter[]).map((s) => (
              <button key={s} onClick={() => setStatus(s)}
                className={clsx("rounded-md px-3 py-1.5 transition", status === s ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>
                {t(s === "todo" ? "filter_todo" : s === "done" ? "filter_done" : "filter_all")}
              </button>
            ))}
          </div>
          <select className="input w-auto py-1.5 text-xs" value={subjectFilter ?? ""} onChange={(e) => setSubjectFilter(e.target.value || null)}>
            <option value="">{t("all_subjects")}</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-500">
            <ArrowDownUp className="h-3.5 w-3.5" />
            <select className="input w-auto py-1.5 text-xs" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="due_asc">{t("sort_due_asc")}</option>
              <option value="due_desc">{t("sort_due_desc")}</option>
              <option value="priority">{t("sort_priority")}</option>
            </select>
          </label>
        </div>

        {/* Progression */}
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>{t("progress_label", { done: scopeDone, total: scope.length })}</span>
            <span>{scope.length ? Math.round((scopeDone / scope.length) * 100) : 0} %</span>
          </div>
          <ProgressBar value={scope.length ? scopeDone / scope.length : 0} color="bg-emerald-500" />
        </div>

        {/* Liste des tâches */}
        {error ? <ErrorState error={error} onRetry={refetch} /> : isLoading ? <Spinner /> : !visible.length ? (
          <EmptyState icon={<ListChecks className="h-10 w-10" />} title={t("no_tasks_title")}>{t("no_tasks_text")}</EmptyState>
        ) : (
          <Card className="divide-y divide-slate-100">
            {visible.map((x) => {
              const due = dueLabel(x);
              return (
                <div key={x.id} className="flex items-center gap-3 px-4 py-3">
                  <button onClick={() => update.mutate({ id: x.id, done: !x.done })} title={t("mark_done")} aria-pressed={x.done}
                    className={clsx("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition",
                      x.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 hover:border-emerald-500")}>
                    {x.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={clsx("truncate text-sm font-medium", x.done ? "text-slate-400 line-through" : "text-slate-800")}>{x.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <span className="rounded-full px-2 py-0.5 font-medium" style={{ backgroundColor: `${PERSO.color}1f`, color: PERSO.color }}>{x.subject}</span>
                      <span className={due.cls}>{due.text}</span>
                      <span className="flex items-center gap-1 text-slate-500"><Clock className="h-3 w-3" />
                        {x.done_minutes > 0 && !x.done ? `${fmtMinutes(x.done_minutes)} / ` : ""}{fmtMinutes(x.est_minutes)}
                      </span>
                      {!x.done && x.next_session && (
                        <span className="flex items-center gap-1 text-emerald-600">
                          <CalendarCheck className="h-3 w-3" />{t("perso_next", { date: `${fmtDate(x.next_session)} ${fmtTime(x.next_session)}` })}
                        </span>
                      )}
                    </div>
                    {!x.done && x.done_minutes > 0 && (
                      <ProgressBar value={x.done_minutes / x.est_minutes} className="mt-1.5 h-1 max-w-xs" color="bg-emerald-500" />
                    )}
                  </div>
                  <span className={clsx("hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 sm:inline", PRIORITY[x.priority].cls)}>
                    {t(PRIORITY[x.priority].label)}
                  </span>
                  {!x.done && (
                    <button onClick={() => setPlanId(x.id)} title={t("plan_task")}
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-600 transition hover:bg-brand-50">
                      <CalendarPlus className="h-4 w-4" /><span className="hidden sm:inline">{t("plan_task")}</span>
                    </button>
                  )}
                  <button onClick={() => remove.mutate(x.id)} title={t("delete")}
                    className="rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"><Trash2 className="h-4 w-4" /></button>
                </div>
              );
            })}
          </Card>
        )}

        <PersonalPlanModal task={tasks.find((x) => x.id === planId) ?? null} onClose={() => setPlanId(null)} />

        {/* Ajout rapide */}
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-semibold text-slate-800"><Plus className="h-4 w-4 text-brand-600" /> {t("quick_add")}</h3>
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-6">
            <input className="input sm:col-span-6" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("task_title_ph")} />
            <div className="sm:col-span-2">
              <label className="label">{t("category")}</label>
              <input className="input" list="perso-subjects" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={SUBJECT_PRESETS[0]} />
              <datalist id="perso-subjects">{[...new Set([...SUBJECT_PRESETS, ...subjects])].map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("deadline")}</label>
              <input type="date" className="input" required value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("duration")}</label>
              <input className={clsx("input", duration && !minutes && "border-rose-400")} value={duration}
                onChange={(e) => setDuration(e.target.value)} placeholder="1h30" />
            </div>
            <div className="sm:col-span-4">
              <label className="label">{t("priority")}</label>
              <div className="flex gap-1.5">
                {(["low", "medium", "high"] as Priority[]).map((p) => (
                  <button type="button" key={p} onClick={() => setPriority(p)}
                    className={clsx("flex-1 rounded-lg px-2 py-2 text-xs font-semibold ring-1 ring-inset transition",
                      priority === p ? PRIORITY[p].cls + " ring-2" : "bg-surface text-slate-500 ring-slate-300 hover:bg-slate-50")}>
                    {t(PRIORITY[p].label)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-end sm:col-span-2">
              <Button type="submit" className="w-full" loading={create.isPending}><Plus className="h-4 w-4" /> {t("add_task")}</Button>
            </div>
          </form>
        </Card>
      </div>
    </>
  );
}
