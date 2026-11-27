import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { MessagesSquare } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { api, type Group } from "../../api";
import { useNotifications } from "../../components/Notifications";
import ProjectChat from "../../components/ProjectChat";
import { EmptyState, Spinner } from "../../components/ui";
import { useI18n } from "../../i18n";

/** Onglet Discussion du groupe : un fil par projet (choix du projet en haut). */
export default function ChatTab({ group }: { group: Group }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const { data: unread } = useNotifications();
  const { data: projects, isLoading } = useQuery({ queryKey: ["projects", group.id], queryFn: () => api.projects.list(group.id) });
  if (isLoading) return <Spinner />;
  if (!projects?.length) {
    return (
      <EmptyState icon={<MessagesSquare className="h-10 w-10" />} title={t("chat_no_project_title")}>
        <p>{t("chat_no_project_text")}</p>
      </EmptyState>
    );
  }
  const current = projects.find((p) => p.id === Number(params.get("projet"))) ?? projects[0];
  const pick = (id: number) => setParams({ tab: "discussion", projet: String(id) }, { replace: true });

  return (
    <>
      {projects.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {projects.map((p) => {
            const u = unread?.projects.find((x) => x.project_id === p.id);
            return (
              <button key={p.id} onClick={() => pick(p.id)}
                className={clsx("flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset transition",
                  p.id === current.id ? "bg-brand-600 text-onbrand ring-brand-600" : "bg-surface text-slate-600 ring-slate-200 hover:bg-slate-100")}>
                <span className="max-w-[16rem] truncate">{p.title}</span>
                {!!u?.mentions && p.id !== current.id && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">@{u.mentions}</span>}
                {!!u?.unread && p.id !== current.id && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-onbrand">{u.unread}</span>}
              </button>
            );
          })}
        </div>
      )}
      <ProjectChat key={current.id} projectId={current.id} members={group.members} />
    </>
  );
}
