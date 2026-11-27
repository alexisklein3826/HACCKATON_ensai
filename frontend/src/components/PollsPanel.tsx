import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BarChart3, Check, Lock, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { collabApi, type Poll } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { AvatarStack, Button, Card, MoreButton } from "./ui";

function PollCard({ poll, highlight }: { poll: Poll; highlight: boolean }) {
  const { t, tErr } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }, [highlight]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["polls", poll.project_id] });
  const vote = useMutation({ mutationFn: (ids: number[]) => collabApi.vote(poll.id, ids), onSuccess: refresh, onError: (e) => toast.error(tErr(e)) });
  const close = useMutation({ mutationFn: () => collabApi.closePoll(poll.id), onSuccess: refresh, onError: (e) => toast.error(tErr(e)) });
  const del = useMutation({ mutationFn: () => collabApi.deletePoll(poll.id), onSuccess: refresh, onError: (e) => toast.error(tErr(e)) });

  const total = Math.max(1, poll.options.reduce((s, o) => s + o.voters.length, 0));
  const top = Math.max(...poll.options.map((o) => o.voters.length));
  const mine = poll.author.id === user?.id;
  const choose = (id: number) => {
    if (poll.closed) return;
    const on = poll.my_votes.includes(id);
    vote.mutate(poll.multiple ? (on ? poll.my_votes.filter((x) => x !== id) : [...poll.my_votes, id]) : on ? [] : [id]);
  };

  return (
    <div ref={ref} className={clsx("rounded-xl border p-4 transition", highlight ? "border-brand-400 ring-2 ring-brand-500/20" : "border-slate-200")}>
      <div className="mb-3 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-800">{poll.question}</p>
          <p className="text-xs text-slate-500">
            {t("poll_by", { name: poll.author.display_name })} · {t("poll_votes", { n: poll.voters_count, total: poll.members_count })}
            {poll.multiple && <> · {t("poll_multiple")}</>}
          </p>
        </div>
        {poll.closed && <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500"><Lock className="h-3 w-3" /> {t("poll_closed")}</span>}
        {mine && !poll.closed && <Button size="sm" variant="ghost" onClick={() => close.mutate()}>{t("poll_close")}</Button>}
        {mine && <button onClick={() => del.mutate()} title={t("delete")} className="rounded p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 className="h-4 w-4" /></button>}
      </div>
      <div className="space-y-2">
        {poll.options.map((o) => {
          const n = o.voters.length;
          const chosen = poll.my_votes.includes(o.id);
          return (
            <button key={o.id} disabled={poll.closed || vote.isPending} onClick={() => choose(o.id)}
              className={clsx("relative w-full overflow-hidden rounded-lg border px-3 py-2 text-left transition disabled:cursor-default",
                chosen ? "border-brand-500" : "border-slate-200 hover:border-slate-300")}>
              <span className={clsx("absolute inset-y-0 left-0 transition-all duration-500", poll.closed && n === top && n > 0 ? "bg-emerald-500/15" : "bg-brand-500/10")}
                style={{ width: `${(n / total) * 100}%` }} />
              <span className="relative flex items-center gap-2">
                <span className={clsx("flex h-4 w-4 shrink-0 items-center justify-center border-2", poll.multiple ? "rounded" : "rounded-full",
                  chosen ? "border-brand-600 bg-brand-600 text-onbrand" : "border-slate-300")}>
                  {chosen && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className="flex-1 text-sm text-slate-800">{o.label}</span>
                {n > 0 && <AvatarStack users={o.voters} max={4} />}
                <span className="w-8 text-right text-xs font-semibold tabular-nums text-slate-500">{Math.round((n / total) * 100)}%</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Sondages d'un projet de groupe : demander l'avis de tout le monde */
export default function PollsPanel({ projectId, highlightId }: { projectId: number; highlightId?: number | null }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data: polls = [] } = useQuery({ queryKey: ["polls", projectId], queryFn: () => collabApi.polls(projectId) });
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [moreClosed, setMoreClosed] = useState(false);

  const create = useMutation({
    mutationFn: () => collabApi.createPoll(projectId, { question, options: options.filter((o) => o.trim()), multiple }),
    onSuccess: () => {
      toast.success(t("poll_created"));
      setOpen(false); setQuestion(""); setOptions(["", ""]); setMultiple(false);
      qc.invalidateQueries({ queryKey: ["polls", projectId] });
    },
    onError: (e) => toast.error(tErr(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (question.trim() && options.filter((o) => o.trim()).length >= 2) create.mutate();
  }

  return (
    <Card className="mb-6 p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold text-slate-800"><BarChart3 className="h-4 w-4 text-brand-600" /> {t("polls_title")}</h3>
        <Button size="sm" variant={open ? "secondary" : "primary"} onClick={() => setOpen(!open)}>
          {open ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />} {t("poll_new")}
        </Button>
      </div>

      {open && (
        <form onSubmit={submit} className="mb-4 space-y-2 rounded-xl bg-slate-50 p-4">
          <input className="input" required maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("poll_question_ph")} />
          {options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <input className="input" maxLength={120} value={o} placeholder={t("poll_option_ph", { n: i + 1 })}
                onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} />
              {options.length > 2 && (
                <button type="button" onClick={() => setOptions(options.filter((_, j) => j !== i))} className="rounded p-1 text-slate-400 hover:text-rose-500"><X className="h-4 w-4" /></button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {options.length < 8 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setOptions([...options, ""])}><Plus className="h-3.5 w-3.5" /> {t("poll_add_option")}</Button>
            )}
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} /> {t("poll_multiple")}
            </label>
            <Button type="submit" size="sm" className="ml-auto" loading={create.isPending}>{t("poll_create")}</Button>
          </div>
        </form>
      )}

      {polls.length ? (
        <div className="space-y-3">
          {polls.filter((p) => !p.closed || moreClosed || p.id === highlightId).map((p) => <PollCard key={p.id} poll={p} highlight={p.id === highlightId} />)}
          {polls.some((p) => p.closed) && (
            <MoreButton open={moreClosed} count={polls.filter((p) => p.closed).length} onClick={() => setMoreClosed(!moreClosed)} />
          )}
        </div>
      ) : !open && <p className="text-sm text-slate-500">{t("poll_none")}</p>}
    </Card>
  );
}
