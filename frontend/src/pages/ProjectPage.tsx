import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, ChevronLeft, LifeBuoy, ChevronRight, Clock, FileBarChart, MessageCircle, MessagesSquare, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { api, collabApi, type Alert, type Group, type Task, type TaskStatus } from "../api";
import ActivityFeed from "../components/ActivityFeed";
import ChallengesStrip from "../components/ChallengesStrip";
import SetbackModal from "../components/SetbackModal";
import PollsPanel from "../components/PollsPanel";
import ProjectSurveyPanel from "../components/ProjectSurveyPanel";
import PeoplePicker from "../components/PeoplePicker";
import TaskModal from "../components/TaskModal";
import ScheduleGauge from "../components/ScheduleGauge";
import { useAuth } from "../auth";
import { Avatar, AvatarStack, Button, Card, ErrorState, Modal, MoreButton, PageHeader, ProgressBar, Spinner } from "../components/ui";
import { useI18n, type Key } from "../i18n";
import { PROJECT_TYPES, SCHEDULE_STATUS, STATUS } from "../lib/constants";
import { daysUntil, fmtDate, fmtH } from "../lib/dates";
import { useTheme } from "../theme";

const ORDER: TaskStatus[] = ["todo", "doing", "done"];

function TaskCard({ task, group, onChange, onOpen, onPeople }: {
  task: Task; group: Group; onChange: (patch: { status?: TaskStatus; assignee_id?: number | null }) => void; onOpen: () => void;
  onPeople: (ids: number[]) => void;
}) {
  const { t } = useI18n();
  const idx = ORDER.indexOf(task.status);
  const late = task.status !== "done" && new Date(task.due) < new Date();
  const people = [task.assignee_id, ...(task.members ?? [])].filter((x): x is number => x != null);
  return (
    <Card className={clsx("p-3", late && "border-rose-200 bg-rose-50/40")}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{task.phase}</p>
      <button onClick={onOpen} className="mt-0.5 block text-left text-sm font-medium text-slate-800 hover:text-brand-700">{task.title}</button>
      <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{fmtH(task.est_hours)}</span>
        <span className={clsx(late && "font-semibold text-rose-600")}>{late ? t("late_prefix") : t("before_prefix")}{fmtDate(task.due)}</span>
        <button onClick={onOpen} title={t("task_comments")}
          className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-600">
          <MessageCircle className="h-3.5 w-3.5" />{task.comments_count ? <span className="font-semibold">{task.comments_count}</span> : null}
        </button>
      </div>
      {task.status !== "done" && !!task.done_hours && (
        <button onClick={onOpen} className="mt-2 flex w-full items-center gap-2" title={t("task_progress")}>
          <ProgressBar value={task.done_hours / task.est_hours} className="h-1.5" />
          <span className="shrink-0 text-[11px] tabular-nums text-slate-500">{fmtH(task.done_hours)} / {fmtH(task.est_hours)}</span>
        </button>
      )}
      <div className="mt-3 flex items-center gap-2">
        <div className="flex-1" title={t("people_pick")}>
          <PeoplePicker members={group.members} value={people} onChange={onPeople} />
        </div>
        <div className="flex">
          <button disabled={idx === 0} onClick={() => onChange({ status: ORDER[idx - 1] })} title={t("move_back")}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <button disabled={idx === 2} onClick={() => onChange({ status: ORDER[idx + 1] })} title={t("move_forward")}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
    </Card>
  );
}

export default function ProjectPage() {
  const projectId = Number(useParams().projectId);
  const qc = useQueryClient();
  const { theme } = useTheme();
  const { t, tErr } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [setback, setSetback] = useState(false);
  const [moreAlerts, setMoreAlerts] = useState(false);
  const [moreDone, setMoreDone] = useState(false);
  const [params, setParams] = useSearchParams();
  const openTaskId = Number(params.get("tache")) || null;
  const pollId = Number(params.get("sondage")) || null;
  const openTask = (id: number | null) => setParams(id ? { tache: String(id) } : {}, { replace: true });

  const { data: project, isLoading, error: projectError, refetch } = useQuery({ queryKey: ["project", projectId], queryFn: () => api.projects.get(projectId) });
  const { data: group } = useQuery({
    queryKey: ["group", project?.group_id], queryFn: () => api.groups.get(project!.group_id), enabled: !!project,
  });
  const { data: health } = useQuery({ queryKey: ["health", projectId], queryFn: () => api.projects.health(projectId) });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: { status?: TaskStatus; assignee_id?: number | null } }) =>
      api.projects.updateTask(id, patch),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["health", projectId] });
      qc.invalidateQueries({ queryKey: ["events"] });
      if (v.patch.status === "done") toast.success(t("task_done_toast"));
      if ("assignee_id" in v.patch) toast.success(t("task_reassigned"));
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const people = useMutation({
    mutationFn: ({ id, ids }: { id: number; ids: number[] }) => collabApi.setPeople(id, ids),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["project", projectId] });
      qc.invalidateQueries({ queryKey: ["health", projectId] });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast.success(t("task_reassigned"));
    },
    onError: (e) => toast.error(tErr(e)),
  });
  const remove = useMutation({
    mutationFn: () => api.projects.remove(projectId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast.success(t("project_deleted"));
      navigate(`/groupes/${project!.group_id}`);
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const alertText = (a: Alert) => t(`alert_${a.code}` as Key, Object.fromEntries(Object.entries(a.params)
    .map(([k, v]) => [k, (k === "hours" || k === "avg") && typeof v === "number" ? fmtH(v) : v])));

  if (projectError) return <ErrorState error={projectError} onRetry={refetch} />;
  if (isLoading || !project || !group) return <Spinner />;
  const canDelete = project.created_by === user?.id || group.created_by === user?.id;
  const ty = PROJECT_TYPES[project.type];
  const days = daysUntil(project.deadline);
  const w = health && SCHEDULE_STATUS[health.weather];
  const left = days > 0 ? t("d_minus", { n: days }) : days === 0 ? t("due_today") : t("deadline_passed");

  return (
    <>
      <PageHeader
        back={{ to: `/groupes/${group.id}`, label: group.name }}
        title={project.title}
        subtitle={`${ty.emoji} ${t("project_sub", { type: t(ty.label), date: fmtDate(project.deadline), left })}`}
        actions={<>
          {project.status !== "draft" && group.members.some((m) => m.id === user?.id) && (
            <Button variant="secondary" onClick={() => setSetback(true)} title={t("setback_hint")}>
              <LifeBuoy className="h-4 w-4" /> {t("setback_btn")}
            </Button>
          )}
          {project.status !== "draft" && (
            <Button variant="secondary" onClick={() => navigate(`/projets/${project.id}/bilan`)}><FileBarChart className="h-4 w-4" /> {t("report_btn")}</Button>
          )}
          {canDelete && <Button variant="secondary" className="text-rose-600" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> {t("delete")}</Button>}
        </>}
      />

      {user && <ProjectSurveyPanel project={project} group={group} me={user.id} />}

      <PollsPanel projectId={project.id} highlightId={pollId} />

      {project.status !== "draft" && health && w && (
        <div className="mb-8 grid gap-4 lg:grid-cols-2">
          <Card accent className="p-5">
            <div className="flex items-center gap-3">
              <p className="text-sm font-semibold text-slate-500">{t("schedule_title")}</p>
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${w.tone}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${w.dot}`} /> {t(w.label)}
              </span>
            </div>
            <div className="mt-2"><ScheduleGauge health={health} /></div>
          </Card>

          <Card accent className="p-5">
            <p className="text-sm font-semibold text-slate-500">{t("equity_title")}</p>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={health.members.map((m) => ({ name: m.display_name.split(" ")[0], assigned: Math.round(m.hours_assigned * 2) / 2, done: Math.round(m.hours_done * 2) / 2 }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.chart.grid} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "rgb(var(--slate-500))" }} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={28} tick={{ fill: "rgb(var(--slate-500))" }} />
                  <Tooltip cursor={{ fill: "rgb(var(--slate-100))" }}
                    contentStyle={{ background: "rgb(var(--surface))", border: "1px solid rgb(var(--slate-200))", borderRadius: 8, color: "rgb(var(--slate-800))" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="assigned" name={t("chart_assigned")} fill={theme.chart.light} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="done" name={t("chart_done")} fill={theme.chart.strong} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {health.alerts.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {health.alerts.slice(0, moreAlerts ? undefined : 1).map((a, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {alertText(a)}
                  </li>
                ))}
                {health.alerts.length > 1 && (
                  <li><MoreButton open={moreAlerts} count={health.alerts.length - 1} onClick={() => setMoreAlerts(!moreAlerts)} /></li>
                )}
              </ul>
            ) : <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{t("all_good")}</p>}
          </Card>
        </div>
      )}

      {project.status !== "draft" && <ChallengesStrip projectId={project.id} />}

      <div className={clsx("grid gap-4 md:grid-cols-3", project.status === "draft" && "hidden")}>
        {ORDER.map((status) => {
          const col = project.tasks.filter((x) => x.status === status);
          return (
            <div key={status} className="rounded-xl bg-slate-100/70 p-3">
              <p className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold text-slate-700">
                <span className={clsx("h-2 w-2 rounded-full", STATUS[status].dot)} /> {t(STATUS[status].label)}
                <span className="ml-auto rounded-full bg-surface px-2 text-xs text-slate-500">{col.length}</span>
              </p>
              <div className="space-y-2">
                {(status === "done" && !moreDone ? col.slice(-3) : col).map((task) => (
                  <TaskCard key={task.id} task={task} group={group} onChange={(patch) => update.mutate({ id: task.id, patch })}
                    onOpen={() => openTask(task.id)} onPeople={(ids) => people.mutate({ id: task.id, ids })} />
                ))}
                {!col.length && <p className="py-6 text-center text-xs text-slate-400">{t("empty_col")}</p>}
                {status === "done" && col.length > 3 && (
                  <MoreButton className="px-1" open={moreDone} count={col.length - 3} onClick={() => setMoreDone(!moreDone)} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {project.status !== "draft" && <ActivityFeed projectId={project.id} onOpenTask={openTask} />}

      <Link to={`/groupes/${group.id}?tab=discussion&projet=${project.id}`}
        className="mt-8 flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-4 text-sm font-semibold text-brand-600 hover:bg-slate-100">
        <MessagesSquare className="h-4 w-4" /> {t("chat_open_project")}
      </Link>

      <SetbackModal projectId={project.id} open={setback} onClose={() => setSetback(false)} />

      <TaskModal task={project.tasks.find((x) => x.id === openTaskId) ?? null} group={group} projectId={project.id}
        onClose={() => openTask(null)} />

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t("delete_project_q")}
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>{t("cancel")}</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>{t("delete")}</Button>
        </>}>
        <p className="text-sm text-slate-600">{t("delete_project_text")}</p>
      </Modal>
    </>
  );
}
