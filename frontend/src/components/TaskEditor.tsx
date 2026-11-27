import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowDown, ArrowUp, CheckCircle2, Lightbulb, Plus, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { surveyApi, type Group, type Project, type Reason, type Skill, type TaskDraft } from "../api";
import { useI18n } from "../i18n";
import { fromInputs, toLocalISO } from "../lib/dates";
import { SKILLS, reasonText, skillKey } from "../lib/survey";
import { Avatar, Button, Card } from "./ui";

type Row = { uid: number; title: string; skill: Skill | null; est_hours: number; due: string; assignee_id: number | null; reasons?: Reason[] };
let nextUid = 1;

/** Rétroplanning d'un projet brouillon : tâches à la main, suggestions et répartition (selon les questionnaires) facultatives */
export default function TaskEditor({ group, project }: { group: Group; project: Project }) {
  const qc = useQueryClient();
  const { t, tErr, lang } = useI18n();
  const [rows, setRows] = useState<Row[]>([]);
  const [newTitle, setNewTitle] = useState("");
  const [showSugg, setShowSugg] = useState(false);
  const deadlineDate = project.deadline.slice(0, 10);

  const { data: suggestions = [] } = useQuery({
    queryKey: ["suggestions", group.id, project.type, lang],
    queryFn: () => surveyApi.suggestions(group.id, project.type, lang),
  });

  const toDrafts = (): TaskDraft[] => rows.map((r, i) => ({
    title: r.title.trim(), skill: r.skill, est_hours: r.est_hours, assignee_id: r.assignee_id,
    due: r.due ? toLocalISO(fromInputs(r.due, "23:59")) : null, order: i,
  }));

  const assign = useMutation({
    mutationFn: () => surveyApi.assign(group.id, project.deadline, toDrafts(), project.id),
    onSuccess: (res) => {
      setRows(rows.map((r, i) => ({ ...r, assignee_id: res.tasks[i].assignee_id ?? null, due: res.tasks[i].due.slice(0, 10), reasons: res.tasks[i].reasons })));
      toast.success(t("pl_auto_done"));
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const save = useMutation({
    mutationFn: () => surveyApi.plan(project.id, toDrafts()),
    onSuccess: () => {
      ["project", "projects", "health", "events", "answers", "pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(t("plan_saved"));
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

  const update = (uid: number, patch: Partial<Row>) =>
    setRows(rows.map((r) => (r.uid === uid ? { ...r, ...patch, reasons: patch.assignee_id !== undefined ? undefined : r.reasons } : r)));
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

  return (
    <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_290px]">
      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{t("pl_step_tasks")}</h3>
            <p className="text-sm text-slate-500">{t("pl_tasks_help")}</p>
          </div>
          <Button variant={showSugg ? "primary" : "secondary"} onClick={() => setShowSugg(!showSugg)}><Lightbulb className="h-4 w-4" /> {t("pl_suggestions")}</Button>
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
                  <input type="date" className="input py-1.5 text-xs" value={r.due} max={deadlineDate} title={t("pl_due")}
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
          <Button className="mt-2 w-full" loading={save.isPending} onClick={() => guard(() => save.mutate())}>
            <CheckCircle2 className="h-4 w-4" /> {t("validate_plan")}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-500">{t("validate_note")}</p>
        </Card>
      </div>
    </div>
  );
}
