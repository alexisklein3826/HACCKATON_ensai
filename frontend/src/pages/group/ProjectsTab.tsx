import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { api, type Group, type Project } from "../../api";
import { Button, Card, EmptyState, ProgressBar, Spinner } from "../../components/ui";
import { useI18n } from "../../i18n";
import { PROJECT_TYPES, SCHEDULE_STATUS } from "../../lib/constants";
import { daysUntil, fmtDate } from "../../lib/dates";

function ProjectCard({ project }: { project: Project }) {
  const { t } = useI18n();
  const { data: health } = useQuery({ queryKey: ["health", project.id], queryFn: () => api.projects.health(project.id) });
  const ty = PROJECT_TYPES[project.type];
  const days = daysUntil(project.deadline);
  const done = project.tasks.filter((x) => x.status === "done").length;
  const draft = project.status === "draft";
  const w = health && !draft ? SCHEDULE_STATUS[health.weather] : null;
  return (
    <Link to={`/projets/${project.id}`}>
      <Card className="group h-full p-5 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">{ty.emoji} {t(ty.label)}</p>
            <h3 className="mt-1 font-semibold text-slate-900">{project.title}</h3>
          </div>
          {draft && <span className="shrink-0 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold uppercase text-white">{t("draft_badge")}</span>}
          {w && (
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${w.tone}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${w.dot}`} /> {t(w.label)}
            </span>
          )}
        </div>
        <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
          <span>{t("tasks_count", { done, total: project.tasks.length })}</span>
          <span>{health ? Math.round(health.progress * 100) : 0} %</span>
        </div>
        <ProgressBar className="mt-1.5" value={health?.progress ?? 0} />
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className={days <= 3 ? "font-semibold text-rose-600" : "text-slate-600"}>
            {t("due_on", { date: fmtDate(project.deadline) })} · {days > 0 ? t("d_minus", { n: days }) : days === 0 ? t("due_today") : t("overdue")}
          </span>
          <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
        </div>
      </Card>
    </Link>
  );
}

export default function ProjectsTab({ group, onPlan }: { group: Group; onPlan: () => void }) {
  const { t } = useI18n();
  const { data: projects, isLoading } = useQuery({ queryKey: ["projects", group.id], queryFn: () => api.projects.list(group.id) });
  if (isLoading) return <Spinner />;
  if (!projects?.length) {
    return (
      <EmptyState icon={<Sparkles className="h-10 w-10" />} title={t("no_projects_title")}>
        <p>{t("no_projects_text")}</p>
        <Button className="mt-4" onClick={onPlan}><Sparkles className="h-4 w-4" /> {t("create_plan")}</Button>
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {projects.map((p) => <ProjectCard key={p.id} project={p} />)}
    </div>
  );
}
