import frLocale from "@fullcalendar/core/locales/fr";
import type { DateSelectArg, EventClickArg } from "@fullcalendar/core";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import timeGridPlugin from "@fullcalendar/timegrid";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, MapPin, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, type CalEvent, type EventKind } from "../api";
import { Button, Card, Modal, PageHeader } from "../components/ui";
import { fmtDayLong, fmtTime, fromInputs, toDateInput, toLocalISO, toTimeInput } from "../lib/dates";
import { KIND } from "../lib/constants";

type Draft = { id?: number; title: string; date: string; start: string; end: string; kind: EventKind; location: string };

export default function Agenda() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [range, setRange] = useState<{ start: string; end: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<CalEvent | null>(null);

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
      toast.success(`${r.imported} cours importé(s)` + (r.skipped ? ` · ${r.skipped} déjà présent(s)` : ""));
      invalidate();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const save = useMutation({
    mutationFn: (d: Draft) => {
      const body = {
        title: d.title, kind: d.kind, location: d.location || null,
        start: toLocalISO(fromInputs(d.date, d.start)), end: toLocalISO(fromInputs(d.date, d.end)),
      };
      return d.id ? api.events.update(d.id, body) : api.events.create(body);
    },
    onSuccess: () => { toast.success("Événement enregistré"); setDraft(null); invalidate(); },
    onError: (e) => toast.error((e as Error).message),
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.events.remove(id),
    onSuccess: () => { toast.success("Événement supprimé"); setSelected(null); invalidate(); },
  });

  function onSelect(arg: DateSelectArg) {
    setDraft({ title: "", date: toDateInput(arg.start), start: toTimeInput(arg.start), end: toTimeInput(arg.end), kind: "perso", location: "" });
    arg.view.calendar.unselect();
  }

  function onClick(arg: EventClickArg) {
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
        title="Mon agenda"
        subtitle="Vos cours, vos activités, les réunions et les sessions de travail planifiées par vos groupes."
        actions={<>
          <input ref={fileRef} type="file" accept=".ics,text/calendar" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importIcs.mutate(f); e.target.value = ""; }} />
          <Button variant="secondary" onClick={() => fileRef.current?.click()} loading={importIcs.isPending}>
            <Upload className="h-4 w-4" /> Importer mon EDT (.ics)
          </Button>
          <Button onClick={newEvent}><CalendarPlus className="h-4 w-4" /> Nouvel événement</Button>
        </>}
      />

      <div className="mb-3 flex flex-wrap gap-3">
        {(Object.keys(KIND) as EventKind[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <span className="h-3 w-3 rounded" style={{ backgroundColor: KIND[k].color }} /> {KIND[k].label}
          </span>
        ))}
      </div>

      <Card className="p-3 sm:p-4">
        <FullCalendar
          plugins={[timeGridPlugin, dayGridPlugin, interactionPlugin]}
          locale={frLocale}
          initialView={window.innerWidth < 768 ? "timeGridDay" : "timeGridWeek"}
          headerToolbar={{ left: "prev,next today", center: "title", right: "timeGridDay,timeGridWeek,dayGridMonth" }}
          height="72vh"
          slotMinTime="07:30:00"
          slotMaxTime="22:00:00"
          allDaySlot={false}
          nowIndicator
          weekends
          selectable
          selectMirror
          select={onSelect}
          eventClick={onClick}
          datesSet={(arg) => setRange({ start: toLocalISO(arg.start), end: toLocalISO(arg.end) })}
          events={events.map((e) => ({
            id: String(e.id), title: e.title, start: e.start, end: e.end,
            backgroundColor: KIND[e.kind].bg, borderColor: KIND[e.kind].color, textColor: "#0f172a",
          }))}
        />
      </Card>

      {/* Détail d'un événement */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.title ?? ""}
        footer={selected && <>
          {selected.kind !== "tache" && (
            <Button variant="ghost" className="mr-auto text-rose-600 hover:bg-rose-50" loading={remove.isPending}
              onClick={() => remove.mutate(selected.id)}>
              <Trash2 className="h-4 w-4" /> Supprimer
            </Button>
          )}
          {(selected.kind === "perso" || selected.kind === "cours") && (
            <Button variant="secondary" onClick={() => {
              const s = new Date(selected.start), e = new Date(selected.end);
              setDraft({ id: selected.id, title: selected.title, date: toDateInput(s), start: toTimeInput(s), end: toTimeInput(e), kind: selected.kind, location: selected.location ?? "" });
              setSelected(null);
            }}>Modifier</Button>
          )}
          <Button onClick={() => setSelected(null)}>Fermer</Button>
        </>}>
        {selected && (
          <div className="space-y-3 text-sm">
            <span className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold"
              style={{ backgroundColor: KIND[selected.kind].bg, color: KIND[selected.kind].color }}>
              {KIND[selected.kind].label}
            </span>
            <p className="capitalize text-slate-700">{fmtDayLong(selected.start)} · {fmtTime(selected.start)} – {fmtTime(selected.end)}</p>
            {selected.location && <p className="flex items-center gap-1.5 text-slate-600"><MapPin className="h-4 w-4" />{selected.location}</p>}
            {selected.kind === "tache" && (
              <p className="rounded-lg bg-amber-50 p-3 text-amber-800">
                Session de travail posée automatiquement par le rétroplanning.{" "}
                {selected.group_id && <Link className="font-semibold underline" to={`/groupes/${selected.group_id}`}>Voir le groupe</Link>}
              </p>
            )}
            {selected.kind === "reunion" && selected.group_id && (
              <Link className="font-semibold text-brand-600 hover:underline" to={`/groupes/${selected.group_id}`}>Voir le groupe →</Link>
            )}
          </div>
        )}
      </Modal>

      {/* Création / édition */}
      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Modifier l'événement" : "Nouvel événement"}
        footer={<>
          <Button variant="secondary" onClick={() => setDraft(null)}>Annuler</Button>
          <Button form="event-form" type="submit" loading={save.isPending}>Enregistrer</Button>
        </>}>
        {draft && (
          <form id="event-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(draft); }}>
            <div>
              <label className="label">Titre</label>
              <input className="input" autoFocus required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Sport, job, révisions…" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-3 sm:col-span-1">
                <label className="label">Date</label>
                <input type="date" className="input" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
              </div>
              <div>
                <label className="label">Début</label>
                <input type="time" className="input" required value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </div>
              <div>
                <label className="label">Fin</label>
                <input type="time" className="input" required value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">Type</label>
                <select className="input" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as EventKind })}>
                  <option value="perso">Perso</option>
                  <option value="cours">Cours</option>
                </select>
              </div>
              <div>
                <label className="label">Lieu</label>
                <input className="input" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} placeholder="Optionnel" />
              </div>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
