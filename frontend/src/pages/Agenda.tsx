import type { DateSelectArg, EventClickArg, LocaleInput } from "@fullcalendar/core";
import enLocale from "@fullcalendar/core/locales/en-gb";
import esLocale from "@fullcalendar/core/locales/es";
import frLocale from "@fullcalendar/core/locales/fr";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, MapPin, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, personalApi, type CalEvent, type EventKind, type PersonalTask } from "../api";
import { Button, Card, Modal, PageHeader } from "../components/ui";
import { useI18n, type Lang } from "../i18n";
import { KIND, PERSO, PRIORITY } from "../lib/constants";
import { fmtDate, fmtDayLong, fmtMinutes, fmtTime, fromInputs, toDateInput, toLocalISO, toTimeInput } from "../lib/dates";

const FC_LOCALES: Record<Lang, LocaleInput> = { fr: frLocale, en: enLocale, es: esLocale };
const DMY = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

type Draft = { id?: number; title: string; date: string; start: string; end: string; kind: EventKind; location: string };

export default function Agenda() {
  const qc = useQueryClient();
  const { t, tErr, lang } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const [selectedTask, setSelectedTask] = useState<PersonalTask | null>(null);
  const { data: personal = [] } = useQuery({ queryKey: ["personal"], queryFn: personalApi.list });
  const toggleTask = useMutation({
    mutationFn: (x: PersonalTask) => personalApi.update(x.id, { done: !x.done }),
    onSuccess: (x) => { if (x.done) toast.success(t("task_completed")); setSelectedTask(null); qc.invalidateQueries({ queryKey: ["personal"] }); },
    onError: (e) => toast.error(tErr(e)),
  });

  const { data: events = [] } = useQuery({
    queryKey: ["events", range?.start, range?.end],
    queryFn: () => api.events.list(range!.start, range!.end),
    enabled: !!range,
    placeholderData: (prev) => prev,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["events"] });

  const importIcs = useMutation({
    mutationFn: api.events.importIcs,
    onSuccess: (r) => {
      toast.success(t("imported_n", { n: r.imported }) + (r.skipped ? t("skipped_n", { n: r.skipped }) : ""));
      invalidate();
    },
    onError: (e) => toast.error(tErr(e)),
  });

  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = {
        title: d.title, kind: d.kind, location: d.location || null,
        start: toLocalISO(fromInputs(d.date, d.start)), end: toLocalISO(fromInputs(d.date, d.end)),
      };
      return d.id ? api.events.update(d.id, body) : api.events.create(body);
    },
    onSuccess: () => { toast.success(t("event_saved")); setDraft(null); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.events.remove(id),
    onSuccess: () => { toast.success(t("event_deleted")); setSelected(null); invalidate(); },
    onError: (e) => toast.error(tErr(e)),
  });

  function onSelect(arg: DateSelectArg) {
    setDraft({ title: "", date: toDateInput(arg.start), start: toTimeInput(arg.start), end: toTimeInput(arg.end), kind: "perso", location: "" });
    arg.view.calendar.unselect();
  }

  function onClick(arg: EventClickArg) {
    if (arg.event.id.startsWith("p")) {
      setSelectedTask(personal.find((x) => `p${x.id}` === arg.event.id) ?? null);
      return;
    }
    const ev = events.find((e) => e.id === Number(arg.event.id));
    if (ev) setSelected(ev);
  }

  function newEvent() {
    const s = new Date();
    s.setMinutes(0, 0, 0);
    s.setHours(s.getHours() + 1);
    const e = new Date(s.getTime() + 3_600_000);
    setDraft({ title: "", date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(e), kind: "perso", location: "" });
  }

  return (
    <>
      <PageHeader
        title={t("nav_agenda")}
        subtitle={t("agenda_sub")}
        actions={<>
          <input ref={fileRef} type="file" accept=".ics,text/calendar" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importIcs.mutate(f); e.target.value = ""; }} />
          <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={importIcs.isPending}>
            <Upload className="h-4 w-4" /> {t("import_ics")}
          </Button>
          <Button onClick={newEvent}><CalendarPlus className="h-4 w-4" /> {t("new_event")}</Button>
        </>}
      />

      <div className="mb-3 flex flex-wrap gap-3">
        {(Object.keys(KIND) as EventKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <span className="h-3 w-3 rounded" style={{ backgroundColor: KIND[k].color }} /> {t(KIND[k].label)}
          </span>
        ))}
        <span className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <span className="h-3 w-3 rounded" style={{ backgroundColor: PERSO.color }} /> {t("badge_perso")} · {t("nav_personal")}
        </span>
      </div>

      <Card className="p-3 sm:p-4">
        <FullCalendar
          plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
          locale={FC_LOCALES[lang]}
          initialView={window.innerWidth < 768 ? "timeGridDay" : "timeGridWeek"}
          headerToolbar={{ left: "prev,next today", center: "title", right: "timeGridDay,timeGridWeek,dayGridMonth" }}
          views={{
            timeGridWeek: { titleFormat: DMY, dayHeaderFormat: { weekday: "short", day: "2-digit", month: "2-digit" } },
            timeGridDay: { titleFormat: { weekday: "long", ...DMY }, dayHeaderFormat: { weekday: "long", ...DMY } },
          }}
          height="72vh"
          slotMinTime="07:30:00"
          slotMaxTime="22:00:00"
          allDaySlot
          allDayContent={t("badge_perso")}
          nowIndicator
          weekends
          selectable
          selectMirror
          select={onSelect}
          eventClick={onClick}
          datesSet={(arg) => setRange({ start: toLocalISO(arg.start), end: toLocalISO(arg.end) })}
          events={[
            ...events.map((e) => ({
              id: String(e.id), title: e.title, start: e.start, end: e.end,
              backgroundColor: KIND[e.kind].bg, borderColor: KIND[e.kind].color, textColor: "#0f172a",
            })),
            // Travail personnel : affiché le jour de l'échéance, dans la ligne « journée »
            ...personal.map((x) => ({
              id: `p${x.id}`, title: `${x.done ? "✓ " : ""}${x.title}`, start: x.due.slice(0, 10), allDay: true,
              backgroundColor: PERSO.bg, borderColor: PERSO.color, textColor: "#064e3b",
              classNames: x.done ? ["line-through", "opacity-60"] : [],
            })),
          ]}
        />
      </Card>

      {/* Détail d'un événement */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title ?? ""}
        footer={selected && <>
          {selected.kind !== "tache" && (
            <Button variant="ghost" className="mr-auto text-rose-600 hover:bg-rose-50" loading={remove.isPending}
              onClick={() => remove.mutate(selected.id)}>
              <Trash2 className="h-4 w-4" /> {t("delete")}
            </Button>
          )}
          {(selected.kind === "perso" || selected.kind === "cours") && (
            <Button variant="secondary" onClick={() => {
              const s = new Date(selected.start), e = new Date(selected.end);
              setDraft({ id: selected.id, title: selected.title, date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(e), kind: selected.kind, location: selected.location ?? "" });
              setSelected(null);
            }}>{t("edit")}</Button>
          )}
          <Button onClick={() => setSelected(null)}>{t("close")}</Button>
        </>}>
        {selected && (
          <div className="space-y-3 text-sm">
            <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold"
              style={{ backgroundColor: KIND[selected.kind].bg, color: KIND[selected.kind].color }}>
              {t(KIND[selected.kind].label)}
            </span>
            <p className="capitalize text-slate-700">{fmtDayLong(selected.start)} · {fmtTime(selected.start)} – {fmtTime(selected.end)}</p>
            {selected.location && <p className="flex items-center gap-1.5 text-slate-600"><MapPin className="h-4 w-4" />{selected.location}</p>}
            {selected.kind === "tache" && (
              <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
                {t("task_session_note")}{" "}
                {selected.group_id && <Link className="font-semibold underline" to={`/groupes/${selected.group_id}`}>{t("see_group")}</Link>}
              </p>
            )}
            {selected.kind === "reunion" && selected.group_id && (
              <Link className="font-semibold text-brand-600 hover:underline" to={`/groupes/${selected.group_id}`}>{t("see_group_arrow")}</Link>
            )}
          </div>
        )}
      </Modal>

      {/* Tâche de travail personnel */}
      <Modal open={!!selectedTask} onClose={() => setSelectedTask(null)} title={selectedTask?.title ?? ""}
        footer={selectedTask && <>
          <Link to="/travail" className="mr-auto self-center text-sm font-medium text-brand-600 hover:underline">{t("open_personal")}</Link>
          <Button variant={selectedTask.done ? "secondary" : "primary"} loading={toggleTask.isPending} onClick={() => toggleTask.mutate(selectedTask)}>
            {selectedTask.done ? t("filter_todo") : t("mark_done")}
          </Button>
        </>}>
        {selectedTask && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: PERSO.bg, color: "#047857" }}>
                {t("badge_perso")} · {selectedTask.subject}
              </span>
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${PRIORITY[selectedTask.priority].cls}`}>
                {t(PRIORITY[selectedTask.priority].label)}
              </span>
            </div>
            <p className="text-slate-700">{t("deadline")} : {fmtDate(selectedTask.due)} · {fmtTime(selectedTask.due)}</p>
            <p className="text-slate-600">{t("duration")} : {fmtMinutes(selectedTask.est_minutes)}
              {selectedTask.focus_minutes > 0 && <> · 🍅 {t("focus_total", { n: selectedTask.focus_minutes })}</>}</p>
          </div>
        )}
      </Modal>

      {/* Création / édition */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("edit_event") : t("new_event")}
        footer={<>
          <Button variant="secondary" onClick={() => setDraft(null)}>{t("cancel")}</Button>
          <Button form="event-form" type="submit" loading={save.isPending}>{t("save")}</Button>
        </>}>
        {draft && (
          <form id="event-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(draft); }}>
            <div>
              <label className="label">{t("title")}</label>
              <input className="input" autoFocus required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={t("title_ph")} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="label">{t("date")}</label>
                <input type="date" className="input" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
              </div>
              <div>
                <label className="label">{t("start")}</label>
                <input type="time" className="input" required value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </div>
              <div>
                <label className="label">{t("end")}</label>
                <input type="time" className="input" required value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">{t("type")}</label>
                <select className="input" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as EventKind })}>
                  <option value="perso">{t("kind_perso")}</option>
                  <option value="cours">{t("kind_cours")}</option>
                </select>
              </div>
              <div>
                <label className="label">{t("location")}</label>
                <input className="input" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder={t("optional")} />
              </div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
