import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ArrowLeft, CheckCircle2, RefreshCw, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api, type Group, type PlannedTask, type ProjectType } from "../../api";
import { Avatar, Button, Card } from "../../components/ui";
import { useI18n } from "../../i18n";
import { PROJECT_TYPES } from "../../lib/constants";
import { addDays, fmtDate, fmtDay, fromInputs, toDateInput, toLocalISO } from "../../lib/dates";

export default function PlannerTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tErr, lang } = useI18n();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ProjectType>("rapport");
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 14)));
  const [time, setTime] = useState("23:59");
  const [hours, setHours] = useState("");
  const [tasks, setTasks] = useState<PlannedTask[] | null>(null);

  const deadline = () => toLocalISO(fromInputs(date, time));

  const preview = useMutation({
    mutationFn: () => api.projects.preview(group.id, {
      title, type, deadline: deadline(), total_hours: hours ? Number(hours) : undefined, lang,
    }),
    onSuccess: (r) => setTasks(r.tasks),
    onError: (e) => toast.error(tErr(e)),
  });

  const create = useMutation({
    mutationFn: () => api.projects.create(group.id, { title, type, deadline: deadline(), tasks: tasks! }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["projects", group.id] });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast.success(t("plan_validated"));
      navigate(`/projets/${p.id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });

  // Charge par membre, recalculée à chaque réassignation
  const load = useMemo(() => {
    const m = new Map(group.members.map((u) => [u.id, 0]));
    tasks?.forEach((x) => x.assignee_id != null && m.set(x.assignee_id, (m.get(x.assignee_id) ?? 0) + x.est_hours));
    return m;
  }, [tasks, group.members]);
  const maxLoad = Math.max(1, ...load.values());
  const totalHours = tasks?.reduce((s, x) => s + x.est_hours, 0) ?? 0;

  const phases = useMemo(() => {
    const out: { phase: string; items: { task: PlannedTask; i: number }[] }[] = [];
    tasks?.forEach((task, i) => {
      const last = out[out.length - 1];
      if (last && last.phase === task.phase) last.items.push({ task, i });
      else out.push({ phase: task.phase, items: [{ task, i }] });
    });
    return out;
  }, [tasks]);

  const reassign = (i: number, assignee: string) =>
    setTasks((prev) => prev!.map((x, j) => (j === i ? { ...x, assignee_id: assignee ? Number(assignee) : null } : x)));

  if (!tasks) {
    return (
      <Card className="mx-auto max-w-2xl p-6">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Sparkles className="h-5 w-5 text-brand-600" /> {t("planner_title")}</h3>
        <p className="mt-1 text-sm text-slate-500">{t("planner_sub", { n: group.members.length })}</p>
        <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); preview.mutate(); }}>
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
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">{t("due_date")}</label>
              <input type="date" className="input" required value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
              <p className="mt-1 text-xs capitalize text-slate-500">{date && fmtDay(fromInputs(date, "12:00"))}</p>
            </div>
            <div>
              <label className="label">{t("due_time")}</label>
              <input type="time" className="input" required value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div>
              <label className="label">{t("total_hours")}</label>
              <input type="number" min={1} max={500} className="input" value={hours} onChange={(e) => setHours(e.target.value)} placeholder={t("auto")} />
            </div>
          </div>
          <Button type="submit" className="w-full" loading={preview.isPending}><Sparkles className="h-4 w-4" /> {t("generate")}</Button>
        </form>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
            <p className="text-sm text-slate-500">{t("plan_summary", { n: tasks.length, h: totalHours, date: fmtDate(deadline()) })}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setTasks(null)}><ArrowLeft className="h-4 w-4" /> {t("edit")}</Button>
            <Button variant="secondary" onClick={() => preview.mutate()} loading={preview.isPending}><RefreshCw className="h-4 w-4" /> {t("regenerate")}</Button>
          </div>
        </div>

        {phases.map(({ phase, items }, pi) => (
          <Card key={phase + pi} className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
              <p className="text-sm font-semibold text-slate-700">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[11px] text-onbrand">{pi + 1}</span>
                {phase}
              </p>
              <p className="text-xs text-slate-500">{fmtDate(items[0].task.start)} → {fmtDate(items[0].task.due)}</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {items.map(({ task, i }) => {
                const assignee = group.members.find((m) => m.id === task.assignee_id);
                return (
                  <li key={i} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800">{task.title}</p>
                      <p className="text-xs text-slate-500">{task.est_hours} h</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {assignee ? <Avatar user={assignee} size={6} /> : <span className="h-6 w-6 rounded-full bg-slate-200" />}
                      <select className="input w-44 py-1.5" value={task.assignee_id ?? ""} onChange={(e) => reassign(i, e.target.value)}
                        aria-label={t("responsible_of", { title: task.title })}>
                        <option value="">{t("nobody")}</option>
                        {group.members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
                      </select>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>

      <div className="lg:sticky lg:top-6 lg:self-start">
        <Card className="p-5">
          <h4 className="text-sm font-semibold text-slate-800">{t("load_per_member")}</h4>
          <p className="mb-4 text-xs text-slate-500">{t("load_live")}</p>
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
          <Button className="mt-6 w-full" onClick={() => create.mutate()} loading={create.isPending}>
            <CheckCircle2 className="h-4 w-4" /> {t("validate_plan")}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-500">{t("validate_note")}</p>
        </Card>
      </div>
    </div>
  );
}
