import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarCheck, CalendarPlus, Sparkles, Star, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { personalApi, type PersonalTask } from "../api";
import { useI18n } from "../i18n";
import { addDays, fmtDate, fmtDayLong, fmtMinutes, fmtTime, fromInputs, toDateInput, toLocalISO } from "../lib/dates";
import { Button, Modal, Spinner } from "./ui";

const DURATIONS = [30, 60, 90, 120];

/** Tâche perso : avancement (minutes faites) + choix du moment où la planifier. */
export default function PersonalPlanModal({ task, onClose }: { task: PersonalTask | null; onClose: () => void }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const est = task?.est_minutes ?? 60;
  const done = task?.done_minutes ?? 0;
  const left = Math.max(0, est - done - (task?.planned_minutes ?? 0)); // ni fait ni encore planifié
  const [doneDraft, setDoneDraft] = useState<number | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 1)));
  const [time, setTime] = useState("18:00");
  useEffect(() => {
    if (!task) return;
    setDoneDraft(null);
    setMinutes(DURATIONS.reduce((best, d) => (Math.abs(d - Math.min(Math.max(left, 30), 120)) < Math.abs(best - Math.min(Math.max(left, 30), 120)) ? d : best), 60));
  }, [task?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: slots, isFetching } = useQuery({
    queryKey: ["personal-slots", task?.id, minutes], enabled: !!task && !task.done,
    queryFn: () => personalApi.slots(task!.id, minutes),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["personal"] });
    qc.invalidateQueries({ queryKey: ["personal-slots"] });
    qc.invalidateQueries({ queryKey: ["events"] });
  };
  const progress = useMutation({
    mutationFn: (m: number) => personalApi.update(task!.id, { done_minutes: m }),
    onSuccess: () => { toast.success(t("progress_saved")); setDoneDraft(null); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const add = useMutation({
    mutationFn: (start: string) => personalApi.schedule(task!.id, { start, minutes }),
    onSuccess: (evs) => { toast.success(t("perso_session_added", { date: `${fmtDate(evs[0].start)} ${fmtTime(evs[0].start)}` })); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const auto = useMutation({
    mutationFn: () => personalApi.schedule(task!.id),
    onSuccess: (evs) => { toast.success(t("planned_n", { n: evs.length })); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });

  if (!task) return null;
  const cur = doneDraft ?? done;

  return (
    <Modal open={!!task} onClose={onClose} title={task.title}>
      <div className="space-y-5">
        {/* Avancement */}
        <div>
          <p className="label">{t("task_progress")}</p>
          <div className="flex items-center gap-3">
            <input type="range" min={0} max={est} step={15} value={cur} aria-label={t("task_progress")}
              onChange={(e) => setDoneDraft(Number(e.target.value))} className="min-w-0 flex-1 accent-brand-600" />
            <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">
              {t("perso_progress_of", { done: fmtMinutes(cur), total: fmtMinutes(est) })}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-slate-500">{t("perso_left", { n: fmtMinutes(Math.max(0, est - cur)) })}</span>
            <Button size="sm" className="ml-auto" disabled={doneDraft === null || doneDraft === done} loading={progress.isPending}
              onClick={() => progress.mutate(cur)}>{t("save")}</Button>
          </div>
        </div>

        {!task.done && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            {task.planned_minutes > 0 && task.next_session && (
              <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                <CalendarCheck className="h-4 w-4 shrink-0" />
                {t("perso_planned", { n: fmtMinutes(task.planned_minutes), date: `${fmtDayLong(task.next_session)} ${fmtTime(task.next_session)}` })}
              </p>
            )}
            <div>
              <p className="label">{t("perso_duration")}</p>
              <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                {DURATIONS.map((d) => (
                  <button key={d} type="button" onClick={() => setMinutes(d)}
                    className={clsx("flex-1 rounded-md px-2 py-1.5 transition", minutes === d ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>
                    {fmtMinutes(d)}
                  </button>
                ))}
              </div>
            </div>

            {/* Créneaux libres proposés */}
            <div>
              <p className="label flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-brand-600" /> {t("perso_suggestions")}</p>
              {isFetching && !slots ? <Spinner /> : slots?.length ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {slots.map((s) => (
                    <button key={s.start} type="button" disabled={add.isPending} onClick={() => add.mutate(s.start)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-slate-200 transition hover:bg-brand-50 hover:ring-brand-300 disabled:opacity-50">
                      <CalendarPlus className="h-4 w-4 shrink-0 text-brand-600" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium capitalize text-slate-800">{fmtDayLong(s.start)}</span>
                        <span className="text-xs text-slate-500">{fmtTime(s.start)} – {fmtTime(s.end)}</span>
                      </span>
                      {s.ideal && <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" aria-label={t("perso_ideal")} />}
                    </button>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-500">{t("perso_no_slot")}</p>}
            </div>

            {/* À l'heure de mon choix */}
            <div>
              <p className="label">{t("perso_custom")}</p>
              <div className="flex flex-wrap items-end gap-2">
                <input className="input w-auto flex-1" type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
                <input className="input w-28" type="time" value={time} step={900} onChange={(e) => setTime(e.target.value)} />
                <Button variant="secondary" loading={add.isPending} disabled={!date || !time}
                  onClick={() => add.mutate(toLocalISO(fromInputs(date, time)))}>
                  <CalendarPlus className="h-4 w-4" /> {t("perso_add_session")}
                </Button>
              </div>
            </div>

            <Button variant="ghost" size="sm" className="text-brand-600" loading={auto.isPending} onClick={() => auto.mutate()}>
              <Wand2 className="h-3.5 w-3.5" /> {t("perso_auto", { n: fmtMinutes(Math.max(15, est - done)) })}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
