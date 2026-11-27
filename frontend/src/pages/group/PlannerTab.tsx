import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, Lightbulb, Plus, Send, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { surveyApi, type Group, type ProjectType, type Reason, type Skill, type TaskDraft } from "../../api";
import { Avatar, Button, Card } from "../../components/ui";
import { useI18n } from "../../i18n";
import { PROJECT_TYPES } from "../../lib/constants";
import { addDays, fmtDay, fromInputs, toDateInput, toLocalISO } from "../../lib/dates";
import { SKILLS, reasonText, skillKey } from "../../lib/survey";

type Row = { uid: number; title: string; skill: Skill | null; est_hours: number; due: string; assignee_id: number | null; reasons?: Reason[] };
let nextUid = 1;

export default function PlannerTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tErr, lang } = useI18n();
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ProjectType>("rapport");
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 14)));
  const [time, setTime] = useState("23:59");
  const [rows, setRows] = useState<Row[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [showSugg, setShowSugg] = useState(false);

  const deadline = () => toLocalISO(fromInputs(date, time));
  const { data: suggestions = [] } = useQuery({
    queryKey: ["suggestions", group.id, type, lang],
    queryFn: () => surveyApi.suggestions(group.id, type, lang),
    enabled: step === 2,
  });

  const toDrafts = (): TaskDraft[] => rows.map((r, i) => ({
    title: r.title.trim(), skill: r.skill, est_hours: r.est_hours, assignee_id: r.assignee_id,
    due: r.due ? toLocalISO(fromInputs(r.due, "23:59")) : null, order: i,
  }));

  const assign = useMutation({
    mutationFn: () => surveyApi.assign(group.id, deadline(), toDrafts()),
    onSuccess: (res) => {
      setRows(rows.map((r, i) => ({ ...r, assignee_id: res.tasks[i].assignee_id ?? null, due: res.tasks[i].due.slice(0, 10), reasons: res.tasks[i].reasons })));
      toast.success(t("pl_auto_done"));
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const create = useMutation({
    mutationFn: (status: "draft" | "active") =>
      surveyApi.createProject(group.id, { title, type, deadline: deadline(), tasks: toDrafts(), status }),
    onSuccess: (p, status) => {
      ["projects", "events", "pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(status === "draft" ? t("pl_draft_created") : t("plan_validated"));
      navigate(`/projets/${p.id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const load = useMemo(() => {
    const m = new Map(group.members.map((u) => [u.id, 0]));
    rows.forEach((r) => r.assignee_id != null && m.set(r.assignee_id, (m.get(r.assignee_id) ?? 0) + r.est_hours));
    return m;
  }, [rows, group.members]);
  const maxLoad = Math.max(1, ...load.values());
  const totalHours = rows.reduce((s, r) => s + r.est_hours, 0);

  const update = (uid: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.uid === uid ? { ...r, ...patch, reasons: patch.assignee_id !== undefined ? undefined : r.reasons } : r)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
  };
  const addRow = (r: Partial<Row> & { title: string }) =>
    setRows((prev) => [...prev, { uid: nextUid++, skill: null, est_hours: 2, due: "", assignee_id: null, ...r }]);
  const added = new Set(rows.map((r) => r.title));

  function submitNew(e: FormEvent) {
    e.preventDefault();
    if (newTitle.trim()) { addRow({ title: newTitle.trim() }); setNewTitle(""); }
  }
  function guard(fn: () => void) {
    if (!rows.length || rows.some((r) => !r.title.trim())) return toast.error(t("pl_no_tasks"));
    fn();
  }

  if (step === 1) {
    return (
      <Card className="mx-auto max-w-2xl p-6">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Sparkles className="h-5 w-5 text-brand-600" /> {t("planner_title")}</h3>
        <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
          <div>
            <label className="label">{t("project_name")}</label>
            <input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("project_name_ph")} />
          </div>
          <div>
            <label className="label">{t("deliverable_type")}</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(Object.keys(PROJECT_TYPES) as ProjectType[]).map((k) => (
                <button type="button" key={k} onClick={() => setType(k)}
                  className={clsx("rounded-xl border p-3 text-left transition",
                    type === k ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "border-slate-200 hover:border-slate-300")}>
                  <div className="text-xl">{PROJECT_TYPES[k].emoji}</div>
                  <div className="mt-1 text-sm font-semibold text-slate-800">{t(PROJECT_TYPES[k].label)}</div>
                  <div className="text-xs text-slate-500">{t(PROJECT_TYPES[k].desc)}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">{t("due_date")}</label>
              <input type="date" className="input" required value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
              <p className="mt-1 text-xs capitalize text-slate-500">{date && fmtDay(fromInputs(date, "12:00"))}</p>
            </div>
            <div>
              <label className="label">{t("due_time")}</label>
              <input type="time" className="input" required value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <Button type="submit" className="w-full">{t("next")}</Button>
        </form>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_290px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{title} · {t("pl_step_tasks")}</h3>
            <p className="text-sm text-slate-500">{t("pl_tasks_help")}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}><ArrowLeft className="h-4 w-4" /> {t("back")}</Button>
            <Button variant={showSugg ? "primary" : "secondary"} onClick={() => setShowSugg(!showSugg)}><Lightbulb className="h-4 w-4" /> {t("pl_suggestions")}</Button>
          </div>
        </div>

        {showSugg && (
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm text-slate-500">{t("pl_suggestions_help")}</p>
              <Button size="sm" variant="secondary" onClick={() => suggestions.filter((s) => !added.has(s.title)).forEach((s) =>
                addRow({ title: s.title, skill: s.skill, est_hours: s.est_hours }))}>{t("pl_add_all")}</Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => {
                const isAdded = added.has(s.title);
                return (
                  <button key={s.title} disabled={isAdded} onClick={() => addRow({ title: s.title, skill: s.skill, est_hours: s.est_hours })}
                    className={clsx("flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition",
                      isAdded ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "text-slate-700 ring-slate-300 hover:bg-slate-100")}>
                    {isAdded ? "✓" : <Plus className="h-3 w-3" />} {s.title} <span className="text-slate-400">· {s.est_hours} h</span>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <Card className="divide-y divide-slate-100">
          {rows.map((r, i) => {
            const assignee = group.members.find((m) => m.id === r.assignee_id);
            return (
              <div key={r.uid} className="space-y-2 px-4 py-3">
                <div className="flex items-center gap-2">
                  <input className="input flex-1 py-1.5 font-medium" value={r.title} onChange={(e) => update(r.uid, { title: e.target.value })} />
                  <button onClick={() => move(i, -1)} title={t("move_up")} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === 0}><ArrowUp className="h-4 w-4" /></button>
                  <button onClick={() => move(i, 1)} title={t("move_down")} className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30" disabled={i === rows.length - 1}><ArrowDown className="h-4 w-4" /></button>
                  <button onClick={() => setRows(rows.filter((x) => x.uid !== r.uid))} title={t("delete")} className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <select className="input py-1.5 text-xs" value={r.skill ?? ""} onChange={(e) => update(r.uid, { skill: (e.target.value || null) as Skill | null })} aria-label={t("pl_skill")}>
                    <option value="">{t("pl_skill")} —</option>
                    {SKILLS.map((s) => <option key={s} value={s}>{t(skillKey(s))}</option>)}
                  </select>
                  <label className="flex items-center gap-1 text-xs text-slate-500">
                    <input type="number" min={0.5} step={0.5} className="input py-1.5 text-xs" value={r.est_hours}
                      onChange={(e) => update(r.uid, { est_hours: Math.max(0.5, Number(e.target.value) || 0.5) })} /> h
                  </label>
                  <input type="date" className="input py-1.5 text-xs" value={r.due} max={date} title={t("pl_due")}
                    onChange={(e) => update(r.uid, { due: e.target.value })} />
                  <div className="flex items-center gap-1.5">
                    {assignee ? <Avatar user={assignee} size={6} /> : <span className="h-6 w-6 shrink-0 rounded-full bg-slate-200" />}
                    <select className="input py-1.5 text-xs" value={r.assignee_id ?? ""} aria-label={t("pl_owner")}
                      onChange={(e) => update(r.uid, { assignee_id: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">{t("nobody")}</option>
                      {group.members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                    </select>
                  </div>
                </div>
                {r.reasons && r.reasons.length > 0 && (
                  <p className="text-xs text-brand-700">💡 {r.reasons.map((x) => reasonText(x, t)).join(" · ")}</p>
                )}
              </div>
            );
          })}
          <form onSubmit={submitNew} className="flex gap-2 px-4 py-3">
            <input className="input flex-1" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder={t("pl_task_ph")} />
            <Button type="submit" variant="secondary"><Plus className="h-4 w-4" /> {t("pl_add_task")}</Button>
          </form>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="p-5">
          <h4 className="text-sm font-semibold text-slate-800">{t("load_per_member")}</h4>
          <p className="mb-4 text-xs text-slate-500">{rows.length} · {totalHours} h</p>
          <div className="space-y-3">
            {group.members.map((m) => {
              const h = load.get(m.id) ?? 0;
              return (
                <div key={m.id}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><Avatar user={m} size={6} />{m.display_name.split(" ")[0]}</span>
                    <span className="font-semibold tabular-nums text-slate-700">{h} h</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${(h / maxLoad) * 100}%`, backgroundColor: m.color }} />
                  </div>
                </div>
              );
            })}
          </div>
          <Button variant="secondary" className="mt-5 w-full" loading={assign.isPending} onClick={() => guard(() => assign.mutate())}>
            <Wand2 className="h-4 w-4" /> {t("pl_auto")}
          </Button>
        </Card>
        <Card className="space-y-2 p-5">
          <Button className="w-full" loading={create.isPending && create.variables === "draft"} onClick={() => guard(() => create.mutate("draft"))}>
            <Send className="h-4 w-4" /> {t("pl_send_survey")}
          </Button>
          <p className="text-center text-xs text-slate-500">{t("pl_send_survey_help")}</p>
          <Button variant="secondary" className="w-full" loading={create.isPending && create.variables === "active"} onClick={() => guard(() => create.mutate("active"))}>
            <CheckCircle2 className="h-4 w-4" /> {t("pl_validate_now")}
          </Button>
        </Card>
      </div>
    </div>
  );
}
