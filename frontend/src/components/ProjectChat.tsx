import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BellOff, Bell, Hash, Lock, Pencil, Pin, PinOff, Plus, Reply, Send, Trash2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { chatApi, type Channel, type ChatMessage, type User } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { fmtDayLong, fmtTime, sameDay } from "../lib/dates";
import { Avatar, AvatarStack, Button, Card } from "./ui";

const POLL_MS = 3000;
const GROUP_GAP_MS = 5 * 60_000; // messages consécutifs d'un même auteur regroupés

const slug = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** Corps du message : retours à la ligne, liens cliquables, @mentions surlignées. */
function Body({ text, me }: { text: string; me: User }) {
  const mine = new Set([me.username.toLowerCase(), slug(me.display_name), slug(me.display_name.split(" ")[0])]);
  const parts = text.split(/(https?:\/\/[^\s]+|@[\wÀ-ÿ.-]+)/g);
  return (
    <p className="whitespace-pre-wrap break-words text-sm text-slate-800">
      {parts.map((p, i) => {
        if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noreferrer" className="text-brand-600 underline">{p}</a>;
        if (p.startsWith("@")) {
          const tok = p.slice(1).toLowerCase().replace(/[.-]+$/, "");
          const me_ = mine.has(tok) || ["tous", "all", "everyone", "todos"].includes(tok);
          return <span key={i} className={clsx("rounded px-0.5 font-semibold", me_ ? "bg-amber-400/25 text-amber-700" : "bg-brand-500/15 text-brand-700")}>{p}</span>;
        }
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </p>
  );
}

export default function ProjectChat({ projectId, members }: { projectId: number; members: User[] }) {
  const { user } = useAuth();
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [active, setActive] = useState<number | null>(Number(params.get("salon")) || null);
  const [focusMsg, setFocusMsg] = useState<number | null>(Number(params.get("msg")) || null);
  const [newName, setNewName] = useState<string | null>(null);
  const [newMembers, setNewMembers] = useState<number[]>([]); // vide = tout le groupe
  const [showPins, setShowPins] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [mention, setMention] = useState<{ q: string; start: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastRead = useRef(0);

  const { data: channels = [] } = useQuery({
    queryKey: ["channels", projectId], queryFn: () => chatApi.channels(projectId), refetchInterval: 8000,
  });
  const current: Channel | undefined = channels.find((c) => c.id === active) ?? channels[0];
  const cid = current?.id;

  // lien profond ?salon=…&msg=…#discussion (depuis une notification)
  useEffect(() => {
    const s = Number(params.get("salon")), m = Number(params.get("msg"));
    if (s) setActive(s);
    if (m) setFocusMsg(m);
  }, [params]);

  const { data: allMessages = [] } = useQuery({
    queryKey: ["chat", cid], queryFn: () => chatApi.messages(cid!), enabled: !!cid, refetchInterval: POLL_MS,
  });
  const messages = useMemo(() => allMessages.filter((m) => !m.deleted), [allMessages]);
  const { data: pins = [] } = useQuery({
    queryKey: ["pins", cid], queryFn: () => chatApi.pins(cid!), enabled: !!cid, refetchInterval: 10000,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["chat", cid] });
    qc.invalidateQueries({ queryKey: ["pins", cid] });
    qc.invalidateQueries({ queryKey: ["channels", projectId] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  // lu jusqu'au dernier message affiché
  useEffect(() => {
    const last = messages[messages.length - 1]?.id ?? 0;
    if (!cid || !last || last <= lastRead.current) return;
    lastRead.current = last;
    chatApi.read(cid, last).then(() => {
      qc.invalidateQueries({ queryKey: ["channels", projectId] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    }).catch(() => {});
  }, [messages, cid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lastRead.current = 0; setReplyTo(null); setEditing(null); setShowPins(false); }, [cid]);

  // défilement : en bas à l'arrivée de messages (si on y était déjà), ou sur le message ciblé
  const count = messages.length;
  const atBottom = useRef(true);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (focusMsg && messages.some((m) => m.id === focusMsg)) {
      document.getElementById(`msg-${focusMsg}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => setFocusMsg(null), 2500);
      if (params.get("msg")) { params.delete("msg"); setParams(params, { replace: true }); }
    } else if (atBottom.current) el.scrollTop = el.scrollHeight;
  }, [count, focusMsg]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useMutation({
    mutationFn: async () => {
      const body = text.trim();
      if (editing) return chatApi.edit(editing.id, body);
      return chatApi.send(cid!, body, replyTo?.id);
    },
    onSuccess: () => { setText(""); setReplyTo(null); setEditing(null); atBottom.current = true; refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const act = useMutation({
    mutationFn: async ({ kind, m }: { kind: "pin" | "unpin" | "delete"; m: ChatMessage }): Promise<void> => {
      if (kind === "pin") await chatApi.pin(m.id);
      else if (kind === "unpin") await chatApi.unpin(m.id);
      else await chatApi.remove(m.id);
    },
    onSuccess: (_, v) => { if (v.kind !== "delete") toast.success(t(v.kind === "pin" ? "chat_pinned" : "chat_unpinned")); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const createChannel = useMutation({
    mutationFn: (name: string) => chatApi.createChannel(projectId, name, newMembers),
    onSuccess: (c) => { setNewName(null); setNewMembers([]); setActive(c.id); refresh(); },
    onError: (e) => toast.error(tErr(e)),
  });
  const removeChannel = useMutation({
    mutationFn: (id: number) => chatApi.deleteChannel(id),
    onSuccess: () => { setActive(null); refresh(); toast.success(t("chat_channel_deleted")); },
    onError: (e) => toast.error(tErr(e)),
  });
  const mute = useMutation({
    mutationFn: (c: Channel) => chatApi.mute(c.id, !c.muted),
    onSuccess: (c) => { toast.success(t(c.muted ? "chat_muted" : "chat_unmuted")); refresh(); },
  });

  // autocomplétion des @mentions
  const suggestions = useMemo(() => {
    if (!mention) return [];
    const q = mention.q.toLowerCase();
    const list = members.filter((m) => m.id !== user?.id && (!current?.member_ids || current.member_ids.includes(m.id)) &&
      (m.username.toLowerCase().startsWith(q) || slug(m.display_name).startsWith(q) || m.display_name.toLowerCase().startsWith(q)));
    return [...list.map((m) => ({ key: m.username, label: m.display_name, user: m as User | null })),
      ...("tous".startsWith(q) ? [{ key: "tous", label: t("chat_everyone"), user: null }] : [])].slice(0, 6);
  }, [mention, members, user, t, current]);

  function onType(v: string) {
    setText(v);
    const pos = inputRef.current?.selectionStart ?? v.length;
    const m = /(^|\s)@([\wÀ-ÿ.-]*)$/.exec(v.slice(0, pos));
    setMention(m ? { q: m[2], start: pos - m[2].length - 1 } : null);
  }
  function pickMention(key: string) {
    if (!mention) return;
    const pos = inputRef.current?.selectionStart ?? text.length;
    const next = `${text.slice(0, mention.start)}@${key} ${text.slice(pos)}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const c = mention.start + key.length + 2;
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(c, c);
    });
  }
  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (mention && suggestions.length && (e.key === "Tab" || e.key === "Enter")) {
      e.preventDefault();
      return pickMention(suggestions[0].key);
    }
    if (e.key === "Escape") { setMention(null); setReplyTo(null); if (editing) { setEditing(null); setText(""); } }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (text.trim() && cid && !send.isPending) send.mutate();
    }
  }
  function startEdit(m: ChatMessage) {
    setEditing(m); setReplyTo(null); setText(m.body);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  if (!user) return null;
  const canDelete = current && !current.is_default && current.created_by === user.id;

  const channelButton = (c: Channel, compact = false): ReactNode => (
    <button key={c.id} onClick={() => setActive(c.id)}
      className={clsx("flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm transition",
        compact ? "shrink-0" : "w-full",
        c.id === cid ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-600 hover:bg-slate-100",
        c.unread > 0 && c.id !== cid && !c.muted && "font-semibold text-slate-900")}>
      {c.member_ids ? <Lock className="h-3.5 w-3.5 shrink-0 opacity-60" /> : <Hash className="h-3.5 w-3.5 shrink-0 opacity-60" />}
      <span className="truncate">{c.is_default ? t("chat_general") : c.name}</span>
      {c.muted && <BellOff className="h-3 w-3 shrink-0 opacity-50" />}
      <span className="ml-auto flex shrink-0 gap-1 pl-1">
        {c.mentions > 0 && c.id !== cid && <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">@{c.mentions}</span>}
        {c.unread > 0 && c.id !== cid && !c.muted && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-onbrand">{c.unread}</span>}
      </span>
    </button>
  );

  return (
    <div id="discussion">
    <Card className="overflow-hidden">
      <div className="grid md:grid-cols-[200px_1fr]">
        {/* Salons */}
        <aside className="border-b border-slate-200 p-2 md:border-b-0 md:border-r">
          <p className="hidden px-2 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 md:block">{t("chat_channels")}</p>
          <div className="flex gap-1 overflow-x-auto md:block md:space-y-0.5">
            {channels.map((c) => channelButton(c, true))}
            {newName === null ? (
              <button onClick={() => setNewName("")}
                className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-slate-500 hover:bg-slate-100 md:w-full">
                <Plus className="h-3.5 w-3.5" /> {t("chat_new_channel")}
              </button>
            ) : (
              <form className="flex w-56 shrink-0 flex-col gap-1.5 rounded-lg bg-slate-50 p-2 md:w-full"
                onSubmit={(e) => { e.preventDefault(); if (newName.trim()) createChannel.mutate(newName.trim()); }}>
                <input autoFocus className="input !py-1 text-sm" placeholder={t("chat_channel_ph")} maxLength={40}
                  value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNewName(null)} />
                <p className="text-[11px] font-semibold text-slate-500">
                  {newMembers.length ? t("chat_private_with", { n: newMembers.length + 1 }) : t("chat_whole_group")}
                </p>
                <div className="flex flex-wrap gap-1">
                  {members.filter((m) => m.id !== user?.id).map((m) => {
                    const on = newMembers.includes(m.id);
                    return (
                      <button key={m.id} type="button" aria-pressed={on}
                        onClick={() => setNewMembers(on ? newMembers.filter((x) => x !== m.id) : [...newMembers, m.id])}
                        className={clsx("flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-[11px] font-medium ring-1 ring-inset",
                          on ? "bg-brand-50 text-brand-700 ring-brand-300" : "text-slate-500 ring-slate-200")}>
                        <Avatar user={m} size={6} /> {m.display_name.split(" ")[0]}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-1">
                  <Button type="submit" size="sm" className="flex-1" loading={createChannel.isPending} disabled={!newName.trim()}>{t("create")}</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => { setNewName(null); setNewMembers([]); }}><X className="h-3.5 w-3.5" /></Button>
                </div>
              </form>
            )}
          </div>
        </aside>

        {/* Fil */}
        <section className="flex h-[70vh] min-h-[420px] flex-col md:h-[560px]">
          <header className="flex items-center gap-2 border-b border-slate-200 px-4 py-2.5">
            {current?.member_ids ? <Lock className="h-4 w-4 text-slate-400" /> : <Hash className="h-4 w-4 text-slate-400" />}
            <p className="min-w-0 flex-1 truncate font-semibold text-slate-900">{current ? (current.is_default ? t("chat_general") : current.name) : "…"}</p>
            {current?.member_ids && (
              <span className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex" title={t("chat_private_hint")}>
                <AvatarStack users={members.filter((m) => current.member_ids!.includes(m.id))} max={4} /> {t("chat_private")}
              </span>
            )}
            {current && (
              <>
                <button onClick={() => setShowPins(!showPins)} title={t("chat_pins")}
                  className={clsx("flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium", showPins ? "bg-brand-50 text-brand-700" : "text-slate-500 hover:bg-slate-100")}>
                  <Pin className="h-3.5 w-3.5" /> {pins.length}
                </button>
                <button onClick={() => mute.mutate(current)} title={t(current.muted ? "chat_unmute" : "chat_mute")}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                  {current.muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
                </button>
                {canDelete && (
                  <button onClick={() => confirm(t("chat_delete_channel_q", { name: current.name })) && removeChannel.mutate(current.id)}
                    title={t("chat_delete_channel")} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </>
            )}
          </header>

          {showPins && (
            <div className="max-h-48 overflow-y-auto border-b border-slate-200 bg-amber-50/60 px-4 py-2">
              {!pins.length ? <p className="py-2 text-sm text-slate-500">{t("chat_no_pins")}</p> : pins.map((m) => (
                <button key={m.id} onClick={() => { setFocusMsg(m.id); setShowPins(false); }}
                  className="flex w-full gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-amber-100/60">
                  <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span className="min-w-0 text-sm">
                    <b className="text-slate-800">{m.author.display_name}</b>{" "}
                    <span className="text-slate-600">{m.body.length > 140 ? `${m.body.slice(0, 140)}…` : m.body}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <div ref={listRef} className="flex-1 overflow-y-auto px-2 py-3 sm:px-4"
            onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
            {!messages.length && <p className="py-16 text-center text-sm text-slate-500">{t("chat_empty")}</p>}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const newDay = !prev || !sameDay(new Date(prev.created_at), new Date(m.created_at));
              const grouped = !newDay && prev && !prev.deleted && prev.author.id === m.author.id && !m.reply_to &&
                new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < GROUP_GAP_MS;
              const mine = m.author.id === user.id;
              return (
                <Fragment key={m.id}>
                  {newDay && (
                    <div className="my-3 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      <span className="h-px flex-1 bg-slate-200" />{fmtDayLong(m.created_at)}<span className="h-px flex-1 bg-slate-200" />
                    </div>
                  )}
                  <div id={`msg-${m.id}`}
                    className={clsx("group relative flex gap-3 rounded-lg px-2 transition-colors", grouped ? "py-0.5" : "mt-2 py-1",
                      m.mentions_me && "bg-brand-500/10 ring-1 ring-inset ring-brand-500/30", m.pinned && "border-l-2 border-amber-400",
                      focusMsg === m.id && "bg-brand-100/60 ring-2 ring-brand-400", "hover:bg-slate-100/70")}>
                    <div className="w-8 shrink-0">
                      {!grouped && <Avatar user={m.author} size={8} />}
                    </div>
                    <div className="min-w-0 flex-1">
                      {!grouped && (
                        <p className="flex items-baseline gap-2">
                          <span className="text-sm font-semibold text-slate-900">{m.author.display_name}</span>
                          <span className="text-[11px] text-slate-400">{fmtTime(m.created_at)}</span>
                          {m.pinned && <span className="flex items-center gap-0.5 text-[11px] text-amber-600"><Pin className="h-3 w-3" />{t("chat_pinned_by", { name: m.pinned_by ?? "" })}</span>}
                        </p>
                      )}
                      {m.reply_to && (
                        <button onClick={() => setFocusMsg(m.reply_to!.id)}
                          className="mb-0.5 flex max-w-full items-center gap-1 truncate text-xs text-slate-500 hover:text-slate-800">
                          <Reply className="h-3 w-3 shrink-0" /> <b>{m.reply_to.author}</b> <span className="truncate">{m.reply_to.excerpt}</span>
                        </button>
                      )}
                      {m.deleted
                        ? <p className="text-sm italic text-slate-400">{t("chat_deleted")}</p>
                        : <Body text={m.body} me={user} />}
                      {m.edited_at && !m.deleted && <span className="text-[10px] text-slate-400">({t("chat_edited")})</span>}
                    </div>
                    {!m.deleted && (
                      <div className="absolute -top-3 right-2 hidden gap-0.5 rounded-lg border border-slate-200 bg-surface p-0.5 shadow-sm group-hover:flex group-focus-within:flex">
                        <IconBtn title={t("chat_reply")} onClick={() => { setReplyTo(m); setEditing(null); inputRef.current?.focus(); }}><Reply className="h-3.5 w-3.5" /></IconBtn>
                        <IconBtn title={t(m.pinned ? "chat_unpin" : "chat_pin")} onClick={() => act.mutate({ kind: m.pinned ? "unpin" : "pin", m })}>
                          {m.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                        </IconBtn>
                        {mine && <IconBtn title={t("edit")} onClick={() => startEdit(m)}><Pencil className="h-3.5 w-3.5" /></IconBtn>}
                        {mine && <IconBtn title={t("delete")} danger onClick={() => confirm(t("chat_delete_q")) && act.mutate({ kind: "delete", m })}><Trash2 className="h-3.5 w-3.5" /></IconBtn>}
                      </div>
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>

          {/* Saisie */}
          <div className="relative border-t border-slate-200 p-3">
            {(replyTo || editing) && (
              <div className="mb-2 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
                {replyTo ? <Reply className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                <span className="min-w-0 flex-1 truncate">
                  {replyTo ? <>{t("chat_replying_to")} <b>{replyTo.author.display_name}</b> — {replyTo.body}</> : t("chat_editing")}
                </span>
                <button onClick={() => { setReplyTo(null); if (editing) { setEditing(null); setText(""); } }} className="text-slate-400 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button>
              </div>
            )}
            {mention && suggestions.length > 0 && (
              <div className="absolute bottom-full left-3 z-10 mb-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-lg">
                {suggestions.map((s, i) => (
                  <button key={s.key} onMouseDown={(e) => { e.preventDefault(); pickMention(s.key); }}
                    className={clsx("flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-100", i === 0 && "bg-slate-50")}>
                    {s.user ? <Avatar user={s.user} size={6} /> : <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">@</span>}
                    <span className="font-medium text-slate-800">{s.label}</span>
                    <span className="text-xs text-slate-400">@{s.key}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea ref={inputRef} rows={1} value={text} onChange={(e) => onType(e.target.value)} onKeyDown={onKey}
                placeholder={current ? t("chat_placeholder", { name: current.is_default ? t("chat_general") : current.name }) : ""}
                className="input max-h-40 min-h-[42px] resize-none" style={{ height: `${Math.min(160, 42 + (text.split("\n").length - 1) * 20)}px` }} />
              <Button onClick={() => text.trim() && send.mutate()} loading={send.isPending} disabled={!text.trim() || !cid} aria-label={t("chat_send")}>
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="mt-1 hidden text-[11px] text-slate-400 sm:block">{t("chat_hint")}</p>
          </div>
        </section>
      </div>
    </Card>
    </div>
  );
}

function IconBtn({ title, onClick, children, danger }: { title: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return (
    <button title={title} aria-label={title} onClick={onClick}
      className={clsx("rounded-md p-1.5 text-slate-500", danger ? "hover:bg-rose-50 hover:text-rose-600" : "hover:bg-slate-100 hover:text-slate-800")}>
      {children}
    </button>
  );
}
