import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, CalendarSearch, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, type Group, type Slot } from "../../api";
import { AvatarStack, Button, Card, EmptyState, Modal } from "../../components/ui";
import {
  addDays, addMinutes, fmtDayLong, fmtDuration, fmtTime, fromInputs, minutesBetween, toDateInput, toLocalISO, toTimeInput,
} from "../../lib/dates";

const DURATIONS = [30, 60, 90, 120, 180];

export default function SlotsTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const [from, setFrom] = useState(toDateInput(new Date()));
  const [to, setTo] = useState(toDateInput(addDays(new Date(), 7)));
  const [duration, setDuration] = useState(60);
  const [dayStart, setDayStart] = useState(8);
  const [dayEnd, setDayEnd] = useState(20);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [meeting, setMeeting] = useState<{ slot: Slot; title: string; time: string } | null>(null);

  const search = useMutation({
    mutationFn: () => {
      const start = fromInputs(from, "00:00");
      const now = new Date();
      now.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0); // quart d'heure suivant
      return api.groups.slots(group.id, {
        start: toLocalISO(start < now ? now : start),
        end: toLocalISO(fromInputs(to, "23:59")),
        duration_minutes: duration, day_start_hour: dayStart, day_end_hour: dayEnd,
      });
    },
    onSuccess: setSlots,
    onError: (e) => toast.error((e as Error).message),
  });

  const createMeeting = useMutation({
    mutationFn: (m: { title: string; start: Date }) =>
      api.groups.createMeeting(group.id, { title: m.title, start: toLocalISO(m.start), end: toLocalISO(addMinutes(m.start, duration)) }),
    onSuccess: (events) => {
      toast.success(`Réunion ajoutée dans l'agenda des ${events.length} membres 📅`);
      setMeeting(null);
      qc.invalidateQueries({ queryKey: ["events"] });
      search.mutate();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const byDay = useMemo(() => {
    const m = new Map<string, Slot[]>();
    slots?.forEach((s) => {
      const k = new Date(s.start).toDateString();
      m.set(k, [...(m.get(k) ?? []), s]);
    });
    return [...m.values()];
  }, [slots]);

  // validation de l'heure choisie dans la fenêtre libre
  const meetingStart = meeting ? fromInputs(toDateInput(new Date(meeting.slot.start)), meeting.time) : null;
  const meetingValid = !!meeting && !!meetingStart &&
    meetingStart >= new Date(meeting.slot.start) && addMinutes(meetingStart, duration) <= new Date(meeting.slot.end);

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <Card className="p-5 lg:self-start">
        <h3 className="flex items-center gap-2 font-semibold text-slate-800"><CalendarSearch className="h-4 w-4 text-brand-600" /> Trouver un créneau</h3>
        <p className="mt-1 text-xs text-slate-500">Croise les agendas (cours, perso, réunions, sessions de travail) de tous les membres.</p>
        <div className="mt-3"><AvatarStack users={group.members} /></div>
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); search.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Du</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} required /></div>
            <div><label className="label">Au</label><input type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} required /></div>
          </div>
          <div>
            <label className="label">Durée de la réunion</label>
            <div className="flex flex-wrap gap-1.5">
              {DURATIONS.map((d) => (
                <button type="button" key={d} onClick={() => setDuration(d)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ring-1 ring-inset transition ${duration === d ? "bg-brand-600 text-onbrand ring-brand-600" : "bg-surface text-slate-600 ring-slate-300 hover:bg-slate-50"}`}>
                  {fmtDuration(d)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Pas avant</label>
              <select className="input" value={dayStart} onChange={(e) => setDayStart(Number(e.target.value))}>
                {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => <option key={h} value={h}>{h} h</option>)}
              </select></div>
            <div><label className="label">Pas après</label>
              <select className="input" value={dayEnd} onChange={(e) => setDayEnd(Number(e.target.value))}>
                {Array.from({ length: 17 }, (_, i) => i + 8).map((h) => <option key={h} value={h}>{h} h</option>)}
              </select></div>
          </div>
          <Button type="submit" className="w-full" loading={search.isPending}>Chercher</Button>
        </form>
      </Card>

      <div>
        {slots === null ? (
          <EmptyState icon={<Clock className="h-10 w-10" />} title="Fini les sondages interminables">
            Lancez une recherche : seuls les créneaux où <b>tout le monde</b> est libre s'affichent.
          </EmptyState>
        ) : slots.length === 0 ? (
          <EmptyState icon={<Clock className="h-10 w-10" />} title="Aucun créneau commun">
            Élargissez la période, la plage horaire ou réduisez la durée.
          </EmptyState>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-slate-500">{slots.length} créneau(x) où les {group.members.length} membres sont disponibles.</p>
            {byDay.map((day) => (
              <div key={day[0].start}>
                <p className="mb-2 text-sm font-semibold capitalize text-slate-700">{fmtDayLong(day[0].start)}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {day.map((s) => (
                    <Card key={s.start} className="flex items-center justify-between gap-3 p-3">
                      <div>
                        <p className="font-semibold tabular-nums text-slate-800">{fmtTime(s.start)} – {fmtTime(s.end)}</p>
                        <p className="text-xs text-emerald-600">{fmtDuration(minutesBetween(s.start, s.end))} libres pour tous</p>
                      </div>
                      <Button size="sm" onClick={() => setMeeting({ slot: s, title: "Réunion de groupe", time: toTimeInput(new Date(s.start)) })}>
                        <CalendarCheck2 className="h-3.5 w-3.5" /> Créer la réunion
                      </Button>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={!!meeting} onClose={() => setMeeting(null)} title="Créer la réunion"
        footer={<>
          <Button variant="secondary" onClick={() => setMeeting(null)}>Annuler</Button>
          <Button disabled={!meetingValid || !meeting?.title.trim()} loading={createMeeting.isPending}
            onClick={() => meeting && meetingStart && createMeeting.mutate({ title: meeting.title, start: meetingStart })}>
            Ajouter à tous les agendas
          </Button>
        </>}>
        {meeting && (
          <div className="space-y-3">
            <p className="text-sm capitalize text-slate-600">
              {fmtDayLong(meeting.slot.start)} · fenêtre libre {fmtTime(meeting.slot.start)} – {fmtTime(meeting.slot.end)}
            </p>
            <div><label className="label">Titre</label>
              <input className="input" value={meeting.title} onChange={(e) => setMeeting({ ...meeting, title: e.target.value })} autoFocus /></div>
            <div><label className="label">Début ({fmtDuration(duration)})</label>
              <input type="time" className="input" step={900} value={meeting.time} onChange={(e) => setMeeting({ ...meeting, time: e.target.value })} />
              {!meetingValid && <p className="mt-1 text-xs text-rose-600">La réunion doit tenir dans la fenêtre libre.</p>}
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <AvatarStack users={group.members} /> sera ajoutée dans l'agenda de chacun.
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
