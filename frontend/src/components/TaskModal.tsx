import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Trash2, UserMinus, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api, collabApi, type Group, type Task } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { fmtDateTime, fmtH } from "../lib/dates";
import { Avatar, Button, Modal, MoreButton } from "./ui";

/** Met en valeur les @mentions dans un commentaire */
function Body({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-slate-700">
      {text.split(/(@[\wÀ-ÿ.-]+)/g).map((part, i) =>
        part.startsWith("@") ? <span key={i} className="font-semibold text-brand-700">{part}</span> : part)}
    </p>
  );
}

/** Détail d'une tâche : qui est dessus (se mettre à plusieurs) + fil de commentaires avec mentions */
export default function TaskModal({ task, group, projectId, onClose }: {
  task: Task | null; group: Group; projectId: number; onClose: () => void;
}) {
  const { t, tErr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [allComments, setAllComments] = useState(false);
  const { data: comments = [] } = useQuery({
    queryKey: ["comments", task?.id], queryFn: () => collabApi.comments(task!.id), enabled: !!task,
  });

  const refresh = () => {
    ["project", "health", "events"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    qc.invalidateQueries({ queryKey: ["comments", task?.id] });
  };
  const send = useMutation({
    mutationFn: () => collabApi.addComment(task!.id, body),
    onSuccess: () => { setBody(""); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const remove = useMutation({ mutationFn: collabApi.deleteComment, onSuccess: refresh, onError: (e) => toast.error(tErr(e)) });
  const [doneH, setDoneH] = useState<number | null>(null);
  const progress = useMutation({
    mutationFn: (h: number) => api.projects.updateTask(task!.id, { done_hours: h }),
    onSuccess: () => { toast.success(t("progress_saved")); setDoneH(null); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const join = useMutation({
    mutationFn: (on: boolean) => (on ? collabApi.join(task!.id) : collabApi.leave(task!.id)),
    onSuccess: (_, on) => { toast.success(on ? t("joined_task") : t("left_task")); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });

  if (!task) return null;
  const people = [task.assignee_id, ...(task.members ?? [])].filter((x): x is number => x != null);
  const mine = !!user && people.includes(user.id);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (body.trim()) send.mutate();
  }

  return (
    <Modal open={!!task} onClose={onClose} title={task.title}>
      <div className="space-y-4">
        {/* Personnes sur la tâche */}
        <div>
          <p className="label">{t("task_people")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {people.map((id) => {
              const m = group.members.find((x) => x.id === id);
              return m ? (
                <span key={id} className="flex items-center gap-1.5 rounded-full bg-slate-100 py-0.5 pl-0.5 pr-2.5 text-xs font-medium text-slate-700">
                  <Avatar user={m} size={6} /> {m.display_name}
                </span>
              ) : null;
            })}
            {!people.length && <span className="text-xs text-slate-400">{t("nobody")}</span>}
            <Button size="sm" variant={mine ? "secondary" : "primary"} className="ml-auto" loading={join.isPending}
              onClick={() => join.mutate(!mine)}>
              {mine ? <><UserMinus className="h-3.5 w-3.5" /> {t("leave_task")}</> : <><UserPlus className="h-3.5 w-3.5" /> {t("join_task")}</>}
            </Button>
          </div>
        </div>

        {/* Avancement : heures déjà faites (le reste est replanifié) */}
        {task.status !== "done" && (() => {
          const saved = task.done_hours ?? 0;
          const cur = doneH ?? saved;
          return (
            <div>
              <p className="label">{t("task_progress")}</p>
              <div className="flex items-center gap-3">
                <input type="range" min={0} max={task.est_hours} step={0.5} value={cur} aria-label={t("task_progress")}
                  onChange={(e) => setDoneH(Number(e.target.value))} className="min-w-0 flex-1 accent-brand-600" />
                <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-800">
                  {t("progress_of", { done: fmtH(cur), total: fmtH(task.est_hours) })}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">{t("progress_hint", { n: fmtH(Math.max(0, task.est_hours - cur)) })}</span>
                <Button size="sm" className="ml-auto" disabled={doneH === null || doneH === saved} loading={progress.isPending}
                  onClick={() => progress.mutate(cur)}>{t("save")}</Button>
              </div>
            </div>
          );
        })()}

        {/* Commentaires */}
        <div>
          <p className="label">{t("task_comments")}</p>
          <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {!comments.length && <p className="text-sm text-slate-400">{t("no_comments")}</p>}
            {comments.length > 3 && !allComments && (
              <MoreButton open={false} count={comments.length - 3} onClick={() => setAllComments(true)} />
            )}
            {(allComments ? comments : comments.slice(-3)).map((c) => (
              <div key={c.id} className="flex gap-2.5">
                <Avatar user={c.author} size={8} />
                <div className="min-w-0 flex-1 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800">{c.author.display_name}</span>
                    <span className="text-[11px] text-slate-400">{fmtDateTime(c.created_at)}</span>
                    {c.author.id === user?.id && (
                      <button onClick={() => remove.mutate(c.id)} title={t("delete")} className="ml-auto text-slate-300 hover:text-rose-500">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <Body text={c.body} />
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={submit} className="mt-3 space-y-2">
            <textarea className="input min-h-[70px]" value={body} maxLength={2000} placeholder={t("comment_ph")}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit(e); }} />
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400">{t("mention_hint")}</span>
              {group.members.filter((m) => m.id !== user?.id).map((m) => (
                <button type="button" key={m.id} onClick={() => setBody((b) => `${b}${b && !b.endsWith(" ") ? " " : ""}@${m.username} `)}
                  className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-semibold text-brand-700 hover:bg-brand-100">
                  @{m.username}
                </button>
              ))}
              <Button type="submit" size="sm" className="ml-auto" loading={send.isPending} disabled={!body.trim()}>
                <Send className="h-3.5 w-3.5" /> {t("comment_send")}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </Modal>
  );
}
