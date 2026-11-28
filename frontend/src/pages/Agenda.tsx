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
import { CalendarPlus, ChevronLeft, ChevronRight, Clock, MapPin, Pencil, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, surveyApi, type CalEvent, type SlotType } from "../api";
import { MeetingRsvp } from "../components/MeetingRsvp";
import { SlotBadge } from "../components/SlotBadge";
import { Button, Card, ErrorState, Modal, PageHeader } from "../components/ui";
import { useI18n, type Lang } from "../i18n";
import { CREATABLE, FILTERS, SLOT, colorOf, labelOf, shortOf, slotOf } from "../lib/agenda";
import { fmtDayLong, fmtTime, fromInputs, toDateInput, toLocalISO, toTimeInput } from "../lib/dates";

const FC_LOCALES: Record<Lang, LocaleInput> = { fr: frLocale, en: enLocale, es: esLocale };
const DMY = { day: "2-digit", month: "2-digit", year: "numeric" } as const;
const DAY_W = 128; // largeur d'un jour en vue semaine sur mobile (px)

type Draft = {
  id?: number; title: string; date: string; start: string; end: string; slot: SlotType;
  subject: string; color: string; colorTouched: boolean; location: string;
};

function EventCard({ arg }: { arg: EventContentArg }) {
  const e = arg.event.extendedProps.ev as CalEvent | undefined;
  if (!e) return null; // créneaux préférés (fond)
  const minutes = (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60_000;
  const label = shortOf(e);
  if (arg.view.type === "dayGridMonth") {
    return (
      <div className="flex w-full min-w-0 items-center gap-1 px-1 text-[11px]">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorOf(e) }} />
        <span className="shrink-0 tabular-nums opacity-70">{fmtTime(e.start)}</span>
        <span className="truncate font-medium">{label}</span>
      </div>
    );
  }
  if (minutes < 45) {
    return (
      <div className="flex h-full min-w-0 items-center gap-1 overflow-hidden px-1.5 text-[11px] leading-tight">
        <span className="shrink-0 tabular-nums opacity-70">{fmtTime(e.start)}</span>
        <span className="truncate font-semibold">{label}</span>
      </div>
    );
  }
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden px-1.5 py-1 leading-tight">
      <div className="flex min-w-0 items-center gap-1">
        <span className="truncate text-[10.5px] tabular-nums opacity-70">{fmtTime(e.start)}–{fmtTime(e.end)}</span>
        <SlotBadge e={e} className="ml-auto" />
      </div>
      <span className={clsx("mt-0.5 min-w-0 break-words text-[12px] font-semibold", minutes >= 90 ? "line-clamp-3" : "line-clamp-2")}>{label}</span>
      {minutes >= 60 && e.location && (
        <span className="mt-auto flex min-w-0 items-center gap-0.5 pt-0.5 text-[10.5px] opacity-70">
          <MapPin className="h-3 w-3 shrink-0" /><span className="truncate">{e.location}</span>
        </span>
      )}
    </div>
  );
}

const WEEKEND_KEY = "cf-agenda-weekend";
function loadWeekend(): boolean | null {
  try { const v = localStorage.getItem(WEEKEND_KEY); return v === null ? null : v === "1"; } catch { return null; }
}

export default function Agenda() {
  const qc = useQueryClient();
  const { t, tErr, lang } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<CalEvent | null>(null);
  const [hover, setHover] = useState<{ e: CalEvent; x: number; y: number } | null>(null); // carte au survol
  const [filter, setFilter] = useState("all");
  const calRef = useRef<FullCalendar>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("");
  const [view, setView] = useState("timeGridWeek");
  const [mobile, setMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const onResize = () => setMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const bt = (FC_LOCALES[lang] as { buttonText?: Record<string, string> }).buttonText ?? {};

  const { data: profile } = useQuery({ queryKey: ["profile"], queryFn: surveyApi.profile });
  // Heures d'éveil (le reste est grisé) et créneaux « j'aime travailler » (léger surlignage)
  const hhmm = (s: string, deltaMin: number) => {
    const [h, m] = s.split(":").map(Number);
    const tot = Math.min(24 * 60, Math.max(0, h * 60 + m + deltaMin));
    return `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
  };
  const endOf = (wake: string, sleep: string) => (sleep <= wake ? "24:00" : hhmm(sleep, -60));
  const businessHours = profile?.exists ? [
    { daysOfWeek: [1, 2, 3, 4, 5], startTime: hhmm(profile.wake_week, 60), endTime: endOf(profile.wake_week, profile.sleep_week) },
    { daysOfWeek: [0, 6], startTime: hhmm(profile.wake_weekend, 60), endTime: endOf(profile.wake_weekend, profile.sleep_weekend) },
  ] : undefined;
  const PERIOD_TIMES = { matin: ["08:00", "12:00"], aprem: ["13:00", "18:00"], soir: ["18:00", "22:00"] } as const;
  const prefBg = profile?.exists ? profile.availability.flatMap((periods, d) => periods.map((per) => ({
    daysOfWeek: [(d + 1) % 7], startTime: PERIOD_TIMES[per][0], endTime: PERIOD_TIMES[per][1],
    display: "background" as const, backgroundColor: "rgb(var(--brand-500) / 0.07)", classNames: ["cf-pref"],
  }))) : [];
  const { data: events = [], error: eventsError, refetch } = useQuery({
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

  const activeTypes = FILTERS.find((f) => f.id === filter)?.types ?? null;
  const visible = events.filter((e) =>
    e.rsvp !== "declined" && (!activeTypes || activeTypes.includes(slotOf(e))));
  const countFor = (types: SlotType[] | null) => events.filter((e) => !types || types.includes(slotOf(e))).length;

  // Plage horaire : du 1er au dernier créneau de la période (au moins 8 h – 20 h, au plus jusqu'à 2 h du matin)
  const [minTime, maxTime] = useMemo(() => {
    let lo = 8, hi = 20;
    visible.forEach((e) => {
      const s = new Date(e.start), en = new Date(e.end);
      const day = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
      lo = Math.min(lo, s.getHours());
      hi = Math.max(hi, Math.ceil((en.getTime() - day) / 3_600_000) + 1);
    });
    const hms = (h: number) => `${String(h).padStart(2, "0")}:00:00`;
    return [hms(lo), hms(Math.min(26, hi))];
  }, [visible]);

  // Week-end : choix mémorisé, sinon affiché seulement s'il y a des créneaux le samedi ou le dimanche
  const [weekendPref, setWeekendPref] = useState<boolean | null>(loadWeekend);
  const hasWeekend = visible.some((e) => [0, 6].includes(new Date(e.start).getDay()));
  const showWeekend = weekendPref ?? hasWeekend;
  const toggleWeekend = () => {
    setWeekendPref(!showWeekend);
    try { localStorage.setItem(WEEKEND_KEY, showWeekend ? "0" : "1"); } catch { /* stockage indisponible */ }
  };
  const loc = lang === "en" ? "en-GB" : lang;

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
        subject: d.subject.trim() || null,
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

  function setSlot(slot: SlotType) {
    if (draft) setDraft({ ...draft, slot });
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
        {FILTERS.filter((f) => !f.types || f.id === filter || countFor(f.types) > 0).map((f) => {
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
        {view === "timeGridWeek" && (
          <button onClick={toggleWeekend} aria-pressed={showWeekend}
            className={clsx("ml-auto rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition",
              showWeekend ? "bg-slate-800 text-white ring-slate-800" : "bg-surface text-slate-600 ring-slate-200 hover:bg-slate-100")}>
            {t("agenda_weekend")}
          </button>
        )}
      </div>

      {/* Barre de navigation mobile (hors de la zone qui défile horizontalement) */}
      {mobile && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-lg ring-1 ring-inset ring-slate-300">
            <button className="px-2.5 py-2 text-slate-700" onClick={() => calRef.current?.getApi().prev()} aria-label="prev"><ChevronLeft className="h-4 w-4" /></button>
            <button className="border-x border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700" onClick={() => calRef.current?.getApi().today()}>{bt.today ?? "Today"}</button>
            <button className="px-2.5 py-2 text-slate-700" onClick={() => calRef.current?.getApi().next()} aria-label="next"><ChevronRight className="h-4 w-4" /></button>
          </div>
          <div className="ml-auto flex overflow-hidden rounded-lg ring-1 ring-inset ring-slate-300">
            {(["timeGridDay", "timeGridWeek", "dayGridMonth"] as const).map((v) => (
              <button key={v} onClick={() => calRef.current?.getApi().changeView(v)}
                className={clsx("px-3 py-2 text-xs font-semibold capitalize", view === v ? "bg-brand-600 text-onbrand" : "text-slate-700")}>
                {v === "timeGridDay" ? bt.day ?? "Day" : v === "timeGridWeek" ? bt.week ?? "Week" : bt.month ?? "Month"}
              </button>
            ))}
          </div>
          <p className="w-full font-head text-base font-semibold capitalize text-slate-900">{title}</p>
        </div>
      )}

      {eventsError && <div className="mb-3"><ErrorState error={eventsError} onRetry={refetch} /></div>}
      <Card className="p-3 sm:p-4">
        <div ref={scrollRef} className={clsx(mobile && view === "timeGridWeek" && "cf-hscroll -mx-3 overflow-x-auto overscroll-x-contain px-3")}>
        <div style={mobile && view === "timeGridWeek" ? { minWidth: 7 * DAY_W + 44 } : undefined}>
        <FullCalendar
          ref={calRef}
          plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
          locale={FC_LOCALES[lang]}
          initialView="timeGridWeek"
          headerToolbar={mobile ? false : { left: "prev,next today", center: "title", right: "timeGridDay,timeGridWeek,dayGridMonth" }}
          views={{
            timeGridWeek: { titleFormat: DMY, dayHeaderFormat: mobile ? { weekday: "short", day: "2-digit" } : { weekday: "short", day: "2-digit", month: "2-digit" } },
            timeGridDay: { titleFormat: { weekday: "long", ...DMY }, dayHeaderFormat: { weekday: "long", ...DMY } },
          }}
          height={mobile ? "auto" : "74vh"}
          slotMinTime={minTime}
          slotMaxTime={maxTime} /* jusqu'à 2 h du matin max (créneaux après minuit = colonne de la veille) */
          slotDuration="00:30:00"
          slotLabelInterval="01:00"
          expandRows
          slotEventOverlap={false}
          weekends={showWeekend || view !== "timeGridWeek"}
          dayHeaderContent={(arg) => arg.view.type !== "timeGridWeek" ? arg.text : (
            <span className="flex flex-col items-center gap-0.5 py-0.5 leading-none">
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                {arg.date.toLocaleDateString(loc, { weekday: "short" }).replace(".", "")}
              </span>
              <span className={clsx("flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-base font-bold",
                arg.isToday ? "bg-brand-600 text-onbrand" : "text-slate-800")}>{arg.date.getDate()}</span>
            </span>
          )}
          allDaySlot={false}
          businessHours={businessHours}
          scrollTime={profile?.exists ? hhmm(profile.wake_week, 60) + ":00" : "08:00:00"}
          nowIndicator
          selectable
          selectMirror
          select={onSelect}
          eventClick={onClick}
          eventMouseEnter={(info) => {
            const ev = info.event.extendedProps.ev as CalEvent | undefined;
            if (ev) setHover({ e: ev, x: info.jsEvent.clientX, y: info.jsEvent.clientY });
          }}
          eventMouseLeave={() => setHover(null)}
          eventContent={(arg) => <EventCard arg={arg} />}
          eventClassNames={(arg) => (arg.event.display === "background" ? []
            : arg.event.extendedProps.ev?.rsvp === "pending" ? ["cf-event", "cf-pending"] : ["cf-event"])}
          datesSet={(arg) => {
            setRange({ start: toLocalISO(arg.start), end: toLocalISO(new Date(arg.end.getTime() + 2 * 3_600_000)) }); // + nuit jusqu'à 2 h
            setTitle(arg.view.title);
            setView(arg.view.type);
            // Semaine sur mobile : on fait défiler jusqu'au jour courant (ou lundi)
            requestAnimationFrame(() => {
              const el = scrollRef.current;
              if (!el || arg.view.type !== "timeGridWeek") return;
              const idx = Math.floor((Date.now() - arg.start.getTime()) / 86_400_000);
              el.scrollLeft = idx >= 0 && idx < 7 ? idx * DAY_W : 0;
            });
          }}
          events={[...(view === "timeGridDay" ? prefBg : []), ...visible.map((e) => {
            const c = colorOf(e);
            return {
              id: String(e.id), start: e.start, end: e.end, title: labelOf(e),
              backgroundColor: `color-mix(in srgb, ${c} 24%, rgb(var(--surface)))`, borderColor: c, // opaque : la grille ne se voit plus à travers textColor: "rgb(var(--slate-900))",
              extendedProps: { ev: e },
            };
          })]}
        />
        </div>
        </div>
      </Card>

      {/* Survol : nom complet, horaires, salle */}
      {hover && (
        <div className="pointer-events-none fixed z-50 w-72 rounded-xl bg-surface p-3 text-sm shadow-xl ring-1 ring-slate-200"
          style={{ left: Math.min(hover.x + 16, window.innerWidth - 300), top: Math.min(hover.y + 16, window.innerHeight - 170) }}>
          <div className="flex items-start gap-2">
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(hover.e) }} />
            <p className="min-w-0 flex-1 font-semibold leading-snug text-slate-900">{hover.e.title.split(" · ")[0]}</p>
            <SlotBadge e={hover.e} />
          </div>
          {hover.e.title.includes(" · ") && <p className="mt-1 pl-4 text-xs text-slate-500">{hover.e.title.split(" · ").slice(1).join(" · ")}</p>}
          {hover.e.subject && hover.e.subject !== hover.e.title.split(" · ")[0] && !hover.e.title.includes(" · ") && (
            <p className="mt-1 pl-4 text-xs text-slate-500">{hover.e.subject}</p>
          )}
          <p className="mt-2 flex items-center gap-1.5 pl-4 text-xs capitalize text-slate-600">
            <Clock className="h-3.5 w-3.5" /> {fmtDayLong(hover.e.start)} · {fmtTime(hover.e.start)}–{fmtTime(hover.e.end)}
          </p>
          {hover.e.location && <p className="mt-1 flex items-center gap-1.5 pl-4 text-xs text-slate-600"><MapPin className="h-3.5 w-3.5" /> {hover.e.location}</p>}
          <p className="mt-2 pl-4 text-[11px] text-slate-400">{t("ev_more_info")}</p>
        </div>
      )}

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
            {selected.kind === "reunion" && selected.rsvp && (
              <MeetingRsvp e={selected} onDone={(e) => setSelected(e.rsvp === "declined" ? null : { ...selected, rsvp: e.rsvp })} />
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

            <div>
              <label className="label">{t("subject")}</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full" style={{ backgroundColor: SLOT[draft.slot].fallback }} />
                <input className="input pl-8" list="agenda-subjects" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} placeholder={t("subject_ph")} />
                <datalist id="agenda-subjects">{subjects.map(([name]) => <option key={name} value={name} />)}</datalist>
              </div>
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
