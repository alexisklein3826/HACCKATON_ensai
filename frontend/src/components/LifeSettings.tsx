import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { lifeApi, type Life } from "../api";
import { useI18n } from "../i18n";
import { Button } from "./ui";

const BREAKS = [0, 15, 30, 45];
const HEAVY = [0, 5, 6, 7];

function Chips<T extends number>({ values, value, onChange, label }: { values: T[]; value: T; onChange: (v: T) => void; label: (v: T) => string }) {
  return (
    <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
      {values.map((v) => (
        <button key={v} type="button" onClick={() => onChange(v)}
          className={clsx("flex-1 rounded-md px-2 py-1.5 transition", value === v ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500")}>
          {label(v)}
        </button>
      ))}
    </div>
  );
}

/** Repas et récupération : le planificateur garde ces moments libres. */
export default function LifeSettings() {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["life"], queryFn: lifeApi.get });
  const [draft, setDraft] = useState<Life | null>(null);
  useEffect(() => { if (data) setDraft(data); }, [data]);
  const save = useMutation({
    mutationFn: () => lifeApi.set(draft!),
    onSuccess: (l) => { qc.setQueryData(["life"], l); qc.invalidateQueries({ queryKey: ["week"] }); toast.success(t("life_saved")); },
    onError: (e) => toast.error(tErr(e)),
  });
  if (!draft) return null;
  const set = (patch: Partial<Life>) => setDraft({ ...draft, ...patch });
  return (
    <div className="grid max-w-xl gap-4">
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">{t("life_lunch")}</span>
          <input className="input" type="time" step={900} value={draft.lunch_time} onChange={(e) => set({ lunch_time: e.target.value })} /></label>
        <label><span className="label">{t("life_dinner")}</span>
          <input className="input" type="time" step={900} value={draft.dinner_time} onChange={(e) => set({ dinner_time: e.target.value })} /></label>
      </div>
      <div>
        <span className="label">{t("life_break")}</span>
        <Chips values={BREAKS} value={draft.class_break} onChange={(v) => set({ class_break: v })}
          label={(v) => (v ? `${v} min` : t("life_none"))} />
      </div>
      <div>
        <span className="label">{t("life_heavy")}</span>
        <Chips values={HEAVY} value={draft.heavy_day as 0 | 5 | 6 | 7} onChange={(v) => set({ heavy_day: v })}
          label={(v) => (v ? t("life_heavy_n", { n: v }) : t("life_none"))} />
        <p className="mt-1 text-xs text-slate-500">{t("life_heavy_hint")}</p>
      </div>
      <Button className="justify-self-start" loading={save.isPending} onClick={() => save.mutate()}>{t("save")}</Button>
    </div>
  );
}
