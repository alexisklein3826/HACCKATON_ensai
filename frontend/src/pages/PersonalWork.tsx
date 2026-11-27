import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  ArrowDownUp, Check, CheckCircle2, Clock, Coffee, Flame, ListChecks, Pause, Play, Plus, RotateCcw, SkipForward, Timer, Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { personalApi, type PersonalTask, type Priority } from "../api";
import { Button, Card, EmptyState, PageHeader, ProgressBar, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { PERSO, PRIORITY, SUBJECT_PRESETS } from "../lib/constants";
import {
  addDays, fmtDate, fmtMinutes, fmtTime, fromInputs, parseDuration, sameDay, startOfWeek, toDateInput, toLocalISO,
} from "../lib/dates";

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

/* ------------------------------------------------------------------ Pomodoro */
const WORK = 25 * 60, BREAK = 5 * 60;

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* audio indisponible */ }
}

function Pomodoro({ task, onFocusDone }: { task: PersonalTask | null; onFocusDone: (task: PersonalTask, minutes: number) => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"work" | "break">("work");
  const [left, setLeft] = useState(WORK);
  const [endAt, setEndAt] = useState<number | null>(null); // timestamp de fin si en cours
  // refs : l'intervalle ne doit dépendre que de endAt/mode (pas des fonctions recréées à chaque rendu)
  const taskRef = useRef(task);
  taskRef.current = task;
  const cbRef = useRef({ onFocusDone, t });
  cbRef.current = { onFocusDone, t };
  const total = mode === "work" ? WORK : BREAK;

  // Changement de tâche : on repart sur une session de travail
  useEffect(() => { setMode("work"); setLeft(WORK); setEndAt(null); }, [task?.id]);

  useEffect(() => {
    if (endAt === null) return;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) {
        clearInterval(id);
        setEndAt(null);
        beep();
        if (mode === "work") {
          if (taskRef.current) cbRef.current.onFocusDone(taskRef.current, WORK / 60);
          setMode("break"); setLeft(BREAK);
        } else {
          toast.info(cbRef.current.t("break_done_toast"));
          setMode("work"); setLeft(WORK);
        }
      }
    }, 250);
    return () => clearInterval(id);
  }, [endAt, mode]);

  // Minuteur dans l'onglet du navigateur
  useEffect(() => {
    if (endAt === null) return;
    const prev = document.title;
    const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
    document.title = `${mode === "work" ? "🍅" : "☕"} ${mm}:${ss} — Confluence`;
    return () => { document.title = prev; };
  }, [left, endAt, mode]);

  const running = endAt !== null;
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const R = 54, C = 2 * Math.PI * R, progress = 1 - left / total;
  const ring = mode === "work" ? "rgb(var(--brand-500))" : "#10b981";

  return (
    <Card className="p-5">
      <h3 className="flex items-center gap-2 font-semibold text-slate-800"><Timer className="h-4 w-4 text-brand-600" /> {t("focus_title")}</h3>
      <p className="text-xs text-slate-500">{t("focus_sub")}</p>

      <div className="mt-4 flex justify-center gap-1 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
        {(["work", "break"] as const).map((m) => (
          <button key={m} disabled={running} onClick={() => { setMode(m); setLeft(m === "work" ? WORK : BREAK); }}
            className={clsx("flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 transition disabled:cursor-not-allowed",
              mode === m ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>
            {m === "work" ? <Flame className="h-3.5 w-3.5" /> : <Coffee className="h-3.5 w-3.5" />}
            {m === "work" ? `${t("focus_work")} · 25` : `${t("focus_break")} · 5`}
          </button>
        ))}
      </div>

      <div className="relative mx-auto mt-5 h-40 w-40">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={R} fill="none" stroke="rgb(var(--slate-200))" strokeWidth="8" />
          <circle cx="60" cy="60" r={R} fill="none" stroke={ring} strokeWidth="8" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - progress)} style={{ transition: "stroke-dashoffset 0.25s linear" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-head text-4xl font-bold tabular-nums text-slate-900">{mm}:{ss}</span>
          <span className="text-xs font-medium text-slate-500">{mode === "work" ? t("focus_work") : t("focus_break")}</span>
        </div>
      </div>

      <div className="mt-4 min-h-[2.5rem] text-center text-sm">
        {task ? (
          <>
            <p className="truncate font-semibold text-slate-800">{task.title}</p>
            <p className="text-xs text-slate-500">{task.subject} · {t("focus_total", { n: task.focus_minutes })}</p>
          </>
        ) : <p className="text-slate-500">{t("focus_pick")}</p>}
      </div>

      <div className="mt-4 flex justify-center gap-2">
        {running ? (
          <Button onClick={() => setEndAt(null)}><Pause className="h-4 w-4" /> {t("focus_pause")}</Button>
        ) : (
          <Button disabled={!task && mode === "work"} onClick={() => setEndAt(Date.now() + left * 1000)}>
            <Play className="h-4 w-4" /> {left < total ? t("focus_resume") : t("focus_start")}
          </Button>
        )}
        <Button variant="secondary" title={t("focus_reset")} onClick={() => { setEndAt(null); setLeft(total); }}><RotateCcw className="h-4 w-4" /></Button>
        <Button variant="secondary" title={t("focus_skip")} onClick={() => {
          setEndAt(null); const next = mode === "work" ? "break" : "work"; setMode(next); setLeft(next === "work" ? WORK : BREAK);
        }}><SkipForward className="h-4 w-4" /></Button>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ Page */
export default function PersonalWork() {
  const qc = useQueryClient();
  const { t, tErr } = useI18n();
  const { data: tasks = [], isLoading } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });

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
  const [focusId, setFocusId] = useState<number | null>(null);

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
  const remove = useMutation({
    mutationFn: personalApi.remove,
    onSuccess: (_, id) => { toast.success(t("task_deleted")); if (id === focusId) setFocusId(null); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const focus = useMutation({
    mutationFn: ({ id, minutes }: { id: number; minutes: number }) => personalApi.focus(id, minutes),
    onSuccess: (task, v) => { toast.success(t("focus_done_toast", { n: v.minutes, title: task.title })); invalidate(); },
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
  const hoursLeft = Math.round((todo.reduce((s, x) => s + x.est_minutes, 0) / 60) * 10) / 10;

  const subjects = useMemo(() => [...new Set([...tasks.map((x) => x.subject)])].sort(), [tasks]);
  const visible = useMemo(() => {
    const list = tasks.filter((x) =>
      (status === "all" || (status === "done" ? x.done : !x.done)) && (!subjectFilter || x.subject === subjectFilter));
    const byDue = (a: PersonalTask, b: PersonalTask) => new Date(a.due).getTime() - new Date(b.due).getTime();
    return list.sort((a, b) =>
      sort === "due_asc" ? byDue(a, b) : sort === "due_desc" ? byDue(b, a) : PRIORITY[a.priority].rank - PRIORITY[b.priority].rank || byDue(a, b));
  }, [tasks, status, subjectFilter, sort]);
  const scope = tasks.filter((x) => !subjectFilter || x.subject === subjectFilter);
  const scopeDone = scope.filter((x) => x.done).length;
  const focusTask = tasks.find((x) => x.id === focusId) ?? null;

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

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon={<ListChecks className="h-5 w-5" />} value={todo.length} label={t("stat_todo")} tone="bg-brand-50 text-brand-600" />
        <Stat icon={<CheckCircle2 className="h-5 w-5" />} value={doneWeek} label={t("stat_done_week")} tone="bg-emerald-50 text-emerald-600" />
        <Stat icon={<Clock className="h-5 w-5" />} value={hoursLeft} label={t("stat_hours_left")} tone="bg-amber-50 text-amber-600" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-5">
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

          {/* Liste */}
          {isLoading ? <Spinner /> : !visible.length ? (
            <EmptyState icon={<ListChecks className="h-10 w-10" />} title={t("no_tasks_title")}>{t("no_tasks_text")}</EmptyState>
          ) : (
            <Card className="divide-y divide-slate-100">
              {visible.map((x) => {
                const due = dueLabel(x);
                return (
                  <div key={x.id} className={clsx("flex items-center gap-3 px-4 py-3 transition", focusId === x.id && "bg-brand-50/60")}>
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
                        <span className="flex items-center gap-1 text-slate-500"><Clock className="h-3 w-3" />{fmtMinutes(x.est_minutes)}</span>
                        {x.focus_minutes > 0 && <span className="text-slate-400">🍅 {x.focus_minutes} min</span>}
                      </div>
                    </div>
                    <span className={clsx("hidden shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 sm:inline", PRIORITY[x.priority].cls)}>
                      {t(PRIORITY[x.priority].label)}
                    </span>
                    {!x.done && (
                      <button onClick={() => setFocusId(x.id)} title={t("start_focus")}
                        className={clsx("rounded-md p-1.5 transition", focusId === x.id ? "bg-brand-600 text-onbrand" : "text-slate-400 hover:bg-slate-100 hover:text-brand-600")}>
                        <Play className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => remove.mutate(x.id)} title={t("delete")}
                      className="rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"><Trash2 className="h-4 w-4" /></button>
                  </div>
                );
              })}
            </Card>
          )}
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Pomodoro task={focusTask} onFocusDone={(task, m) => focus.mutate({ id: task.id, minutes: m })} />
        </div>
      </div>
    </>
  );
}
