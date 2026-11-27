import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { surveyApi, type Answer, type Project, type Skill } from "../api";
import { useI18n } from "../i18n";
import { fmtDate, toDateInput } from "../lib/dates";
import { FAMILIARITY_KEY, SKILLS, TARGET_KEY, WORK_MODE_KEY, defaultAnswer, skillKey } from "../lib/survey";
import { Seg, WideModal } from "./ProfileSurvey";
import { Button } from "./ui";

/** Puces de compétences cliquables (sélection multiple) */
function SkillPicker({ value, onChange, max, tone }: { value: Skill[]; onChange: (v: Skill[]) => void; max?: number; tone: "ok" | "no" }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5">
      {SKILLS.map((s) => {
        const on = value.includes(s);
        const full = !on && max !== undefined && value.length >= max;
        return (
          <button type="button" key={s} disabled={full} onClick={() => onChange(on ? value.filter((x) => x !== s) : [...value, s])}
            className={clsx("rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition disabled:opacity-40",
              on ? (tone === "ok" ? "bg-emerald-500 text-white ring-emerald-500" : "bg-rose-500 text-white ring-rose-500")
                : "text-slate-600 ring-slate-300 hover:bg-slate-100")}>
            {t(skillKey(s))}
          </button>
        );
      })}
    </div>
  );
}

/** Questionnaire de projet (générique, rempli AVANT le rétroplanning, pré-rempli depuis le profil) */
export default function ProjectSurvey({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["answer", project.id], queryFn: () => surveyApi.answer(project.id), enabled: open });
  const [a, setA] = useState<Answer>(defaultAnswer());
  const [day, setDay] = useState(toDateInput(new Date()));
  useEffect(() => {
    if (!data) return;
    const merged = { ...defaultAnswer(), ...data };
    if (!data.exists && data.role && !merged.wanted_skills.length) merged.wanted_skills = [data.role];
    setA(merged);
  }, [data]);

  const save = useMutation({
    mutationFn: () => surveyApi.saveAnswer(project.id, { ...a, role: a.wanted_skills[0] ?? null }),
    onSuccess: () => {
      toast.success(t("answer_saved"));
      ["answer", "answers", "pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onClose();
    },
    onError: (e) => toast.error(tErr(e)),
  });

  return (
    <WideModal open={open} onClose={onClose} title={`${t("pq_title")} · ${project.title}`} subtitle={t("pq_sub")}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t("cancel")}</Button>
        <Button loading={save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
      </>}>
      <div className="space-y-5">
        <div>
          <p className="label">{t("pq_wanted_skills")}</p>
          <SkillPicker tone="ok" max={3} value={a.wanted_skills}
            onChange={(v) => setA({ ...a, wanted_skills: v, avoid_skills: a.avoid_skills.filter((x) => !v.includes(x)) })} />
        </div>
        <div>
          <p className="label">{t("pq_avoid_skills")}</p>
          <SkillPicker tone="no" value={a.avoid_skills}
            onChange={(v) => setA({ ...a, avoid_skills: v, wanted_skills: a.wanted_skills.filter((x) => !v.includes(x)) })} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">{t("pq_familiarity")}</label>
            <Seg value={a.familiarity} onChange={(v) => setA({ ...a, familiarity: v })}
              options={(["decouverte", "aise", "expert"] as const).map((id) => ({ id, label: t(FAMILIARITY_KEY[id]) }))} />
          </div>
          <div>
            <label className="label">{t("pq_work_mode")}</label>
            <Seg value={a.work_mode} onChange={(v) => setA({ ...a, work_mode: v })}
              options={(["seul", "binome", "ensemble"] as const).map((id) => ({ id, label: t(WORK_MODE_KEY[id]) }))} />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">{t("pq_hours")}</label>
            <input type="number" min={1} max={60} className="input" value={a.max_hours_week}
              onChange={(e) => setA({ ...a, max_hours_week: Number(e.target.value) || 1 })} />
          </div>
          <div>
            <label className="label">{t("pq_buffer")}</label>
            <input type="number" min={0} max={30} className="input" value={a.buffer_days}
              onChange={(e) => setA({ ...a, buffer_days: Math.max(0, Number(e.target.value) || 0) })} />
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
          <label className="label">{t("pq_note")}</label>
          <textarea className="input min-h-[70px]" maxLength={300} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} placeholder={t("pq_note_ph")} />
        </div>
      </div>
    </WideModal>
  );
}
