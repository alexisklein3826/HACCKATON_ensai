import { useQuery } from "@tanstack/react-query";
import { Activity as ActivityIcon } from "lucide-react";
import { useState } from "react";
import { reportApi, type Activity } from "../api";
import { useI18n, type Key } from "../i18n";
import { fmtH } from "../lib/dates";
import { timeAgo } from "../lib/notifPrefs";
import { Avatar, Card, MoreButton } from "./ui";

/** Phrase d'une ligne d'activité (label = « statut|titre » pour les changements de tâche) */
function phrase(a: Activity): { key: Key; x: string; h?: string } {
  const [head, ...rest] = a.label.split("|");
  const x = rest.join("|");
  switch (a.kind) {
    case "task_status": return { key: head === "done" ? "act_done" : head === "doing" ? "act_doing" : "act_todo", x };
    case "task_people":
      return { key: head === "join" ? "act_join" : head === "leave" ? "act_leave" : head === "backup" ? "act_backup" : "act_set", x };
    case "setback": return { key: "act_setback", x: head, h: x };
    case "task_progress": {
      const [done, est] = head.split("/").map(Number);
      return { key: "act_progress", x, h: `${fmtH(done)} / ${fmtH(est)}` };
    }
    case "comment": return { key: "act_comment", x: a.label };
    case "poll_created": return { key: "act_poll_created", x: a.label };
    case "poll_closed": return { key: "act_poll_closed", x: a.label };
    case "plan": return { key: "act_plan", x: a.label };
    default: return { key: "act_project_created", x: a.label };
  }
}

export default function ActivityFeed({ projectId, onOpenTask }: { projectId: number; onOpenTask: (id: number) => void }) {
  const { t, lang } = useI18n();
  const [more, setMore] = useState(false);
  // clé sous ["project", id] : rafraîchie à chaque modification du projet
  const { data: items = [] } = useQuery({
    queryKey: ["project", projectId, "activity"], queryFn: () => reportApi.activity(projectId, 30), refetchInterval: 20_000,
  });
  const shown = more ? items : items.slice(0, 5);
  return (
    <Card className="mt-8 p-5">
      <h2 className="mb-3 flex items-center gap-2 font-semibold text-slate-800">
        <ActivityIcon className="h-4 w-4 text-brand-500" /> {t("activity_title")}
      </h2>
      {items.length ? (
        <ul className="space-y-1">
          {shown.map((a) => {
            const p = phrase(a);
            const text = t(p.key, { name: a.actor?.display_name ?? t("act_someone"), x: p.x, h: p.h ?? "" });
            return (
              <li key={a.id}>
                <button type="button" disabled={!a.task_id} onClick={() => a.task_id && onOpenTask(a.task_id)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm enabled:hover:bg-slate-50">
                  {a.actor ? <Avatar user={a.actor} size={6} /> : <span className="h-6 w-6 rounded-full bg-slate-200" />}
                  <span className="min-w-0 flex-1 truncate text-slate-700">{text}</span>
                  <span className="shrink-0 text-xs text-slate-400">{timeAgo(a.created_at, lang)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="py-4 text-center text-sm text-slate-500">{t("activity_none")}</p>}
      {items.length > 5 && <MoreButton className="mt-2 px-2" open={more} count={items.length - 5} onClick={() => setMore(!more)} />}
    </Card>
  );
}
