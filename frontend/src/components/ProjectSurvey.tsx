import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Plus, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { surveyApi, type Answer, type Project, type Skill } from "../api";
import { useI18n } from "../i18n";
import { fmtDate, toDateInput } from "../lib/dates";
import { SKILLS, TARGET_KEY, defaultAnswer, skillKey } from "../lib/survey";
import { Seg, WideModal } from "./ProfileSurvey";
import { Button } from "./ui";

/** Questionnaire de projet : envies, implication, contraintes, marge (pré-rempli depuis le profil) */
export default function ProjectSurvey({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["answer", project.id], queryFn: () => surveyApi.answer(project.id), enabled: open });
  const [a, setA] = useState<Answer>(defaultAnswer());
  const [day, setDay] = useState(toDateInput(new Date()));
  useEffect(() => { if (data) setA({ ...defaultAnswer(), ...data }); }, [data]);

  const save = useMutation({
    mutationFn: () => surveyApi.saveAnswer(project.id, a),
    onSuccess: () => {
      toast.success(t("answer_saved"));
      ["answer", "answers", "pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const vote = (id: number, kind: "wanted" | "avoided") => {
    const keyOn = kind === "wanted" ? "wanted_tasks" : "avoided_tasks";
    const keyOff = kind === "wanted" ? "avoided_tasks" : "wanted_tasks";
    const on = a[keyOn].includes(id);
    setA({ ...a, [keyOn]: on ? a[keyOn].filter((x) => x !== id) : [...a[keyOn], id], [keyOff]: a[keyOff].filter((x) => x !== id) });
  };

  return (
    <WideModal open={open} onClose={onClose} title={`${t("pq_title")} · ${project.title}`} subtitle={t("pq_sub")}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t("cancel")}</Button>
        <Button loading={save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
      </>}>
      <div className="space-y-5">
        <div>
          <p className="label">{t("pq_wanted")} / {t("pq_avoided")}</p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {project.tasks.map((task) => (
              <div key={task.id} className="flex items-center gap-2 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-slate-800">{task.title}</p>
                  <p className="text-xs text-slate-500">{task.skill ? t(skillKey(task.skill)) : ""}{task.skill ? " · " : ""}{task.est_hours} h</p>
                </div>
                <button type="button" onClick={() => vote(task.id, "wanted")} title={t("pq_wanted")}
                  className={clsx("rounded-md p-1.5 transition", a.wanted_tasks.includes(task.id) ? "bg-emerald-500 text-white" : "text-slate-400 hover:bg-slate-100")}>
                  <ThumbsUp className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => vote(task.id, "avoided")} title={t("pq_avoided")}
                  className={clsx("rounded-md p-1.5 transition", a.avoided_tasks.includes(task.id) ? "bg-rose-500 text-white" : "text-slate-400 hover:bg-slate-100")}>
                  <ThumbsDown className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">{t("pq_role")}</label>
            <select className="input" value={a.role ?? ""} onChange={(e) => setA({ ...a, role: (e.target.value || null) as Skill | null })}>
              <option value="">{t("pq_none")}</option>
              {SKILLS.map((s) => <option key={s} value={s}>{t(skillKey(s))}</option>)}
            </select>
          </div>
          <div>
            <label className="label">{t("pq_hours")}</label>
            <input type="number" min={1} max={60} className="input" value={a.max_hours_week}
              onChange={(e) => setA({ ...a, max_hours_week: Number(e.target.value) || 1 })} />
          </div>
        </div>

        <div>
          <label className="label">{t("pq_target")}</label>
          <Seg value={a.target} onChange={(v) => setA({ ...a, target: v })}
            options={(["valider", "bien", "max"] as const).map((id) => ({ id, label: t(TARGET_KEY[id]) }))} />
        </div>

        <div>
          <label className="label">{t("pq_unavailable")}</label>
          <div className="flex gap-2">
            <input type="date" className="input w-auto" value={day} max={project.deadline.slice(0, 10)} onChange={(e) => setDay(e.target.value)} />
            <Button type="button" variant="secondary" onClick={() => day && !a.unavailable.includes(day) && setA({ ...a, unavailable: [...a.unavailable, day].sort() })}>
              <Plus className="h-4 w-4" /> {t("pq_add_day")}
            </Button>
          </div>
          {a.unavailable.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {a.unavailable.map((d) => (
                <span key={d} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  {fmtDate(`${d}T12:00:00`)}
                  <button type="button" onClick={() => setA({ ...a, unavailable: a.unavailable.filter((x) => x !== d) })}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="label">{t("pq_buffer")}</label>
          <input type="number" min={0} max={30} className="input w-28" value={a.buffer_days}
            onChange={(e) => setA({ ...a, buffer_days: Math.max(0, Number(e.target.value) || 0) })} />
        </div>
      </div>
    </WideModal>
  );
}
