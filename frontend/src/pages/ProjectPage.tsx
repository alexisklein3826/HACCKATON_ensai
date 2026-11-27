import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Clock, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { api, type Group, type Task, type TaskStatus } from "../api";
import { Avatar, Button, Card, Modal, PageHeader, ProgressBar, Spinner } from "../components/ui";
import { PROJECT_TYPES, STATUS, WEATHER } from "../lib/constants";
import { daysUntil, fmtDay } from "../lib/dates";
import { useTheme } from "../theme";

const ORDER: TaskStatus[] = ["todo", "doing", "done"];

function TaskCard({ task, group, onChange }: {
  task: Task; group: Group; onChange: (patch: { status?: TaskStatus; assignee_id?: number | null }) => void;
}) {
  const idx = ORDER.indexOf(task.status);
  const late = task.status !== "done" && new Date(task.due) < new Date();
  const assignee = group.members.find((m) => m.id === task.assignee_id);
  return (
    <Card className={clsx("p-3", late && "border-rose-200 bg-rose-50/40")}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{task.phase}</p>
      <p className="mt-0.5 text-sm font-medium text-slate-800">{task.title}</p>
      <div className="mt-2 flex items-center gap-3 text-xs text-slate-500">
        <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{task.est_hours} h</span>
        <span className={clsx(late && "font-semibold text-rose-600")}>{late ? "En retard · " : "Avant le "}{fmtDay(task.due)}</span>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {assignee ? <Avatar user={assignee} size={6} /> : <span className="h-6 w-6 rounded-full bg-slate-200" />}
        <select className="input flex-1 py-1 text-xs" value={task.assignee_id ?? ""} aria-label="Responsable"
          onChange={(e) => onChange({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
          <option value="">— Personne —</option>
          {group.members.map((m) => <option key={m.id} value={m.id}>{m.display_name}</option>)}
        </select>
        <div className="flex">
          <button disabled={idx === 0} onClick={() => onChange({ status: ORDER[idx - 1] })} title="Reculer"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <button disabled={idx === 2} onClick={() => onChange({ status: ORDER[idx + 1] })} title="Avancer"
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
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data: project, isLoading } = useQuery({ queryKey: ["project", projectId], queryFn: () => api.projects.get(projectId) });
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
      if (v.patch.status === "done") toast.success("Bravo, une tâche de moins ✅");
      if ("assignee_id" in v.patch) toast.success("Tâche réassignée : sessions replanifiées dans l'agenda");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const remove = useMutation({
    mutationFn: () => api.projects.remove(projectId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["events"] });
      toast.success("Projet supprimé");
      navigate(`/groupes/${project!.group_id}`);
    },
  });

  if (isLoading || !project || !group) return <Spinner />;
  const t = PROJECT_TYPES[project.type];
  const days = daysUntil(project.deadline);
  const w = health && WEATHER[health.weather];

  return (
    <>
      <Link to={`/groupes/${group.id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> {group.name}
      </Link>
      <PageHeader
        title={project.title}
        subtitle={`${t.emoji} ${t.label} · rendu le ${fmtDay(project.deadline)} · ${days > 0 ? `J-${days}` : days === 0 ? "aujourd'hui" : "échéance dépassée"}`}
        actions={<Button variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Supprimer</Button>}
      />

      {health && w && (
        <div className="mb-8 grid gap-4 lg:grid-cols-3">
          <Card className="p-5">
            <p className="text-sm font-semibold text-slate-500">Météo du projet</p>
            <div className="mt-2 flex items-center gap-3">
              <span className="text-5xl">{w.emoji}</span>
              <div>
                <p className="text-lg font-bold text-slate-900">{w.label}</p>
                <p className="text-sm text-slate-500">{health.days_left} jour(s) restants</p>
              </div>
            </div>
            <div className="mt-5 space-y-3 text-sm">
              <div>
                <div className="mb-1 flex justify-between"><span className="text-slate-600">Avancement réel</span><b>{Math.round(health.progress * 100)} %</b></div>
                <ProgressBar value={health.progress} />
              </div>
              <div>
                <div className="mb-1 flex justify-between"><span className="text-slate-600">Où vous devriez en être</span><b>{Math.round(health.expected_progress * 100)} %</b></div>
                <ProgressBar value={health.expected_progress} color="bg-slate-400" />
              </div>
            </div>
          </Card>

          <Card className="p-5 lg:col-span-2">
            <p className="text-sm font-semibold text-slate-500">Équité de la répartition (heures)</p>
            <div className="mt-2 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={health.members.map((m) => ({ name: m.display_name.split(" ")[0], Assignées: m.hours_assigned, Faites: m.hours_done }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={theme.chart.grid} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "rgb(var(--slate-500))" }} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={28} tick={{ fill: "rgb(var(--slate-500))" }} />
                  <Tooltip cursor={{ fill: "rgb(var(--slate-100))" }} contentStyle={{ background: "rgb(var(--surface))", border: "1px solid rgb(var(--slate-200))", borderRadius: 8, color: "rgb(var(--slate-800))" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Assignées" fill={theme.chart.light} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Faites" fill={theme.chart.strong} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {health.alerts.length > 0 ? (
              <ul className="mt-3 space-y-1.5">
                {health.alerts.map((a) => (
                  <li key={a} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {a}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Rien à signaler : répartition équilibrée et planning tenu 👏</p>}
          </Card>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {ORDER.map((status) => {
          const col = project.tasks.filter((x) => x.status === status);
          return (
            <div key={status} className="rounded-xl bg-slate-100/70 p-3">
              <p className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold text-slate-700">
                <span className={clsx("h-2 w-2 rounded-full", STATUS[status].dot)} /> {STATUS[status].label}
                <span className="ml-auto rounded-full bg-surface px-2 text-xs text-slate-500">{col.length}</span>
              </p>
              <div className="space-y-2">
                {col.map((task) => (
                  <TaskCard key={task.id} task={task} group={group} onChange={(patch) => update.mutate({ id: task.id, patch })} />
                ))}
                {!col.length && <p className="py-6 text-center text-xs text-slate-400">Vide</p>}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Supprimer le projet ?"
        footer={<>
          <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Annuler</Button>
          <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>Supprimer</Button>
        </>}>
        <p className="text-sm text-slate-600">Les tâches et les sessions de travail posées dans les agendas seront supprimées.</p>
      </Modal>
    </>
  );
}
