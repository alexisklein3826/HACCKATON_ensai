import type { DateSelectArg, EventClickArg, EventContentArg, LocaleInput } from "@fullcalendar/core";
import enLocale from "@fullcalendar/core/locales/en-gb";
import esLocale from "@fullcalendar/core/locales/es";
import frLocale from "@fullcalendar/core/locales/fr";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarPlus, Check, Clock, MapPin, Pencil, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, type CalEvent, type SlotType } from "../api";
import { SlotBadge } from "../components/SlotBadge";
import { Button, Card, Modal, PageHeader } from "../components/ui";
import { useI18n, type Lang } from "../i18n";
import { CREATABLE, FILTERS, PALETTE, SLOT, colorOf, labelOf, slotOf } from "../lib/agenda";
import { fmtDayLong, fmtTime, fromInputs, toDateInput, toLocalISO, toTimeInput } from "../lib/dates";

const FC_LOCALES: Record<Lang, LocaleInput> = { fr: frLocale, en: enLocale, es: esLocale };
const DMY = { day: "2-digit", month: "2-digit", year: "numeric" } as const;

type Draft = {
  id?: number; title: string; date: string; start: string; end: string; slot: SlotType;
  subject: string; color: string; colorTouched: boolean; location: string;
};

function EventCard({ arg }: { arg: EventContentArg }) {
  const e = arg.event.extendedProps.ev as CalEvent;
  const minutes = (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60_000;
  if (arg.view.type === "dayGridMonth") {
    return (
      <div className="flex w-full min-w-0 items-center gap-1 px-1 text-[11px]">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(e) }} />
        <span className="shrink-0 tabular-nums opacity-70">{fmtTime(e.start)}</span>
        <span className="truncate font-medium">{labelOf(e)}</span>
      </div>
    );
  }
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden px-1 py-0.5 leading-tight">
      <div className="flex min-w-0 items-start gap-1">
        <span className="line-clamp-2 min-w-0 flex-1 text-[12px] font-semibold">{labelOf(e)}</span>
        <SlotBadge e={e} />
      </div>
      {minutes >= 45 && (
        <span className="mt-0.5 truncate text-[11px] opacity-75">
          {fmtTime(e.start)}–{fmtTime(e.end)}{e.location ? ` · ${e.location}` : ""}
        </span>
      )}
    </div>
  );
}

export default function Agenda() {
  const qc = useQueryClient();
  const { t, tErr, lang } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const [filter, setFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);

  const { data: events = [] } = useQuery({
    queryKey: ["events", range?.start, range?.end],
    queryFn: () => api.events.list(range!.start, range!.end),
    enabled: !!range,
    placeholderData: (prev) => prev,
  });

  // Matières visibles sur la période (légende) et couleurs connues (formulaire)
  const subjects = useMemo(() => {
    const m = new Map<string, { color: string; n: number }>();
    events.forEach((e) => {
      if (!e.subject || slotOf(e) === "autre" || slotOf(e) === "groupe") return;
      const cur = m.get(e.subject);
      m.set(e.subject, { color: cur?.color ?? colorOf(e), n: (cur?.n ?? 0) + 1 });
    });
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [events]);
  const subjectColor = (s: string) => subjects.find(([name]) => name.toLowerCase() === s.trim().toLowerCase())?.[1].color;

  const activeTypes = FILTERS.find((f) => f.id === filter)?.types ?? null;
  const visible = events.filter((e) =>
    (!activeTypes || activeTypes.includes(slotOf(e))) && (!subjectFilter || e.subject === subjectFilter));
  const countFor = (types: SlotType[] | null) => events.filter((e) => !types || types.includes(slotOf(e))).length;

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
        title: d.title, location: d.location || null, slot_type: d.slot,
        subject: d.subject.trim() || null, color: d.color,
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

  const blankDraft = (s: Date, e: Date): Draft => ({
    title: "", date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(e), slot: "perso",
    subject: "", color: SLOT.perso.fallback, colorTouched: false, location: "",
  });

  function onSelect(arg: DateSelectArg) {
    setDraft(blankDraft(arg.start, arg.end));
    arg.view.calendar.unselect();
  }

  function onClick(arg: EventClickArg) {
    setSelected(arg.event.extendedProps.ev as CalEvent);
  }

  function newEvent() {
    const s = new Date();
    s.setMinutes(0, 0, 0);
    s.setHours(s.getHours() + 1);
    setDraft(blankDraft(s, new Date(s.getTime() + 3_600_000)));
  }

  function editEvent(e: CalEvent) {
    const s = new Date(e.start), en = new Date(e.end);
    setDraft({
      id: e.id, title: e.title, date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(en), slot: slotOf(e),
      subject: e.subject ?? "", color: colorOf(e), colorTouched: true, location: e.location ?? "",
    });
    setSelected(null);
  }

  // Matière choisie -> on reprend sa couleur, sauf si l'utilisateur a choisi une couleur à la main
  function setSubject(subject: string) {
    if (!draft) return;
    const known = subjectColor(subject);
    setDraft({ ...draft, subject, color: !draft.colorTouched && known ? known : draft.color });
  }
  function setSlot(slot: SlotType) {
    if (!draft) return;
    const subjectKnown = subjectColor(draft.subject);
    setDraft({ ...draft, slot, color: draft.colorTouched || subjectKnown ? draft.color : SLOT[slot].fallback });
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

      {/* Filtres par type */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {FILTERS.map((f) => {
          const dot = f.types ? SLOT[f.types[0]].fallback : null;
          return (
            <button key={f.id} onClick={() => setFilter(f.id)}
              className={clsx("flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition",
                filter === f.id ? "bg-brand-600 text-onbrand ring-brand-600" : "bg-surface text-slate-600 ring-slate-200 hover:bg-slate-100")}>
              {dot && <span className="h-2 w-2 rounded-full" style={{ backgroundColor: dot }} />}
              {t(f.label)}
              <span className={clsx("tabular-nums", filter === f.id ? "opacity-80" : "text-slate-400")}>{countFor(f.types)}</span>
            </button>
          );
        })}
      </div>

      {/* Légende des matières (cliquable pour filtrer) */}
      {subjects.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{t("subjects_legend")}</span>
          <button onClick={() => setSubjectFilter(null)}
            className={clsx("rounded-full px-2.5 py-1 text-xs font-medium transition",
              !subjectFilter ? "bg-slate-800 text-slate-50" : "text-slate-500 hover:bg-slate-100")}>
            {t("show_all_subjects")}
          </button>
          {subjects.map(([name, { color }]) => (
            <button key={name} onClick={() => setSubjectFilter(subjectFilter === name ? null : name)} title={name}
              className={clsx("flex max-w-[16rem] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition",
                subjectFilter === name ? "ring-2" : "ring-transparent hover:ring-slate-200",
                subjectFilter && subjectFilter !== name && "opacity-50")}
              style={{ backgroundColor: `${color}26`, ...(subjectFilter === name ? { boxShadow: `inset 0 0 0 2px ${color}` } : {}) }}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span className="truncate text-slate-700">{name}</span>
            </button>
          ))}
        </div>
      )}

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
          height="74vh"
          slotMinTime="07:30:00"
          slotMaxTime="21:30:00"
          allDaySlot={false}
          nowIndicator
          weekends
          selectable
          selectMirror
          select={onSelect}
          eventClick={onClick}
          eventContent={(arg) => <EventCard arg={arg} />}
          eventClassNames="cf-event"
          datesSet={(arg) => setRange({ start: toLocalISO(arg.start), end: toLocalISO(arg.end) })}
          events={visible.map((e) => {
            const c = colorOf(e);
            return {
              id: String(e.id), start: e.start, end: e.end, title: labelOf(e),
              backgroundColor: `${c}2e`, borderColor: c, textColor: "rgb(var(--slate-900))",
              extendedProps: { ev: e },
            };
          })}
        />
      </Card>

      {/* Détail d'un créneau */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? labelOf(selected) : ""}
        footer={selected && <>
          {!selected.task_id && (
            <Button variant="ghost" className="mr-auto text-rose-600 hover:bg-rose-50" loading={remove.isPending}
              onClick={() => remove.mutate(selected.id)}>
              <Trash2 className="h-4 w-4" /> {t("delete")}
            </Button>
          )}
          {!selected.task_id && <Button variant="secondary" onClick={() => editEvent(selected)}><Pencil className="h-4 w-4" /> {t("edit")}</Button>}
          <Button onClick={() => setSelected(null)}>{t("close")}</Button>
        </>}>
        {selected && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <SlotBadge e={selected} className="px-2 py-0.5 text-[11px]" />
              <span className="text-xs font-medium text-slate-500">{t(SLOT[slotOf(selected)].long)}</span>
              {selected.subject && (
                <span className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium text-slate-700"
                  style={{ backgroundColor: `${colorOf(selected)}26` }}>
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: colorOf(selected) }} /> {selected.subject}
                </span>
              )}
            </div>
            {selected.title !== labelOf(selected) && <p className="text-slate-700">{selected.title}</p>}
            <p className="flex items-center gap-1.5 capitalize text-slate-700">
              <Clock className="h-4 w-4 text-slate-400" /> {fmtDayLong(selected.start)} · {fmtTime(selected.start)} – {fmtTime(selected.end)}
            </p>
            {selected.location && <p className="flex items-center gap-1.5 text-slate-600"><MapPin className="h-4 w-4 text-slate-400" />{selected.location}</p>}
            {selected.kind === "tache" && selected.task_id && (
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

      {/* Création / édition */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? t("edit_event") : t("new_event")}
        footer={<>
          <Button variant="secondary" onClick={() => setDraft(null)}>{t("cancel")}</Button>
          <Button form="event-form" type="submit" loading={save.isPending}>{t("save")}</Button>
        </>}>
        {draft && (
          <form id="event-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(draft); }}>
            <div>
              <label className="label">{t("title")}</label>
              <input className="input" autoFocus required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={t("title_ph")} />
            </div>

            <div>
              <label className="label">{t("slot_type_label")}</label>
              <div className="grid grid-cols-3 gap-1.5">
                {CREATABLE.map((s) => (
                  <button type="button" key={s} onClick={() => setSlot(s)}
                    className={clsx("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold ring-1 ring-inset transition",
                      draft.slot === s ? "bg-brand-50 text-brand-700 ring-2 ring-brand-500" : "text-slate-600 ring-slate-300 hover:bg-slate-100")}>
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SLOT[s].fallback }} />
                    {t(SLOT[s].long).replace(/ \((CM|TD|TP)\)$/, "")}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div>
                <label className="label">{t("subject")}</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full" style={{ backgroundColor: draft.color }} />
                  <input className="input pl-8" list="agenda-subjects" value={draft.subject} onChange={(e) => setSubject(e.target.value)} placeholder={t("subject_ph")} />
                  <datalist id="agenda-subjects">{subjects.map(([name]) => <option key={name} value={name} />)}</datalist>
                </div>
              </div>
              <div>
                <label className="label">{t("subject_color")}</label>
                <input type="color" className="h-[38px] w-14 cursor-pointer rounded-lg border border-slate-300 bg-surface p-1"
                  value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value, colorTouched: true })} />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PALETTE.map((c) => (
                <button type="button" key={c} onClick={() => setDraft({ ...draft, color: c, colorTouched: true })} title={c}
                  className="flex h-6 w-6 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition hover:scale-110"
                  style={{ backgroundColor: c, boxShadow: draft.color === c ? `0 0 0 2px rgb(var(--surface)), 0 0 0 4px ${c}` : undefined }}>
                  {draft.color === c && <Check className="h-3.5 w-3.5 text-white" strokeWidth={3} />}
                </button>
              ))}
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
            <div>
              <label className="label">{t("location")}</label>
              <input className="input" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder={t("optional")} />
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
