import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Clock, X } from "lucide-react";
import { toast } from "sonner";
import { api, type CalEvent, type Rsvp } from "../api";
import { useI18n } from "../i18n";
import { Button } from "./ui";

/** Réunion de groupe : réponse (accepter / refuser) + réponses des autres membres. */
export function useRsvp(onDone?: (e: CalEvent) => void) {
  const qc = useQueryClient();
  const { t, tErr } = useI18n();
  return useMutation({
    mutationFn: ({ id, status }: { id: number; status: "accepted" | "declined" }) => api.events.rsvp(id, status),
    onSuccess: (e) => {
      toast.success(t(e.rsvp === "accepted" ? "rsvp_done_accept" : "rsvp_done_decline"));
      qc.invalidateQueries({ queryKey: ["events"] });
      qc.invalidateQueries({ queryKey: ["invitations"] });
      qc.invalidateQueries({ queryKey: ["attendees", e.id] });
      onDone?.(e);
    },
    onError: (err) => toast.error(tErr(err)),
  });
}

export function RsvpButtons({ e, onDone, size = "md" }: { e: CalEvent; onDone?: (e: CalEvent) => void; size?: "sm" | "md" }) {
  const { t } = useI18n();
  const rsvp = useRsvp(onDone);
  const busy = rsvp.isPending;
  return (
    <div className="flex gap-2">
      {e.rsvp !== "accepted" && (
        <Button size={size} loading={busy && rsvp.variables?.status === "accepted"} disabled={busy}
          onClick={() => rsvp.mutate({ id: e.id, status: "accepted" })}>
          <Check className="h-4 w-4" /> {t("rsvp_accept")}
        </Button>
      )}
      {e.rsvp !== "declined" && (
        <Button size={size} variant="secondary" loading={busy && rsvp.variables?.status === "declined"} disabled={busy}
          onClick={() => rsvp.mutate({ id: e.id, status: "declined" })}>
          <X className="h-4 w-4" /> {t("rsvp_decline")}
        </Button>
      )}
    </div>
  );
}

const ICON: Record<Rsvp, { icon: typeof Check; cls: string }> = {
  accepted: { icon: Check, cls: "text-emerald-600" },
  declined: { icon: X, cls: "text-rose-600" },
  pending: { icon: Clock, cls: "text-amber-600" },
};

export function MeetingRsvp({ e, onDone }: { e: CalEvent; onDone?: (e: CalEvent) => void }) {
  const { t } = useI18n();
  const { data: attendees = [] } = useQuery({ queryKey: ["attendees", e.id], queryFn: () => api.events.attendees(e.id) });
  if (!e.rsvp) return null;
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-3">
      <p className={clsx("font-semibold", ICON[e.rsvp].cls)}>{t(`rsvp_${e.rsvp}`)}</p>
      <RsvpButtons e={e} onDone={onDone} size="sm" />
      {attendees.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{t("rsvp_attendees")}</p>
          <ul className="space-y-1">
            {attendees.map((a) => {
              const s = ICON[a.rsvp ?? "accepted"];
              return (
                <li key={a.user_id} className="flex items-center gap-2 text-slate-700">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: a.color }} />
                  <span className="flex-1">{a.display_name}</span>
                  <s.icon className={clsx("h-4 w-4", s.cls)} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
