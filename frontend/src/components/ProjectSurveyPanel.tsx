import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, Users, Wand2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { surveyApi, type Project } from "../api";
import { useI18n } from "../i18n";
import { fmtDate } from "../lib/dates";
import { FREQ_KEY, MODE_KEY, TARGET_KEY } from "../lib/survey";
import ProjectSurvey from "./ProjectSurvey";
import { Avatar, Button, Card } from "./ui";

/** Bloc « questionnaire » d'un projet : qui a répondu, charte, mes réponses, Répartir et valider */
export default function ProjectSurveyPanel({ project, me }: { project: Project; me: number }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data } = useQuery({ queryKey: ["answers", project.id], queryFn: () => surveyApi.answers(project.id) });

  const activate = useMutation({
    mutationFn: () => surveyApi.activate(project.id),
    onSuccess: () => {
      toast.success(t("distributed"));
      ["project", "projects", "health", "events", "answers"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error(tErr(e)),
  });

  if (!data) return null;
  const answered = data.members.filter((m) => m.answered).length;
  const mine = data.members.find((m) => m.user.id === me);
  const c = data.charter;
  const draft = project.status === "draft";

  return (
    <>
      {draft && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-amber-200 bg-amber-50/60 p-4">
          <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold uppercase text-white">{t("draft_badge")}</span>
          <p className="flex-1 text-sm text-amber-800">{t("draft_info")}</p>
          <Button loading={activate.isPending} onClick={() => activate.mutate()}><Wand2 className="h-4 w-4" /> {t("distribute")}</Button>
        </Card>
      )}
      {mine && !mine.answered && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-brand-300 bg-brand-50 p-4">
          <ClipboardList className="h-5 w-5 text-brand-700" />
          <p className="flex-1 text-sm font-medium text-brand-700">{t("pending_banner", { title: project.title })}</p>
          <Button onClick={() => setOpen(true)}>{t("pending_cta")}</Button>
        </Card>
      )}

      <Card className="mb-6 grid gap-4 p-5 md:grid-cols-2">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Users className="h-4 w-4" /> {t("answered_n", { n: answered, total: data.members.length })}</h3>
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{t("my_answers")}</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.members.map((m) => (
              <span key={m.user.id} className="flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-medium text-slate-700">
                <Avatar user={m.user} size={6} /> {m.user.display_name.split(" ")[0]}
                {m.answered ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <span className="text-slate-400">…</span>}
              </span>
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">{t("charter_title")}</h3>
          <ul className="space-y-1 text-sm text-slate-600">
            <li>🗓️ {t("charter_meetings", { freq: t(FREQ_KEY[c.meeting_freq] ?? "freq_1sem"), mode: t(MODE_KEY[c.meeting_mode] ?? "mode_indifferent") })}</li>
            <li className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {t("charter_internal", { date: fmtDate(c.internal_deadline), n: c.buffer_days })}</li>
            <li>⏱️ {t("charter_capacity", { h: c.capacity_week })}</li>
            {Object.keys(c.targets).length > 0 && (
              <li>🎯 {t("charter_targets")} : {Object.entries(c.targets).map(([k, n]) => `${t(TARGET_KEY[k])} ×${n}`).join(" · ")}</li>
            )}
          </ul>
          {c.divergent && (
            <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {t("charter_divergent")}
            </p>
          )}
        </div>
      </Card>

      <ProjectSurvey project={project} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
