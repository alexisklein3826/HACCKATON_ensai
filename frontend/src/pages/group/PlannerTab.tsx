import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Send, Sparkles } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { surveyApi, type Group, type ProjectType } from "../../api";
import { Button, Card } from "../../components/ui";
import { useI18n } from "../../i18n";
import { PROJECT_TYPES } from "../../lib/constants";
import { addDays, fmtDay, fromInputs, toDateInput, toLocalISO } from "../../lib/dates";

/** Étape 1 : on crée le projet (brouillon) et le questionnaire part au groupe.
 *  Le rétroplanning se construit ensuite sur la page du projet, quand tout le monde a répondu. */
export default function PlannerTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t, tErr } = useI18n();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<ProjectType>("rapport");
  const [date, setDate] = useState(toDateInput(addDays(new Date(), 14)));
  const [time, setTime] = useState("23:59");

  const create = useMutation({
    mutationFn: () => surveyApi.createProject(group.id, {
      title, type, deadline: toLocalISO(fromInputs(date, time)), tasks: [], status: "draft",
    }),
    onSuccess: (p) => {
      ["projects", "pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success(t("draft_created"));
      navigate(`/projets/${p.id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });

  return (
    <Card className="mx-auto max-w-2xl p-6">
      <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-900"><Sparkles className="h-5 w-5 text-brand-600" /> {t("planner_title")}</h3>
      <p className="mt-1 text-sm text-slate-500">{t("pl_create_help")}</p>
      <form className="mt-6 space-y-5" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">{t("due_date")}</label>
            <input type="date" className="input" required value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
            <p className="mt-1 text-xs capitalize text-slate-500">{date && fmtDay(fromInputs(date, "12:00"))}</p>
          </div>
          <div>
            <label className="label">{t("due_time")}</label>
            <input type="time" className="input" required value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        <Button type="submit" className="w-full" loading={create.isPending}><Send className="h-4 w-4" /> {t("pl_create_draft")}</Button>
      </form>
    </Card>
  );
}
