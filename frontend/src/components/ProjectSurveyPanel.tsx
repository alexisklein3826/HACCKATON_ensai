import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, CalendarClock, CheckCircle2, Circle, ClipboardList, Lock, Unlock, Users } from "lucide-react";
import { useState } from "react";
import { surveyApi, type Group, type Project } from "../api";
import { useI18n } from "../i18n";
import { fmtDate, fmtH } from "../lib/dates";
import { FREQ_KEY, MODE_KEY, TARGET_KEY, WORK_MODE_KEY } from "../lib/survey";
import ProjectSurvey from "./ProjectSurvey";
import TaskEditor from "./TaskEditor";
import { Avatar, AvatarStack, Button, Card, MoreButton } from "./ui";

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={clsx("flex items-center gap-1 text-[11px]", ok ? "text-emerald-600" : "text-slate-400")}>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />} {label}
    </span>
  );
}

/** Questionnaire du projet : qui a répondu, charte, et rétroplanning débloqué quand tout le groupe a répondu */
export default function ProjectSurveyPanel({ project, group, me }: { project: Project; group: Group; me: number }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { data } = useQuery({ queryKey: ["answers", project.id], queryFn: () => surveyApi.answers(project.id) });
  if (!data) return null;

  const draft = project.status === "draft";
  const done = data.members.filter((m) => m.answered && m.has_profile).length;
  const missing = data.members.filter((m) => !m.answered || !m.has_profile);
  const mine = data.members.find((m) => m.user.id === me);
  const c = data.charter;

  return (
    <>
      {mine && !mine.answered && (
        <Card className="mb-4 flex flex-wrap items-center gap-3 border-brand-300 bg-brand-50 p-4">
          <ClipboardList className="h-5 w-5 text-brand-700" />
          <p className="flex-1 text-sm font-medium text-brand-700">{t("pending_banner", { title: project.title })}</p>
          <Button onClick={() => setOpen(true)}>{t("pending_cta")}</Button>
        </Card>
      )}

      {!draft && !expanded ? (
        <Card className="mb-6 flex flex-wrap items-center gap-3 p-4">
          <AvatarStack users={data.members.map((m) => m.user)} max={5} />
          <span className="text-sm font-medium text-slate-700">{t("answered_n", { n: done, total: data.members.length })}</span>
          <span className="text-sm text-slate-500">· {t("charter_internal", { date: fmtDate(c.internal_deadline), n: c.buffer_days })}</span>
          {c.divergent && <AlertTriangle className="h-4 w-4 text-amber-500" />}
          <MoreButton className="ml-auto" open={false} onClick={() => setExpanded(true)} />
        </Card>
      ) : (
      <Card className="mb-6 grid gap-5 p-5 md:grid-cols-2">
        <div>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Users className="h-4 w-4" /> {t("answered_n", { n: done, total: data.members.length })}
            </h3>
            {mine?.answered && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{t("my_answers")}</Button>}
          </div>
          <div className="space-y-2">
            {data.members.map((m) => (
              <div key={m.user.id} className="flex items-center gap-2">
                <Avatar user={m.user} size={6} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">{m.user.display_name}</span>
                <Check ok={m.has_profile} label={t("status_profile")} />
                <Check ok={m.answered} label={t("status_answer")} />
              </div>
            ))}
          </div>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-700">{t("charter_title")}</h3>
          <ul className="space-y-1 text-sm text-slate-600">
            <li>🗓️ {t("charter_meetings", { freq: t(FREQ_KEY[c.meeting_freq] ?? "freq_1sem"), mode: t(MODE_KEY[c.meeting_mode] ?? "mode_indifferent") })}</li>
            <li className="flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {t("charter_internal", { date: fmtDate(c.internal_deadline), n: c.buffer_days })}</li>
            <li>⏱️ {t("charter_capacity", { h: fmtH(c.capacity_week) })}</li>
            {Object.keys(c.targets).length > 0 && (
              <li>🎯 {t("charter_targets")} : {Object.entries(c.targets).map(([k, n]) => `${t(TARGET_KEY[k])} ×${n}`).join(" · ")}</li>
            )}
            {Object.keys(c.work_modes ?? {}).length > 0 && (
              <li>🤝 {t("charter_modes")} : {Object.entries(c.work_modes).map(([k, n]) => `${t(WORK_MODE_KEY[k])} ×${n}`).join(" · ")}</li>
            )}
          </ul>
          {c.divergent && (
            <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {t("charter_divergent")}
            </p>
          )}
          {c.notes?.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{t("charter_notes")}</p>
              <ul className="space-y-1 text-xs text-slate-600">
                {c.notes.map((n) => <li key={n.name}><b>{n.name}</b> : {n.note}</li>)}
              </ul>
            </div>
          )}
        </div>
        {!draft && <MoreButton className="md:col-span-2" open onClick={() => setExpanded(false)} />}
      </Card>
      )}

      {draft && (data.ready ? (
        <>
          <p className="mb-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
            <Unlock className="h-4 w-4" /> {t("ready_ok")}
          </p>
          <TaskEditor group={group} project={project} />
        </>
      ) : (
        <Card className="mb-6 flex flex-wrap items-center gap-3 border-dashed p-5">
          <Lock className="h-5 w-5 text-slate-400" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-700">{t("locked_info")}</p>
            <p className="text-xs text-slate-500">{t("waiting_for", { names: missing.map((m) => m.user.display_name).join(", ") })}</p>
          </div>
        </Card>
      ))}

      <ProjectSurvey project={project} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
