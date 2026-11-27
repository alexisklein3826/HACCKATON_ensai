import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Moon, Sun, Sunrise, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { surveyApi, type Period, type Profile, type Skill } from "../api";
import { useI18n } from "../i18n";
import { DAYS, PERIODS, SKILLS, dayKey, defaultProfile, periodKey, skillDescKey, skillKey } from "../lib/survey";
import { Button } from "./ui";

/** Fenêtre large (les questionnaires ont besoin de place) */
export function WideModal({ open, onClose, title, subtitle, children, footer }: {
  open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl bg-surface shadow-xl sm:rounded-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="×"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button type="button" key={o.id} onClick={() => onChange(o.id)}
          className={clsx("rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition",
            value === o.id ? "bg-brand-600 text-onbrand ring-brand-600" : "text-slate-600 ring-slate-300 hover:bg-slate-100")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export default function ProfileSurvey({ open, onClose, initial, onLater }: {
  open: boolean; onClose: () => void; initial?: Profile | null; onLater?: () => void;
}) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [p, setP] = useState<Profile>(initial ?? defaultProfile());
  useEffect(() => { if (open) { setP(initial ?? defaultProfile()); setStep(0); } }, [open, initial]);

  const save = useMutation({
    mutationFn: () => surveyApi.saveProfile(p),
    onSuccess: () => { toast.success(t("profile_saved")); qc.invalidateQueries({ queryKey: ["profile"] }); onClose(); },
    onError: (e) => toast.error(tErr(e)),
  });

  const steps = [t("ps_step_skills"), t("ps_step_habits"), t("ps_step_sleep"), t("ps_step_style")];
  const toggle = (list: Skill[], s: Skill) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]);
  const setTaste = (s: Skill, kind: "likes" | "avoids") => {
    const other = kind === "likes" ? "avoids" : "likes";
    setP({ ...p, [kind]: toggle(p[kind], s), [other]: p[other].filter((x) => x !== s) });
  };
  const togglePeriod = (d: number, per: Period) => {
    const availability = p.availability.map((day, i) =>
      i !== d ? day : day.includes(per) ? day.filter((x) => x !== per) : [...day, per]);
    setP({ ...p, availability });
  };

  return (
    <WideModal open={open} onClose={onClose} title={t("ps_title")} subtitle={t("ps_sub")}
      footer={<>
        {onLater && step === 0 && <Button variant="ghost" className="mr-auto" onClick={onLater}>{t("later")}</Button>}
        {step > 0 && <Button variant="secondary" className="mr-auto" onClick={() => setStep(step - 1)}>{t("back")}</Button>}
        {step < 3 ? <Button onClick={() => setStep(step + 1)}>{t("next")}</Button>
          : <Button loading={save.isPending} onClick={() => save.mutate()}>{t("finish")}</Button>}
      </>}>
      {/* Progression */}
      <div className="mb-5 grid grid-cols-4 gap-1.5">
        {steps.map((s, i) => (
          <button key={s} onClick={() => setStep(i)} className="text-left">
            <div className={clsx("h-1.5 rounded-full", i <= step ? "bg-brand-500" : "bg-slate-200")} />
            <p className={clsx("mt-1 truncate text-[11px] font-semibold", i === step ? "text-brand-700" : "text-slate-400")}>{s}</p>
          </button>
        ))}
      </div>

      {step === 0 && (
        <div>
          <p className="mb-3 text-sm text-slate-500">{t("ps_skills_help")}</p>
          <div className="space-y-2">
            {SKILLS.map((s) => (
              <div key={s} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
                <span className="w-44">
                  <span className="block text-sm font-medium text-slate-800">{t(skillKey(s))}</span>
                  <span className="block text-[11px] leading-tight text-slate-500">{t(skillDescKey(s))}</span>
                </span>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" onClick={() => setP({ ...p, skills: { ...p.skills, [s]: n } })}
                      className={clsx("h-7 w-7 rounded-md text-xs font-bold transition",
                        (p.skills[s] ?? 3) >= n ? "bg-brand-600 text-onbrand" : "bg-slate-100 text-slate-400 hover:bg-slate-200")}>
                      {n}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex gap-1">
                  <button type="button" onClick={() => setTaste(s, "likes")}
                    className={clsx("rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition",
                      p.likes.includes(s) ? "bg-emerald-50 text-emerald-700 ring-emerald-300" : "text-slate-500 ring-slate-200 hover:bg-slate-100")}>
                    👍 {t("ps_like")}
                  </button>
                  <button type="button" onClick={() => setTaste(s, "avoids")}
                    className={clsx("rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition",
                      p.avoids.includes(s) ? "bg-rose-50 text-rose-700 ring-rose-300" : "text-slate-500 ring-slate-200 hover:bg-slate-100")}>
                    👎 {t("ps_avoid")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {step === 1 && (
        <div>
          <p className="mb-3 text-sm text-slate-500">{t("ps_habits_help")}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-separate border-spacing-1 text-xs">
              <thead>
                <tr><th />{DAYS.map((d) => <th key={d} className="font-semibold text-slate-500">{t(dayKey(d))}</th>)}</tr>
              </thead>
              <tbody>
                {PERIODS.map((per) => (
                  <tr key={per}>
                    <td className="pr-2 font-medium text-slate-600">{t(periodKey(per))}</td>
                    {DAYS.map((d) => {
                      const on = p.availability[d]?.includes(per);
                      return (
                        <td key={d}>
                          <button type="button" onClick={() => togglePeriod(d, per)}
                            className={clsx("h-9 w-full rounded-lg transition", on ? "bg-brand-500 shadow-sm" : "bg-slate-100 hover:bg-slate-200")}
                            aria-pressed={on} aria-label={`${t(dayKey(d))} ${t(periodKey(per))}`} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500">{t("ps_sleep_help")}</p>
          <div className="grid grid-cols-2 gap-3">
            {(["wake_week", "sleep_week", "wake_weekend", "sleep_weekend"] as const).map((k) => (
              <div key={k}>
                <label className="label">{t(`ps_${k}` as "ps_wake_week")}</label>
                <input type="time" className="input" value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
              </div>
            ))}
          </div>
          <div>
            <label className="label">{t("ps_chrono")}</label>
            <div className="grid grid-cols-3 gap-2">
              {([["matin", Sunrise, "chrono_matin"], ["neutre", Sun, "chrono_neutre"], ["soir", Moon, "chrono_soir"]] as const).map(([id, Icon, key]) => (
                <button type="button" key={id} onClick={() => setP({ ...p, chronotype: id })}
                  className={clsx("flex flex-col items-center gap-1 rounded-xl border p-3 text-sm font-semibold transition",
                    p.chronotype === id ? "border-brand-500 bg-brand-50 text-brand-700 ring-2 ring-brand-500/20" : "border-slate-200 text-slate-600 hover:bg-slate-100")}>
                  <Icon className="h-5 w-5" /> {t(key)}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div>
            <label className="label">{t("ps_mode")}</label>
            <Seg value={p.meeting_mode} onChange={(v) => setP({ ...p, meeting_mode: v })}
              options={(["presentiel", "visio", "indifferent"] as const).map((id) => ({ id, label: t(`mode_${id}`) }))} />
          </div>
          <div>
            <label className="label">{t("ps_freq")}</label>
            <Seg value={p.meeting_freq} onChange={(v) => setP({ ...p, meeting_freq: v })}
              options={([["2/sem", "freq_2sem"], ["1/sem", "freq_1sem"], ["1/2sem", "freq_12sem"], ["demande", "freq_demande"]] as const)
                .map(([id, key]) => ({ id, label: t(key) }))} />
          </div>
          <div>
            <label className="label">{t("ps_contact")}</label>
            <input className="input" value={p.contact} onChange={(e) => setP({ ...p, contact: e.target.value })} placeholder={t("ps_contact_ph")} />
          </div>
        </div>
      )}
    </WideModal>
  );
}
