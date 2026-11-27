import { useQuery } from "@tanstack/react-query";
import { Copy, Maximize2, Share2, TriangleAlert, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, type Group } from "../api";
import { useI18n } from "../i18n";
import { inviteBase, inviteLink } from "../lib/invite";
import { Logo } from "./Logo";
import { Button, Modal } from "./ui";

/** QR code toujours sombre sur blanc (exception aux couleurs du thème : sinon les appareils photo le lisent mal). */
function Qr({ value, cssSize }: { value: string; cssSize: string }) {
  return (
    <div className="rounded-2xl bg-white p-1 shadow-sm ring-1 ring-black/5">
      <QRCodeSVG value={value} size={256} level="H" marginSize={4} fgColor="#0b1220" bgColor="#ffffff" title="QR code"
        imageSettings={{ src: "/icons/icon-192.png", height: 50, width: 50, excavate: true }}
        style={{ width: cssSize, height: cssSize, display: "block" }} />
    </div>
  );
}

/** « Inviter » : QR code + lien à partager, et plein écran pour le projeter (pitch, amphi). */
export default function InviteDialog({ group, open, onClose }: { group: Group; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: 60_000 });
  const [big, setBig] = useState(false);
  const { base, local } = inviteBase(config?.app_url);
  const url = inviteLink(base, group.invite_code);
  const canShare = typeof navigator.share === "function";

  async function copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.info(text);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Confluence", text: t("invite_share_text", { name: group.name }), url });
    } catch { /* partage annulé */ }
  }

  function enterBig() {
    setBig(true);
    try { document.documentElement.requestFullscreen?.()?.catch?.(() => {}); } catch { /* non supporté (iPhone) */ }
  }

  function leaveBig() {
    setBig(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  useEffect(() => {
    if (!big) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && leaveBig();
    const onFs = () => { if (!document.fullscreenElement) setBig(false); };
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [big]);

  if (open && big) {
    return (
      <div role="dialog" aria-modal="true" onClick={leaveBig}
        className="fixed inset-0 z-[60] flex cursor-pointer flex-col items-center justify-center gap-5 overflow-auto bg-surface p-6 text-center">
        <button onClick={leaveBig} aria-label={t("close_hint")}
          className="absolute right-4 top-[calc(env(safe-area-inset-top)+1rem)] rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
          <X className="h-6 w-6" />
        </button>
        <div className="flex items-center gap-2 font-head text-lg font-bold text-slate-900"><Logo className="h-8 w-8" /> Confluence</div>
        <h2 className="max-w-3xl text-2xl font-bold text-slate-900 sm:text-4xl">{t("invite_join_title", { name: group.name })}</h2>
        <Qr value={url} cssSize="min(58vmin, 520px)" />
        <p className="max-w-full break-all font-mono text-sm text-slate-600 sm:text-lg">{url.replace(/^https?:\/\//, "")}</p>
        <p className="text-slate-500">
          {t("invite_or_code")} <span className="ml-1 font-mono text-2xl font-bold tracking-[0.3em] text-slate-900 sm:text-3xl">{group.invite_code}</span>
        </p>
        <p className="text-xs text-slate-400">{t("close_hint")}</p>
      </div>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={t("invite_title", { name: group.name })}>
      <div className="flex flex-col items-center gap-3">
        <Qr value={url} cssSize="min(216px, 60vw)" />
        <p className="text-xs text-slate-500">{t("invite_scan")}</p>
        {local && (
          <p className="flex gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
            <TriangleAlert className="h-4 w-4 shrink-0" /> {t("invite_local_hint")}
          </p>
        )}
        <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label={t("invite_copy_link")}
          className="input w-full text-center font-mono text-xs" />
        <div className="flex w-full flex-wrap gap-2 [&>button]:whitespace-nowrap">
          <Button className="flex-1" onClick={() => copy(url, t("link_copied"))}><Copy className="h-4 w-4" /> {t("invite_copy_link")}</Button>
          {canShare && <Button variant="secondary" className="flex-1" onClick={share}><Share2 className="h-4 w-4" /> {t("invite_share")}</Button>}
          <Button variant="secondary" className="flex-1" onClick={enterBig}><Maximize2 className="h-4 w-4" /> {t("invite_fullscreen")}</Button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {t("invite_or_code")}{" "}
          <button onClick={() => copy(group.invite_code, t("code_copied"))}
            className="ml-1 rounded-md border border-dashed border-brand-300 bg-brand-50 px-2 py-1 font-mono text-sm font-bold tracking-widest text-brand-700 hover:bg-brand-100">
            {group.invite_code}
          </button>
        </p>
      </div>
    </Modal>
  );
}
