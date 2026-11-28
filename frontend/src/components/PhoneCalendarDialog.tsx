import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, Copy, RefreshCw, TriangleAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { api, calendarApi } from "../api";
import { useI18n } from "../i18n";
import { inviteBase } from "../lib/invite";
import { Button, Modal, Spinner } from "./ui";

/** « Sur mon téléphone » : lien d'abonnement .ics (QR code à scanner, lien à copier). */
export default function PhoneCalendarDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, tErr } = useI18n();
  const qc = useQueryClient();
  const { data: config } = useQuery({ queryKey: ["auth-config"], queryFn: api.authConfig, staleTime: 60_000, enabled: open });
  const { data: link } = useQuery({ queryKey: ["calendar-link"], queryFn: calendarApi.link, enabled: open });
  const reset = useMutation({
    mutationFn: calendarApi.reset,
    onSuccess: (l) => { qc.setQueryData(["calendar-link"], l); toast.success(t("phonecal_reset_done")); },
    onError: (e) => toast.error(tErr(e)),
  });
  const { base, local } = inviteBase(config?.app_url);
  const https = link ? `${base}/api/calendar/${link.token}.ics` : "";
  const webcal = https.replace(/^https?:/, "webcal:");

  async function copy() {
    try { await navigator.clipboard.writeText(https); toast.success(t("phonecal_copied")); } catch { toast.info(https); }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("phonecal_title")}>
      {!link ? <Spinner /> : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">{t("phonecal_intro")}</p>
          <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
            <div className="shrink-0 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-black/5">
              <QRCodeSVG value={webcal} size={176} level="M" marginSize={3} fgColor="#0b1220" bgColor="#ffffff" title="QR code" />
            </div>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
              <li>{t("phonecal_step1")}</li>
              <li>{t("phonecal_step2")}</li>
              <li>{t("phonecal_step3")}</li>
            </ol>
          </div>
          {local && (
            <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {t("phonecal_local")}
            </p>
          )}
          <div className="flex gap-2">
            <input className="input font-mono text-xs" readOnly value={https} onFocus={(e) => e.target.select()} />
            <Button variant="secondary" onClick={copy} title={t("phonecal_copy")}><Copy className="h-4 w-4" /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={webcal} className="inline-flex items-center gap-2 rounded-full bg-brand-600 px-4 py-2 text-sm font-semibold text-onbrand">
              <CalendarPlus className="h-4 w-4" /> {t("phonecal_open")}
            </a>
            <Button variant="ghost" size="sm" className="ml-auto" loading={reset.isPending} onClick={() => reset.mutate()}>
              <RefreshCw className="h-3.5 w-3.5" /> {t("phonecal_reset")}
            </Button>
          </div>
          <p className="text-xs text-slate-500">{t("phonecal_note")}</p>
        </div>
      )}
    </Modal>
  );
}
