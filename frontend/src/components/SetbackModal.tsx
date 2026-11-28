import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, ArrowRight, CheckCircle2, LifeBuoy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { setbackApi, type SetbackResult } from "../api";
import { useI18n } from "../i18n";
import { addDays, fmtH, toDateInput } from "../lib/dates";
import { Avatar, Button, Modal } from "./ui";

/** « Coup dur » : je suis absent -> aperçu de la redistribution équitable, puis application en 1 clic. */
export default function SetbackModal({ projectId, open, onClose }: { projectId: number; open: boolean; onClose: () => void }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const [start, setStart] = useState(toDateInput(new Date()));
  const [end, setEnd] = useState(toDateInput(addDays(new Date(), 2)));
  const [result, setResult] = useState<SetbackResult | null>(null);
  const body = { start, end };

  const preview = useMutation({
    mutationFn: () => setbackApi.preview(projectId, body),
    onSuccess: setResult,
    onError: (e) => toast.error(tErr(e)),
  });
  const apply = useMutation({
    mutationFn: () => setbackApi.apply(projectId, body),
    onSuccess: (r) => {
      toast.success(r.actions.length ? t("setback_applied", { n: r.actions.length }) : t("setback_applied_none"));
      ["project", "health", "events", "notifications"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      close();
    },
    onError: (e) => toast.error(tErr(e)),
  });

  function close() {
    setResult(null);
    onClose();
  }
  const max = Math.max(1, ...(result?.members.flatMap((m) => [m.before, m.after]) ?? [1]));

  return (
    <Modal open={open} onClose={close} title={t("setback_title")}
      footer={<>
        <Button variant="secondary" onClick={close}>{t("cancel")}</Button>
        {result
          ? <Button loading={apply.isPending} onClick={() => apply.mutate()}><CheckCircle2 className="h-4 w-4" /> {t("setback_apply")}</Button>
          : <Button loading={preview.isPending} disabled={!start || !end || end < start} onClick={() => preview.mutate()}>
              <LifeBuoy className="h-4 w-4" /> {t("setback_compute")}
            </Button>}
      </>}>
      <p className="text-sm text-slate-600">{t("setback_intro")}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <label>
          <span className="label">{t("setback_from")}</span>
          <input className="input" type="date" value={start} onChange={(e) => { setStart(e.target.value); setResult(null); }} />
        </label>
        <label>
          <span className="label">{t("setback_to")}</span>
          <input className="input" type="date" value={end} min={start} onChange={(e) => { setEnd(e.target.value); setResult(null); }} />
        </label>
      </div>

      {result && (
        <div className="mt-5 space-y-4">
          {!result.actions.length ? (
            <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> {t("setback_none")}
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-slate-800">{t("setback_lost", { n: fmtH(result.lost_hours) })}</p>
              <ul className="space-y-2">
                {result.actions.map((a) => (
                  <li key={a.task_id} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{a.title}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
                    <Avatar user={a.to} size={6} />
                    <span className="shrink-0 text-slate-700">
                      {t(a.kind === "help" ? "setback_help" : "setback_transfer", { name: a.to.display_name })}
                    </span>
                    <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700">{fmtH(a.hours)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div>
            <p className="label">{t("setback_load")}</p>
            <div className="space-y-2">
              {result.members.map((m) => (
                <div key={m.user.id} className="flex items-center gap-2.5 text-sm">
                  <Avatar user={m.user} size={6} />
                  <span className="w-20 shrink-0 truncate text-slate-700">{m.user.display_name}</span>
                  <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${(m.before / max) * 100}%` }} />
                    <div className={clsx("absolute inset-y-0 left-0 rounded-full", m.after > m.before ? "bg-brand-500" : "bg-brand-300")}
                      style={{ width: `${(m.after / max) * 100}%` }} />
                  </div>
                  <span className="w-24 shrink-0 text-right text-xs tabular-nums text-slate-500">{fmtH(m.before)} → {fmtH(m.after)}</span>
                </div>
              ))}
            </div>
          </div>
          {!result.feasible && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {t("setback_unfeasible", { n: fmtH(result.unplaced_hours) })}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
