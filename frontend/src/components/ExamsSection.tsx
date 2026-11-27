import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { GraduationCap, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, examApi, type Exam } from "../api";
import { useI18n, type Key } from "../i18n";
import { SLOT } from "../lib/agenda";
import { addDays, fmtDate, fmtDayLong, fmtH, fmtTime, fromInputs, toDateInput, toLocalISO, toTimeInput } from "../lib/dates";
import { Button, Card, ProgressBar } from "./ui";

const TEAL = SLOT.revision.fallback;
const DIFF: Record<number, { label: Key; hours: number }> = {
  1: { label: "exam_diff_1", hours: 4 }, 2: { label: "exam_diff_2", hours: 8 }, 3: { label: "exam_diff_3", hours: 12 },
};

function ExamCard({ exam }: { exam: Exam }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [edit, setEdit] = useState(false);
  const [hours, setHours] = useState(String(exam.prep_hours));
  const [date, setDate] = useState(toDateInput(new Date(exam.date)));
  const [time, setTime] = useState(toTimeInput(new Date(exam.date)));
  const refresh = () => { qc.invalidateQueries({ queryKey: ["exams"] }); qc.invalidateQueries({ queryKey: ["events"] }); };
  const update = useMutation({
    mutationFn: () => examApi.update(exam.id, { prep_hours: Number(hours.replace(",", ".")), date: toLocalISO(fromInputs(date, time)) }),
    onSuccess: (x) => { toast.success(t("exam_updated", { n: x.sessions })); setEdit(false); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const openEdit = () => {
    setHours(String(exam.prep_hours));
    setDate(toDateInput(new Date(exam.date)));
    setTime(toTimeInput(new Date(exam.date)));
    setEdit(true);
  };
  const validHours = Number(hours.replace(",", ".")) > 0 && Number(hours.replace(",", ".")) <= 100;
  const reschedule = useMutation({
    mutationFn: () => examApi.reschedule(exam.id),
    onSuccess: () => { toast.success(t("exam_rescheduled")); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const remove = useMutation({
    mutationFn: () => examApi.remove(exam.id),
    onSuccess: () => { toast.success(t("exam_deleted")); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const urgent = exam.days_left <= 2;
  return (
    <Card accent className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <div className={clsx("flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl text-sm font-bold text-white",
          urgent && "ring-2 ring-rose-300")} style={{ background: TEAL }}>
          {exam.days_left > 0 ? t("d_minus", { n: exam.days_left }) : t("exam_today")}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-800" title={exam.subject}>{exam.subject}</p>
          <p className="text-xs text-slate-500">
            {fmtDayLong(exam.date)} · {fmtTime(exam.date)} · {t(DIFF[exam.difficulty].label)}
          </p>
        </div>
      </div>
      {edit ? (
        <form className="grid grid-cols-2 gap-2" onSubmit={(e) => { e.preventDefault(); if (validHours) update.mutate(); }}>
          <label className="col-span-2">
            <span className="label">{t("exam_hours")}</span>
            <div className="flex items-center gap-2">
              <input className="input w-24" type="number" min={0.5} max={100} step={0.5} value={hours} autoFocus
                onChange={(e) => setHours(e.target.value)} />
              <span className="text-xs text-slate-500">{t("exam_hours_done", { n: fmtH(exam.done_hours) })}</span>
            </div>
          </label>
          <label>
            <span className="label">{t("exam_date")}</span>
            <input className="input" type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label>
            <span className="label">{t("exam_time")}</span>
            <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
          </label>
          <div className="col-span-2 flex justify-end gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setEdit(false)}>{t("cancel")}</Button>
            <Button type="submit" size="sm" loading={update.isPending} disabled={!validHours}>{t("save")}</Button>
          </div>
        </form>
      ) : (<>
      <div>
        <div className="mb-1 flex justify-between text-xs text-slate-500">
          <span>{t("exam_progress", { done: fmtH(exam.done_hours), total: fmtH(exam.prep_hours) })}</span>
          <span>{t("exam_sessions", { n: exam.sessions })}</span>
        </div>
        <ProgressBar value={exam.prep_hours ? exam.done_hours / exam.prep_hours : 0} color="bg-teal-500" />
      </div>
      {exam.next_session && (
        <p className="text-xs text-slate-600">{t("exam_next", { date: `${fmtDate(exam.next_session)} ${fmtTime(exam.next_session)}` })}</p>
      )}
      {exam.planned_hours + 0.25 < exam.prep_hours && (
        <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{t("exam_short", { n: fmtH(exam.planned_hours) })}</p>
      )}
      </>)}
      {!edit && <div className="mt-auto flex gap-2">
        <Button size="sm" variant="secondary" onClick={openEdit}>
          <Pencil className="h-3.5 w-3.5" /> {t("edit")}
        </Button>
        <Button size="sm" variant="secondary" loading={reschedule.isPending} onClick={() => reschedule.mutate()}>
          <RefreshCw className="h-3.5 w-3.5" /> {t("exam_reschedule")}
        </Button>
        <Button size="sm" variant="ghost" className={clsx("ml-auto", confirm ? "bg-rose-50 text-rose-600" : "text-slate-400 hover:text-rose-600")}
          loading={remove.isPending} onClick={() => (confirm ? remove.mutate() : setConfirm(true))} onBlur={() => setConfirm(false)}>
          <Trash2 className="h-3.5 w-3.5" /> {confirm && t("exam_confirm_delete")}
        </Button>
      </div>}
    </Card>
  );
}

export default function ExamsSection() {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data: exams = [] } = useQuery({ queryKey: ["exams"], queryFn: examApi.list });
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 7)));
  const [time, setTime] = useState("09:00");
  const [difficulty, setDifficulty] = useState(2);
  const [hours, setHours] = useState("");

  // matières suggérées : celles des cours de l'agenda (2 mois)
  const { data: events = [] } = useQuery({
    queryKey: ["events", "subjects"], enabled: open, staleTime: 10 * 60_000,
    queryFn: () => api.events.list(toLocalISO(addDays(new Date(), -30)), toLocalISO(addDays(new Date(), 60))),
  });
  const subjects = useMemo(() => [...new Set(events.filter((e) => e.kind === "cours" && e.subject).map((e) => e.subject!))].sort(), [events]);

  const create = useMutation({
    mutationFn: () => examApi.create({
      subject: subject.trim(), date: toLocalISO(fromInputs(date, time)), difficulty,
      prep_hours: hours ? Number(hours.replace(",", ".")) : null,
    }),
    onSuccess: (x) => {
      toast.success(t("exam_added", { n: x.sessions }));
      qc.invalidateQueries({ queryKey: ["exams"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      setOpen(false); setSubject(""); setHours("");
    },
    onError: (e) => toast.error(tErr(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (subject.trim()) create.mutate(); };

  return (
    <section className="mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-800">
            <GraduationCap className="h-4 w-4" style={{ color: TEAL }} /> {t("exams_title")}
          </h2>
          <p className="text-xs text-slate-500">{t("exams_sub")}</p>
        </div>
        {!open && <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> {t("exam_add")}</Button>}
      </div>

      {open && (
        <Card className="mb-3 p-4">
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="sm:col-span-2">
              <span className="label">{t("exam_subject")}</span>
              <input className="input" list="exam-subjects" value={subject} onChange={(e) => setSubject(e.target.value)} required autoFocus />
              <datalist id="exam-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
            </label>
            <label>
              <span className="label">{t("exam_date")}</span>
              <input className="input" type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label>
              <span className="label">{t("exam_time")}</span>
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
            </label>
            <div className="sm:col-span-2">
              <span className="label">{t("exam_difficulty")}</span>
              <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                {[1, 2, 3].map((d) => (
                  <button key={d} type="button" onClick={() => setDifficulty(d)}
                    className={clsx("flex-1 rounded-md px-3 py-1.5 transition", difficulty === d ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>
                    {t(DIFF[d].label)}
                  </button>
                ))}
              </div>
            </div>
            <label>
              <span className="label">{t("exam_hours")}</span>
              <input className="input" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)}
                placeholder={t("exam_hours_auto", { n: fmtH(DIFF[difficulty].hours) })} />
            </label>
            <div className="flex items-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t("cancel")}</Button>
              <Button type="submit" loading={create.isPending} className="flex-1">{t("exam_create")}</Button>
            </div>
          </form>
        </Card>
      )}

      {exams.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{exams.map((x) => <ExamCard key={x.id} exam={x} />)}</div>
      ) : !open && <p className="rounded-xl border border-dashed border-slate-300 py-5 text-center text-sm text-slate-500">{t("exam_none")}</p>}
    </section>
  );
}
