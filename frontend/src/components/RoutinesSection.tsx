import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { lifeApi, type Routine } from "../api";
import { useI18n, type Key } from "../i18n";
import { Button } from "./ui";

const KINDS: { id: Routine["kind"]; label: Key }[] = [
  { id: "sport", label: "routine_sport" }, { id: "job", label: "routine_job" }, { id: "asso", label: "routine_asso" },
  { id: "trajet", label: "routine_trajet" }, { id: "autre", label: "routine_autre" },
];
const DAYS: Key[] = ["day_0", "day_1", "day_2", "day_3", "day_4", "day_5", "day_6"];

/** Activités récurrentes : posées chaque semaine dans l'agenda, jamais utilisées pour planifier. */
export default function RoutinesSection() {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data: routines = [] } = useQuery({ queryKey: ["routines"], queryFn: lifeApi.routines });
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Routine["kind"]>("sport");
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("19:30");
  const refresh = () => ["routines", "events", "week", "personal-slots"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const add = useMutation({
    mutationFn: () => lifeApi.addRoutine({ title: title.trim(), kind, days, start, end }),
    onSuccess: () => { toast.success(t("routine_added")); setTitle(""); setDays([]); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const remove = useMutation({ mutationFn: lifeApi.removeRoutine, onSuccess: refresh, onError: (e) => toast.error(tErr(e)) });
  const dayList = (ds: number[]) => ds.map((d) => t(DAYS[d])).join(", ");

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !days.length) return toast.error(t("routine_missing"));
    add.mutate();
  }

  return (
    <div className="space-y-4">
      {routines.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {routines.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{t(KINDS.find((k) => k.id === r.kind)!.label)}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{r.title}</span>
              <span className="shrink-0 text-xs text-slate-500">{dayList(r.days)} · {r.start}–{r.end}</span>
              <button onClick={() => remove.mutate(r.id)} title={t("delete")} className="rounded-md p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="grid max-w-xl gap-3">
        <div className="grid grid-cols-3 gap-2">
          <input className="input col-span-2" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder={t("routine_title_ph")} />
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as Routine["kind"])}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{t(k.label)}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => (
            <button key={d} type="button" aria-pressed={days.includes(i)}
              onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}
              className={clsx("rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition",
                days.includes(i) ? "bg-brand-600 text-onbrand ring-brand-600" : "text-slate-600 ring-slate-200 hover:bg-slate-100")}>
              {t(d)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label><span className="label">{t("routine_from")}</span><input className="input w-28" type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label><span className="label">{t("routine_to")}</span><input className="input w-28" type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
          <Button type="submit" loading={add.isPending}><Plus className="h-4 w-4" /> {t("routine_add")}</Button>
        </div>
      </form>
    </div>
  );
}
