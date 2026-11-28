import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { AlarmClock, AtSign, BarChart3, Bell, LifeBuoy, CalendarPlus, CheckCheck, Hash, MessageCircle, MessageSquare, Pin, Reply, UserPlus } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { notifApi, type AppNotification, type NotificationKind, type NotificationsSummary } from "../api";
import { useI18n, type Key } from "../i18n";
import { browserNotifSupported, ding, loadPrefs, timeAgo } from "../lib/notifPrefs";
import { Avatar } from "./ui";

const POLL_MS = 8000;

const KIND: Record<NotificationKind, { icon: typeof Bell; label: Key }> = {
  mention: { icon: AtSign, label: "notif_mention" },
  reply: { icon: Reply, label: "notif_reply" },
  pin: { icon: Pin, label: "notif_pin" },
  channel: { icon: Hash, label: "notif_channel" },
  meeting: { icon: CalendarPlus, label: "notif_meeting" },
  task_mention: { icon: AtSign, label: "notif_task_mention" },
  task_comment: { icon: MessageCircle, label: "notif_task_comment" },
  task_join: { icon: UserPlus, label: "notif_task_join" },
  task_added: { icon: UserPlus, label: "notif_task_added" },
  poll: { icon: BarChart3, label: "notif_poll" },
  reminder_task: { icon: AlarmClock, label: "notif_reminder_task" },
  reminder_project: { icon: AlarmClock, label: "notif_reminder_project" },
  reminder_meeting: { icon: AlarmClock, label: "notif_reminder_meeting" },
  reminder_exam: { icon: AlarmClock, label: "notif_reminder_exam" },
  setback: { icon: LifeBuoy, label: "notif_setback" },
};

export const chatLink = (groupId: number | null, projectId: number | null) =>
  `/groupes/${groupId}?tab=discussion&projet=${projectId}`;
export const notifLink = (n: Pick<AppNotification, "kind" | "group_id" | "project_id" | "channel_id" | "message_id" | "task_id" | "poll_id">) =>
  n.kind === "reminder_exam" ? "/travail"
  : n.kind === "reminder_meeting" ? "/agenda"
  : n.kind === "reminder_project" ? `/projets/${n.project_id}`
  : n.task_id ? `/projets/${n.project_id}?tache=${n.task_id}`
    : n.poll_id ? `/projets/${n.project_id}?sondage=${n.poll_id}`
      : n.project_id === null ? "/" // invitation à une réunion : réponse depuis le tableau de bord
        : `${chatLink(n.group_id, n.project_id)}&salon=${n.channel_id ?? ""}${n.message_id ? `&msg=${n.message_id}` : ""}`;

/** Toast dont le titre et le texte ouvrent la page concernée (en plus du bouton « Voir »). */
function clickableToast(title: string, description: string, open: () => void, label: string) {
  const id = toast(
    <button type="button" className="w-full cursor-pointer text-left font-semibold" onClick={() => { toast.dismiss(id); open(); }}>{title}</button>,
    {
      description: description
        ? <button type="button" className="w-full cursor-pointer text-left" onClick={() => { toast.dismiss(id); open(); }}>{description}</button>
        : undefined,
      action: { label, onClick: open },
    },
  );
}

type Ctx = { data?: NotificationsSummary; markRead: (ids?: number[]) => void; refresh: () => void };
const NotifCtx = createContext<Ctx>({ markRead: () => {}, refresh: () => {} });
export const useNotifications = () => useContext(NotifCtx);

/** Interroge le serveur régulièrement ; alerte (toast, notification système, son, pastille) à chaque nouveauté. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { t } = useI18n();
  const { data } = useQuery({
    queryKey: ["notifications"], queryFn: notifApi.summary,
    refetchInterval: POLL_MS, refetchIntervalInBackground: true,
  });
  const seen = useRef<number | null>(null); // plus grand id de notification déjà signalé
  const prevUnread = useRef<Record<number, number> | null>(null); // non-lus par projet au dernier passage

  const read = useMutation({
    mutationFn: (ids?: number[]) => notifApi.read(ids),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  useEffect(() => {
    if (!data) return;
    const prefs = loadPrefs();
    const system = (title: string, body: string, url: string, tag: string) => {
      if (!prefs.browser || !browserNotifSupported() || Notification.permission !== "granted" || !document.hidden) return;
      try {
        const n = new Notification(title, { body, icon: "/icons/icon-192.png", tag });
        n.onclick = () => { window.focus(); navigate(url); n.close(); };
      } catch { /* certains mobiles exigent le service worker : on ignore */ }
    };

    // 1) nouvelles notifications (mentions, réponses, épingles, salons)
    const maxId = data.items.reduce((m, n) => Math.max(m, n.id), 0);
    if (seen.current === null) seen.current = maxId;
    else {
      const fresh = data.items.filter((n) => n.id > (seen.current ?? 0) && !n.read).reverse();
      fresh.forEach((n) => {
        const who = n.actor?.display_name ?? "";
        const title = t(KIND[n.kind].label, { name: who, channel: n.channel_name ?? "" });
        const where = `${n.project_title ?? ""}${n.channel_name ? ` · #${n.channel_name}` : ""}`;
        const open = () => { read.mutate([n.id]); navigate(notifLink(n)); };
        clickableToast(title, n.excerpt ? `${where} — ${n.excerpt}` : where, open, t("notif_open"));
        system(title, n.excerpt || where, notifLink(n), `n${n.id}`);
      });
      if (fresh.length && prefs.sound) ding();
      seen.current = Math.max(seen.current, maxId);
    }

    // 2) nouveaux messages « simples » (option « tous les messages »)
    const now: Record<number, number> = Object.fromEntries(data.projects.map((p) => [p.project_id, p.unread]));
    if (prevUnread.current && prefs.allMessages) {
      for (const p of data.projects) {
        const before = prevUnread.current[p.project_id] ?? 0;
        if (p.unread > before) {
          const title = t("notif_new_messages", { n: p.unread - before, project: p.project_title });
          const url = chatLink(p.group_id, p.project_id);
          const here = new URLSearchParams(location.search);
          if (!(here.get("tab") === "discussion" && Number(here.get("projet")) === p.project_id)) clickableToast(title, "", () => navigate(url), t("notif_open"));
          system(title, "", url, `p${p.project_id}`);
          if (prefs.sound) ding();
        }
      }
    }
    prevUnread.current = now;

    // 3) pastille : titre de l'onglet + icône de l'appli installée
    const count = data.unread_notifications + data.unread_messages;
    document.title = `${count ? `(${count}) ` : ""}Confluence`;
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (count ? nav.setAppBadge?.(count) : nav.clearAppBadge?.())?.catch(() => {});
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <NotifCtx.Provider value={{
      data, markRead: (ids) => read.mutate(ids),
      refresh: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
    }}>
      {children}
    </NotifCtx.Provider>
  );
}

/** Cloche + panneau des notifications. */
export function NotificationBell({ align = "right" }: { align?: "left" | "right" }) {
  const { data, markRead } = useNotifications();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const count = (data?.unread_notifications ?? 0) + (data?.unread_messages ?? 0);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const go = (url: string, id?: number) => { if (id) markRead([id]); setOpen(false); navigate(url); };

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} title={t("notif_title")} aria-label={t("notif_title")}
        className={clsx("relative rounded-lg p-1.5 transition", open ? "bg-brand-50 text-brand-700" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800")}>
        <Bell className="h-5 w-5" />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-surface">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className={clsx("absolute z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-surface shadow-xl",
          align === "right" ? "right-0" : "left-0", "bottom-auto top-full")}>
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <p className="font-semibold text-slate-900">{t("notif_title")}</p>
            {!!data?.unread_notifications && (
              <button onClick={() => markRead()} className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline">
                <CheckCheck className="h-3.5 w-3.5" /> {t("notif_mark_all")}
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-y-auto">
            {!!data?.projects.length && (
              <div className="border-b border-slate-100 p-2">
                {data.projects.map((p) => (
                  <button key={p.project_id} onClick={() => go(chatLink(p.group_id, p.project_id))}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-100">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><MessageSquare className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">{p.project_title}</span>
                      <span className="text-xs text-slate-500">
                        {p.unread > 0 && t("notif_unread_msgs", { n: p.unread })}
                        {p.mentions > 0 && <> · <b className="text-brand-600">{t("notif_mentions_n", { n: p.mentions })}</b></>}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {!data?.items.length ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">{t("notif_empty")}</p>
            ) : data.items.map((n) => {
              const K = KIND[n.kind];
              return (
                <button key={n.id} onClick={() => go(notifLink(n), n.id)}
                  className={clsx("flex w-full gap-3 border-b border-slate-100 px-4 py-3 text-left last:border-0 hover:bg-slate-100",
                    !n.read && "bg-brand-50/40")}>
                  <span className="relative shrink-0">
                    {n.actor ? <Avatar user={n.actor} size={8} /> : <span className="block h-8 w-8 rounded-full bg-slate-200" />}
                    <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-onbrand ring-2 ring-surface">
                      <K.icon className="h-2.5 w-2.5" />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-800">
                      {t(K.label, { name: n.actor?.display_name ?? "", channel: n.channel_name ?? "" })}
                    </span>
                    {n.excerpt && n.kind !== "channel" && <span className="block truncate text-xs text-slate-500">{n.kind === "meeting" ? n.excerpt : `« ${n.excerpt} »`}</span>}
                    <span className="block text-[11px] text-slate-400">{n.project_title}{n.channel_name ? ` · #${n.channel_name}` : ""} · {timeAgo(n.created_at, lang)}</span>
                  </span>
                  {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
