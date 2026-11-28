import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck2, CalendarSearch, Clock } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api, surveyApi, type Group, type Slot } from "../../api";
import { MODE_KEY } from "../../lib/survey";
import clsx from "clsx";
import { useAuth } from "../../auth";
import { Avatar, AvatarStack, Button, Card, EmptyState, Modal } from "../../components/ui";
import { useI18n } from "../../i18n";
import {
  addDays, addMinutes, fmtDayLong, fmtDuration, fmtTime, fromInputs, minutesBetween, toDateInput, toLocalISO, toTimeInput,
} from "../../lib/dates";

const DURATIONS = [30, 60, 90, 120, 180];

export default function SlotsTab({ group }: { group: Group }) {
  const qc = useQueryClient();
  const { data: team } = useQuery({ queryKey: ["team", group.id], queryFn: () => surveyApi.team(group.id) });
  const { t, tErr } = useI18n();
  const [from, setFrom] = useState(toDateInput(new Date()));
  const [to, setTo] = useState(toDateInput(addDays(new Date(), 7)));
  const [duration, setDuration] = useState(60);
  const [dayStart, setDayStart] = useState(8);
  const [dayEnd, setDayEnd] = useState(20);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [meeting, setMeeting] = useState<{ slot: Slot; title: string; time: string } | null>(null);
  const { user } = useAuth();
  const [picked, setPicked] = useState<number[]>(() => group.members.map((m) => m.id)); // participants
  const everyone = picked.length >= group.members.length;
  const people = group.members.filter((m) => picked.includes(m.id));
  const memberIds = everyone ? undefined : picked;
  function toggle(id: number) {
    if (id === user?.id) return; // l'organisateur participe toujours
    setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    setSlots(null);
  }

  const search = useMutation({
    mutationFn: () => {
      const start = fromInputs(from, "00:00");
      const now = new Date();
      now.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0); // quart d'heure suivant
      return api.groups.slots(group.id, {
        start: toLocalISO(start < now ? now : start),
        end: toLocalISO(fromInputs(to, "23:59")),
        duration_minutes: duration, day_start_hour: dayStart, day_end_hour: dayEnd, member_ids: memberIds,
      });
    },
    onSuccess: setSlots,
    onError: (e) => toast.error(tErr(e)),
  });

  const createMeeting = useMutation({
    mutationFn: (m: { title: string; start: Date }) =>
      api.groups.createMeeting(group.id, { title: m.title, start: toLocalISO(m.start), end: toLocalISO(addMinutes(m.start, duration)), member_ids: memberIds }),
    onSuccess: (events) => {
      toast.success(t("meeting_created", { n: events.length }));
      setMeeting(null);
      qc.invalidateQueries({ queryKey: ["events"] });
      search.mutate();
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const byDay = useMemo(() => {
    const m = new Map<string, Slot[]>();
    slots?.forEach((s) => {
      const k = new Date(s.start).toDateString();
      m.set(k, [...(m.get(k) ?? []), s]);
    });
    return [...m.values()];
  }, [slots]);

  const meetingStart = meeting ? fromInputs(toDateInput(new Date(meeting.slot.start)), meeting.time) : null;
  const meetingValid = !!meeting && !!meetingStart &&
    meetingStart >= new Date(meeting.slot.start) && addMinutes(meetingStart, duration) <= new Date(meeting.slot.end);

  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <Card className="p-5 lg:self-start">
        <h3 className="flex items-center gap-2 font-semibold text-slate-800"><CalendarSearch className="h-4 w-4 text-brand-600" /> {t("find_slot")}</h3>
        <p className="mt-1 text-xs text-slate-500">{t("slots_sub")}</p>
        {team && team.meeting_mode !== "indifferent" && (
          <p className="mt-2 rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700">{t("slots_mode", { mode: t(MODE_KEY[team.meeting_mode]) })}</p>
        )}
        <div className="mt-3">
          <p className="label">{t("participants")} <span className="font-normal text-slate-400">· {everyone ? t("whole_group") : `${people.length}/${group.members.length}`}</span></p>
          <div className="flex flex-wrap gap-1.5">
            {group.members.map((m) => {
              const on = picked.includes(m.id);
              return (
                <button key={m.id} type="button" onClick={() => toggle(m.id)} aria-pressed={on} disabled={m.id === user?.id}
                  className={clsx("flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs font-medium ring-1 ring-inset transition",
                    on ? "bg-brand-50 text-brand-700 ring-brand-300" : "text-slate-400 ring-slate-200 opacity-60 hover:opacity-100")}>
                  <Avatar user={m} size={6} /> {m.display_name.split(" ")[0]}
                </button>
              );
            })}
          </div>
        </div>
        <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); search.mutate(); }}>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">{t("from")}</label><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} required /></div>
            <div><label className="label">{t("to")}</label><input type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} required /></div>
          </div>
          <div>
            <label className="label">{t("meeting_duration")}</label>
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
            <div><label className="label">{t("not_before")}</label>
              <select className="input" value={dayStart} onChange={(e) => setDayStart(Number(e.target.value))}>
                {Array.from({ length: 17 }, (_, i) => i + 6).map((h) => <option key={h} value={h}>{h} h</option>)}
              </select></div>
            <div><label className="label">{t("not_after")}</label>
              <select className="input" value={dayEnd} onChange={(e) => setDayEnd(Number(e.target.value))}>
                {Array.from({ length: 17 }, (_, i) => i + 8).map((h) => <option key={h} value={h}>{h} h</option>)}
              </select></div>
          </div>
          <Button type="submit" className="w-full" loading={search.isPending}>{t("search_btn")}</Button>
        </form>
      </Card>

      <div>
        {slots === null ? (
          <EmptyState icon={<Clock className="h-10 w-10" />} title={t("slots_intro_title")}>{t("slots_intro_text")}</EmptyState>
        ) : slots.length === 0 ? (
          <EmptyState icon={<Clock className="h-10 w-10" />} title={t("no_slots_title")}>{t("no_slots_text")}</EmptyState>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-slate-500">{t("slots_found", { n: slots.length, m: people.length })}</p>
            {byDay.map((day) => (
              <div key={day[0].start}>
                <p className="mb-2 text-sm font-semibold capitalize text-slate-700">{fmtDayLong(day[0].start)}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {day.map((s) => (
                    <Card key={s.start} className="flex items-center justify-between gap-3 p-3">
                      <div>
                        <p className="font-semibold tabular-nums text-slate-800">{fmtTime(s.start)} – {fmtTime(s.end)}</p>
                        <p className="text-xs text-emerald-600">{t("free_for_all", { d: fmtDuration(minutesBetween(s.start, s.end)) })}</p>
                        {s.ideal && <span className="mt-1 inline-flex rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">★ {t("slot_ideal")}</span>}
                      </div>
                      <Button size="sm" onClick={() => setMeeting({ slot: s, title: t("meeting_default"), time: toTimeInput(new Date(s.start)) })}>
                        <CalendarCheck2 className="h-3.5 w-3.5" /> {t("create_meeting")}
                      </Button>
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={!!meeting} onClose={() => setMeeting(null)} title={t("create_meeting")}
        footer={<>
          <Button variant="secondary" onClick={() => setMeeting(null)}>{t("cancel")}</Button>
          <Button disabled={!meetingValid || !meeting?.title.trim()} loading={createMeeting.isPending}
            onClick={() => meeting && meetingStart && createMeeting.mutate({ title: meeting.title, start: meetingStart })}>
            {t("add_all_agendas")}
          </Button>
        </>}>
        {meeting && (
          <div className="space-y-3">
            <p className="text-sm capitalize text-slate-600">
              {fmtDayLong(meeting.slot.start)} · {t("free_window", { a: fmtTime(meeting.slot.start), b: fmtTime(meeting.slot.end) })}
            </p>
            <div><label className="label">{t("title")}</label>
              <input className="input" value={meeting.title} onChange={(e) => setMeeting({ ...meeting, title: e.target.value })} autoFocus /></div>
            <div><label className="label">{t("start_with_duration", { d: fmtDuration(duration) })}</label>
              <input type="time" className="input" step={900} value={meeting.time} onChange={(e) => setMeeting({ ...meeting, time: e.target.value })} />
              {!meetingValid && <p className="mt-1 text-xs text-rose-600">{t("meeting_must_fit")}</p>}
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <AvatarStack users={people} /> {everyone ? t("will_be_added") : t("will_be_added_some", { n: people.length })}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
