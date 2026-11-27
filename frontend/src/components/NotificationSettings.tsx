import { useMutation, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Mail, Smartphone } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { api } from "../api";
import { useAuth } from "../auth";
import { useI18n, type Key } from "../i18n";
import { browserNotifSupported, ding, loadPrefs, savePrefs, type NotifPrefs } from "../lib/notifPrefs";
import { currentSubscription, disablePush, enablePush, iosNeedsInstall, pushSupported } from "../lib/push";
import { Button } from "./ui";

function Toggle({ on, onChange, label, sub, disabled, busy }: {
  on: boolean; onChange: (v: boolean) => void; label: string; sub: string; disabled?: boolean; busy?: boolean;
}) {
  return (
    <div className={clsx("flex items-start gap-3 py-2", disabled && "opacity-50")}>
      <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled || busy} onClick={() => onChange(!on)}
        className={clsx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition", on ? "bg-brand-600" : "bg-slate-300", busy && "animate-pulse")}>
        <span className={clsx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500">{sub}</span>
      </span>
    </div>
  );
}

const Title = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
  <p className="mb-1 mt-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400 first:mt-0">{icon}{children}</p>
);

export default function NotificationSettings() {
  const { t, tErr } = useI18n();
  const { user, updateUser } = useAuth();
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: 60_000 });
  const [p, setP] = useState<NotifPrefs>(loadPrefs);
  useEffect(() => savePrefs(p), [p]);

  // --- appareil : push serveur si configuré, sinon notifications du navigateur (appli ouverte)
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { currentSubscription().then((s) => setSubscribed(!!s)).catch(() => {}); }, []);
  const pushMode = !!config?.push_key && pushSupported();
  const supported = browserNotifSupported();
  const [perm, setPerm] = useState(supported ? Notification.permission : "denied");

  async function toggleDevice(on: boolean) {
    setBusy(true);
    try {
      if (pushMode) {
        if (!on) { await disablePush(); setSubscribed(false); return; }
        const r = await enablePush(config!.push_key!);
        if (r === "ok") { setSubscribed(true); setP({ ...p, browser: false }); toast.success(t("notif_push_on")); }
        else toast.error(t(r === "denied" ? "notif_denied" : "notif_unsupported"));
        if (supported) setPerm(Notification.permission);
      } else {
        if (!on) return setP({ ...p, browser: false });
        if (!supported) return toast.error(t("notif_unsupported"));
        const r = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        setPerm(r);
        if (r !== "granted") return toast.error(t("notif_denied"));
        setP({ ...p, browser: true });
      }
    } catch (e) {
      toast.error(tErr(e));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (p.sound) ding();
    if (pushMode && subscribed) {
      const r = await api.push.test().catch(() => ({ sent: 0 }));
      toast(t("notif_test_title"), { description: t(r.sent ? "notif_test_push" : "notif_test_body") });
      return;
    }
    if (p.browser && perm === "granted") {
      try { new Notification("Confluence", { body: t("notif_test_body"), icon: "/icons/icon-192.png" }); } catch { /* mobile */ }
    }
    toast(t("notif_test_title"), { description: t("notif_test_body") });
  }

  const deviceOn = pushMode ? subscribed : p.browser && perm === "granted";
  const deviceSub: Key = pushMode
    ? (iosNeedsInstall() ? "notif_ios_install" : perm === "denied" ? "notif_denied" : subscribed ? "notif_push_ok" : "notif_push_ask")
    : (!supported ? "notif_unsupported" : perm === "granted" ? "notif_perm_ok" : perm === "denied" ? "notif_denied" : "notif_perm_ask");

  // --- mails
  const [email, setEmail] = useState(user?.email ?? "");
  useEffect(() => setEmail(user?.email ?? ""), [user?.email]);
  const save = useMutation({
    mutationFn: api.updateMe,
    onSuccess: (u, v) => {
      updateUser(u);
      toast.success(t("email" in v ? (v.email ? "email_saved" : "email_removed") : u.email_notifs ? "email_on" : "email_off"));
    },
    onError: (e) => toast.error(tErr(e)),
  });
  function submitEmail(e: FormEvent) {
    e.preventDefault();
    save.mutate({ email: email.trim() || null });
  }

  return (
    <div>
      <Title icon={<Smartphone className="h-3.5 w-3.5" />}>{t("notif_device")}</Title>
      <Toggle on={deviceOn} onChange={toggleDevice} busy={busy} disabled={!supported && !pushMode}
        label={t(pushMode ? "notif_push" : "notif_browser")} sub={t(deviceSub)} />
      <Toggle on={p.sound} onChange={(v) => setP({ ...p, sound: v })} label={t("notif_sound")} sub={t("notif_sound_sub")} />
      <Toggle on={p.allMessages} onChange={(v) => setP({ ...p, allMessages: v })} label={t("notif_all")} sub={t("notif_all_sub")} />
      <Button size="sm" variant="secondary" className="mt-1" onClick={test}>{t("notif_test")}</Button>

      <Title icon={<Mail className="h-3.5 w-3.5" />}>{t("email_title")}</Title>
      <form onSubmit={submitEmail} className="flex flex-wrap gap-2 py-1">
        <input type="email" className="input min-w-0 flex-1" placeholder="prenom.nom@gmail.com" value={email}
          onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        <Button type="submit" variant="secondary" loading={save.isPending && "email" in (save.variables ?? {})}
          disabled={email.trim() === (user?.email ?? "")}>{t("save")}</Button>
      </form>
      <Toggle on={!!user?.email && (user?.email_notifs ?? true)} disabled={!user?.email}
        onChange={(v) => save.mutate({ email_notifs: v })} label={t("email_notifs")}
        sub={t(!user?.email ? "email_missing" : config && !config.email ? "email_server_off" : "email_notifs_sub")} />
    </div>
  );
}
