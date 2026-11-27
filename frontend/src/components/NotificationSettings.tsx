import clsx from "clsx";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n, type Key } from "../i18n";
import { browserNotifSupported, ding, loadPrefs, savePrefs, type NotifPrefs } from "../lib/notifPrefs";
import { Button } from "./ui";

function Toggle({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub: string; disabled?: boolean }) {
  return (
    <label className={clsx("flex items-start gap-3 py-2", disabled ? "opacity-50" : "cursor-pointer")}>
      <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
        className={clsx("relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition", on ? "bg-brand-600" : "bg-slate-300")}>
        <span className={clsx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="block text-xs text-slate-500">{sub}</span>
      </span>
    </label>
  );
}

export default function NotificationSettings() {
  const { t } = useI18n();
  const [p, setP] = useState<NotifPrefs>(loadPrefs);
  const supported = browserNotifSupported();
  const [perm, setPerm] = useState(supported ? Notification.permission : "denied");
  useEffect(() => savePrefs(p), [p]);

  async function toggleBrowser(on: boolean) {
    if (!on) return setP({ ...p, browser: false });
    if (!supported) return toast.error(t("notif_unsupported"));
    const r = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    setPerm(r);
    if (r !== "granted") return toast.error(t("notif_denied"));
    setP({ ...p, browser: true });
  }

  function test() {
    if (p.sound) ding();
    if (p.browser && perm === "granted") {
      try { new Notification("Confluence", { body: t("notif_test_body"), icon: "/icons/icon-192.png" }); } catch { /* mobile */ }
    }
    toast(t("notif_test_title"), { description: t("notif_test_body") });
  }

  const status: Key = !supported ? "notif_unsupported" : perm === "granted" ? "notif_perm_ok" : perm === "denied" ? "notif_denied" : "notif_perm_ask";
  return (
    <div>
      <Toggle on={p.browser && perm === "granted"} onChange={toggleBrowser} disabled={!supported}
        label={t("notif_browser")} sub={t(status)} />
      <Toggle on={p.sound} onChange={(v) => setP({ ...p, sound: v })} label={t("notif_sound")} sub={t("notif_sound_sub")} />
      <Toggle on={p.allMessages} onChange={(v) => setP({ ...p, allMessages: v })} label={t("notif_all")} sub={t("notif_all_sub")} />
      <Button size="sm" variant="secondary" className="mt-2" onClick={test}>{t("notif_test")}</Button>
    </div>
  );
}
