import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CheckCircle2, Flame, Clock, Gauge, MessageCircle, Printer, Vote } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { reportApi } from "../api";
import { BadgeChip } from "../components/ChallengesStrip";
import { Avatar, Button, Card, ErrorState, PageHeader, ProgressBar, Spinner } from "../components/ui";
import { useI18n } from "../i18n";
import { STATUS } from "../lib/constants";
import { fmtDate, fmtH } from "../lib/dates";

function Stat({ icon, value, label }: { icon: ReactNode; value: ReactNode; label: string }) {
  return (
    <Card className="flex items-center gap-3 p-4">
      <span className="rounded-lg bg-brand-50 p-2 text-brand-600">{icon}</span>
      <div>
        <p className="text-xl font-bold text-slate-900">{value}</p>
        <p className="text-xs text-slate-500">{label}</p>
      </div>
    </Card>
  );
}

const pct = (x: number) => Math.round(x * 100);

export default function ProjectReport() {
  const { t } = useI18n();
  const projectId = Number(useParams().projectId);
  const { data: r, isLoading, error, refetch } = useQuery({ queryKey: ["project", projectId, "report"], queryFn: () => reportApi.report(projectId) });
  const { data: ch } = useQuery({ queryKey: ["project", projectId, "challenges"], queryFn: () => reportApi.challenges(projectId) });
  if (isLoading) return <Spinner />;
  if (error || !r) return <ErrorState error={error} onRetry={refetch} />;

  const tasksDone = r.members.reduce((n, m) => n + m.tasks.filter((x) => x.status === "done").length, 0);
  const tasksAll = r.members.reduce((n, m) => n + m.tasks.length, 0);
  const active = r.members.filter((m) => m.share_done > 0);

  return (
    <div className="report">
      <PageHeader
        back={{ to: `/projets/${projectId}`, label: r.title }}
        title={t("report_title", { title: r.title })}
        subtitle={t("report_sub", { deadline: fmtDate(r.deadline), date: fmtDate(r.generated_at) })}
        actions={<Button className="print:hidden" onClick={() => window.print()}><Printer className="h-4 w-4" /> {t("report_print")}</Button>}
      />

      {!!ch?.streak && (
        <p className="mb-4 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <Flame className="h-4 w-4 text-orange-500" /> {t("challenge_streak", { n: ch.streak })}
          {ch.best_streak > ch.streak && <span className="font-normal text-slate-500">· {t("challenge_best", { n: ch.best_streak })}</span>}
        </p>
      )}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat icon={<Gauge className="h-5 w-5" />} value={`${pct(r.progress)} %`} label={t("report_progress")} />
        <Stat icon={<Clock className="h-5 w-5" />} value={`${fmtH(r.done_hours)} / ${fmtH(r.total_hours)}`} label={t("report_hours")} />
        <Stat icon={<CheckCircle2 className="h-5 w-5" />} value={`${tasksDone} / ${tasksAll}`} label={t("report_tasks_done")} />
      </div>

      {active.length > 0 && (
        <Card className="mb-6 p-5">
          <p className="mb-3 text-sm font-semibold text-slate-500">{t("report_split")}</p>
          <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
            {active.map((m) => (
              <div key={m.user.id} style={{ width: `${m.share_done * 100}%`, background: m.user.color }} title={m.user.display_name} />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
            {active.map((m) => (
              <span key={m.user.id} className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: m.user.color }} /> {m.user.display_name} · {pct(m.share_done)} %
              </span>
            ))}
          </div>
        </Card>
      )}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {r.members.map((m) => (
          <Card key={m.user.id} className="break-inside-avoid p-5">
            <div className="mb-3 flex items-center gap-3">
              <Avatar user={m.user} size={10} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-800">{m.user.display_name}</p>
                <p className="text-xs text-slate-500">{t("report_member_hours", { done: fmtH(m.hours_done), planned: fmtH(m.hours_planned) })}</p>
              </div>
            </div>
            <ProgressBar value={m.hours_planned ? m.hours_done / m.hours_planned : 0} />
            <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{t("report_share", { n: pct(m.share_done) })}</span>
              <span className="inline-flex items-center gap-1"><MessageCircle className="h-3 w-3" /> {t("report_comments", { n: m.comments })}</span>
            </p>
            {!!ch?.badges.some((b) => b.user.id === m.user.id) && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {ch.badges.filter((b) => b.user.id === m.user.id).map((b) => <BadgeChip key={b.code} b={b} withName={false} />)}
              </p>
            )}
            <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3">
              {m.tasks.map((x, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className={clsx("h-2 w-2 shrink-0 rounded-full", STATUS[x.status].dot)} title={t(STATUS[x.status].label)} />
                  <span className={clsx("min-w-0 flex-1 truncate", x.status === "done" ? "text-slate-500 line-through" : "text-slate-700")}>{x.title}</span>
                  {x.shared && <span className="rounded bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500">{t("report_shared")}</span>}
                  <span className="shrink-0 text-xs text-slate-400">
                    {x.status !== "done" && x.hours_done > 0 ? `${fmtH(x.hours_done)} / ${fmtH(x.hours)}` : fmtH(x.hours)}
                  </span>
                </li>
              ))}
              {!m.tasks.length && <li className="text-sm text-slate-400">{t("report_no_tasks")}</li>}
            </ul>
          </Card>
        ))}
      </div>

      {r.polls.length > 0 && (
        <Card className="mb-6 break-inside-avoid p-5">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-500"><Vote className="h-4 w-4" /> {t("report_decisions")}</p>
          <ul className="space-y-2">
            {r.polls.map((p, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="text-slate-700">{p.question}</span>
                <span className="font-semibold text-slate-900">→ {p.winner ?? t("report_no_winner")}</span>
                <span className="text-xs text-slate-400">{t("report_votes", { n: p.votes })}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <p className="text-center text-xs text-slate-400">{t("report_footer")} · {fmtDate(r.created_at)} → {fmtDate(r.deadline)}</p>
    </div>
  );
}
