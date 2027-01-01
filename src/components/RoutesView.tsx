"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import BackLink from "@/components/BackLink";
import ConfirmDialog from "@/components/ConfirmDialog";
import Dropdown from "@/components/Dropdown";
import TripEditor, { newTripInput } from "@/components/TripEditor";
import TripList from "@/components/TripList";
import PlaceInputs from "@/components/PlaceInputs";
import {
  assignTransportAction, createFromConcertsAction, createTourAction, deleteGroupingAction, renameGroupingAction, setRouteTourAction, setTripsPublishedAction,
} from "@/app/(app)/rutes/actions";
import { formatDate, formatDateShort } from "@/lib/format";
import { previewOnClick } from "@/lib/event-preview";
import DeleteButton from "@/components/DeleteButton";
import {
  compareConcerts, concertShortName, concertsOfTrips, findConcert, LEVEL_LABELS, levelFor, realDate, routeName, splitIntoRoutes,
  type BandTrips, type Tour, type Trip, type TripInput, type TripPlace, type TripRoute,
} from "@/lib/trips";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function summary(trips: Trip[], data: BandTrips): string {
  if (!trips.length) return "Sense viatges";
  const gigs = concertsOfTrips(trips, data.concerts).length;
  const km = trips.reduce((s, t) => s + (t.km || 0), 0);
  const approx = trips.some((t) => t.km && t.kmSource === "aprox");
  const first = trips[0].date, last = trips[trips.length - 1].date;
  return [
    first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`,
    gigs ? plural(gigs, "esdeveniment", "esdeveniments") : "",
    plural(trips.length, "viatge", "viatges"),
    km ? `${approx ? "≈ " : ""}${km.toLocaleString("ca")} km per carretera` : "",
  ].filter(Boolean).join(" · ");
}

// Nom editable d'una ruta o gira: es desa en sortir del camp.
function EditableName({ kind, id, name, canEdit, onDone }: { kind: "ruta" | "gira"; id: string; name: string; canEdit: boolean; onDone: () => void }) {
  const [v, setV] = useState(name);
  if (!canEdit) return <span className="route-name">{name}</span>;
  async function commit() {
    const n = v.trim();
    if (!n) { setV(name); return; }
    if (n === name) return;
    try { await renameGroupingAction(kind, id, n); onDone(); } catch { setV(name); }
  }
  return (
    <input className="route-name route-name-input" aria-label={`Nom de la ${kind}`} value={v} size={Math.max(8, v.length)}
      onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

// Tria els bolos i Escenari en fa el viatge, la ruta o la gira que toqui.
function CreateModal({ bands, initialBandId, today, onClose, onDone }: {
  bands: BandTrips[]; initialBandId: string; today: string; onClose: () => void; onDone: (msg: string) => void;
}) {
  const [bandId, setBandId] = useState(initialBandId);
  const data = bands.find((b) => b.bandId === bandId) || bands[0];
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [base, setBase] = useState<TripPlace>(data.defaultBase);
  const [name, setName] = useState("");
  const [onlyGigs, setOnlyGigs] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const inRoute = useMemo(() => {
    const ids = new Set<string>();
    data.trips.forEach((t) => { if (t.routeId) [t.fromConcertId, t.toConcertId].forEach((id) => id && ids.add(id)); });
    return ids;
  }, [data]);
  const options = data.concerts
    .filter((c) => realDate(c) >= today && c.status !== "cancel·lat" && (!onlyGigs || c.kind === "bolo" || picked.has(c.id)))
    .sort(compareConcerts);
  const chosen = data.concerts.filter((c) => picked.has(c.id));
  const level = levelFor(chosen);
  const groups = splitIntoRoutes(chosen);

  async function create() {
    setBusy(true); setError("");
    try {
      const r = await createFromConcertsAction({ bandId: data.bandId, concertIds: Array.from(picked), base, name });
      if (r.error) { setError(r.error); return; }
      const made = r.level === "gira" ? "Gira creada" : r.level === "ruta" ? "Ruta creada" : "Viatges creats";
      onDone(`${made} en esborrany. Revisa hores i transports i publica-ho.` + (r.reused ? ` S'han aprofitat ${plural(r.reused, "viatge que ja tenies", "viatges que ja tenies")}.` : ""));
    } catch { setError("No s'ha pogut crear. Torna-ho a provar."); } finally { setBusy(false); }
  }

  return createPortal(
    <div className="modal-overlay trip-overlay" onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget && !busy && !picked.size) onClose(); }}>
      <div className="modal trip-modal" role="dialog" aria-modal="true" aria-label="Planifica viatges">
        <div className="modal-head">
          <div className="modal-title">Planifica viatges</div>
          <button type="button" className="cf-head-close" aria-label="Tanca" disabled={busy} onClick={onClose}>✕</button>
        </div>
        {bands.length > 1 && (
          <div><label className="form-label">Grup</label>
            <Dropdown className="field-input form-field" value={bandId} onChange={(e) => {
              setBandId(e.target.value); setPicked(new Set());
              setBase(bands.find((b) => b.bandId === e.target.value)!.defaultBase);
            }}>
              {bands.map((b) => <option key={b.bandId} value={b.bandId}>{b.bandName}</option>)}
            </Dropdown></div>
        )}
        <div className="trip-section">
          <label className="form-label">D&apos;on se surt i on es torna</label>
          <div className="trip-grid">
            <PlaceInputs place={base} places={data.places} onChange={setBase} />
          </div>
        </div>
        <div className="panel-header-row trip-section">
          <div className="cd-subtitle">Quins esdeveniments?</div>
          <button type="button" role="switch" aria-checked={onlyGigs} className={"trip-publish-switch" + (onlyGigs ? " on" : "")} onClick={() => setOnlyGigs((v) => !v)}>
            <span>Només bolos</span><span className="trip-switch" aria-hidden="true" />
          </button>
        </div>
        <div className="route-pick" data-help="rutes-tria">
          {options.length === 0 && <div className="t-dim">No hi ha cap esdeveniment proper.</div>}
          {options.map((c) => {
            const used = inRoute.has(c.id);
            return (
              <button key={c.id} type="button" aria-pressed={picked.has(c.id)} disabled={used} className={"route-pick-row" + (picked.has(c.id) ? " on" : "") + (used ? " used" : "")}
                onClick={() => setPicked((p) => { const n = new Set(p); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>
                <span className="route-pick-date">{formatDateShort(c.date)}</span>
                <span className="route-pick-name"><b>{concertShortName(c)}</b>{c.venue ? <span className="t-dim"> · {c.venue}</span> : null}</span>
                <span className="t-dim route-pick-note">{used ? "Ja és en una ruta" : c.status !== "confirmat" ? c.status : ""}</span>
              </button>
            );
          })}
        </div>
        {chosen.length > 0 && (
          <div className="route-preview">
            <b>{LEVEL_LABELS[level]}</b>
            <span>
              {level === "viatge" && "Es crearan l'anada i la tornada."}
              {level === "ruta" && `${chosen.length} esdeveniments en menys d'una setmana: ${routeName(groups[0])}.`}
              {level === "gira" && `${chosen.length} esdeveniments, repartits en ${plural(groups.length, "ruta", "rutes")}: ${groups.map(routeName).join(" / ")}.`}
            </span>
          </div>
        )}
        {level !== "viatge" && (
          <div className="trip-section" data-help="rutes-nom"><label className="form-label">Nom de la {level}</label>
            <input className="field-input form-field" placeholder={level === "gira" ? "P. ex. Gira d'estiu" : routeName(groups[0])} value={name} onChange={(e) => setName(e.target.value)} /></div>
        )}
        {error && <div className="trip-error" role="alert">{error}</div>}
        <div className="modal-actions trip-section">
          <span className="spacer"></span>
          <button type="button" className="btn-outline" disabled={busy} onClick={onClose}>Cancel·la</button>
          <button type="button" className="btn-save" disabled={busy || !picked.size} onClick={create} data-help="rutes-crea">{busy ? "Calculant i creant…" : picked.size ? `Crea ${level === "viatge" ? "els viatges" : "la " + level}` : "Tria esdeveniments"}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

type Pending = { kind: "ruta" | "gira"; id: string; name: string; trips: number };

// Pàgina "Rutes i gires": gires (amb les seves rutes), rutes soltes i viatges
// solts de cada grup. La mateixa per al gestor i per als músics; el servidor
// ja ha filtrat què pot veure cadascú.
export default function RoutesView({ bands, today, base = "", outside = [], navApp }: {
  bands: BandTrips[]; today: string; base?: string; navApp?: string;
  outside?: string[]; // els grups que s'obren amb les pantalles de músic
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<{ data: BandTrips; trip: TripInput } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [showPast, setShowPast] = useState(false);
  const editable = bands.filter((b) => b.canEdit);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setMsg("");
    try { await fn(); router.refresh(); } catch { setMsg("No s'ha pogut fer el canvi. Torna-ho a provar."); } finally { setBusy(false); }
  }

  const isPast = (trips: Trip[]) => trips.length > 0 && trips[trips.length - 1].date < today;

  function tripActions(t: Trip, data: BandTrips) {
    const gig = findConcert(data.concerts, t.toConcertId);
    const needsReturn = gig && !data.trips.some((o) => o.fromConcertId === gig.id);
    return data.canEdit && <>
      <button type="button" className="btn-outline trip-btn" onClick={() => setEditing({ data, trip: t })}>Edita</button>
      {needsReturn && <button type="button" className="btn-outline trip-btn" onClick={() => setEditing({ data, trip: newTripInput(data, { routeId: t.routeId, date: realDate(gig), fromConcertId: gig.id }) })}>+ Tornada</button>}
    </>;
  }
  const tripList = (trips: Trip[], data: BandTrips) => (
    <div className="trip-list"><TripList trips={trips} data={data} navApp={navApp} actions={(t) => tripActions(t, data)}
      onAssign={data.canEdit ? async (t, name, value) => { const r = await assignTransportAction(t.id, name, value); router.refresh(); return r; } : undefined} /></div>
  );

  function stops(trips: Trip[], data: BandTrips) {
    const gigs = concertsOfTrips(trips, data.concerts);
    return gigs.length > 0 && (
      <div className="route-stops">
        {gigs.map((c) => <Link key={c.id} href={`${outside.includes(data.bandId) ? "/artista" : base}/concerts/${c.id}`} className="route-stop"
          onClick={previewOnClick(`${outside.includes(data.bandId) ? "/artista" : base}/concerts/${c.id}`, { ...c, bandName: data.bandName, festaEntitat: c.title })}><span className="t-dim">{formatDateShort(c.date)}</span> {concertShortName(c)}</Link>)}
      </div>
    );
  }

  function routeBlock(r: TripRoute, data: BandTrips) {
    const trips = data.trips.filter((t) => t.routeId === r.id);
    const drafts = trips.filter((t) => !t.published);
    const last = trips[trips.length - 1];
    return (
      <details key={r.id} className="route-block" open={!isPast(trips)}>
        <summary>
          <span className="route-level">Ruta</span>
          <EditableName key={r.name} kind="ruta" id={r.id} name={r.name} canEdit={data.canEdit} onDone={() => router.refresh()} />
          <span className="t-dim route-summary">{summary(trips, data)}</span>
        </summary>
        {stops(trips, data)}
        {tripList(trips, data)}
        {data.canEdit && (
          <div className="route-tools">
            {trips.length > 0 && (
              <button type="button" className={drafts.length ? "btn-save" : "btn-outline"} disabled={busy}
                onClick={() => run(() => setTripsPublishedAction(data.bandId, trips.map((t) => t.id), drafts.length > 0))}>
                {drafts.length ? "Publica la ruta" : "Torna-la a esborrany"}
              </button>
            )}
            <button type="button" className="btn-outline" onClick={() => setEditing({
              data,
              trip: newTripInput(data, { routeId: r.id, date: last?.date || today, fromConcertId: last?.toConcertId || null, ...(last && !last.toConcertId ? { from: last.to } : {}) }),
            })}>+ Viatge</button>
            {data.tours.length > 0 && (
              <Dropdown className="input" title="Gira a què pertany" value={r.tourId || ""} disabled={busy} onChange={(e) => run(() => setRouteTourAction(r.id, e.target.value || null))}>
                <option value="">Fora de cap gira</option>
                {data.tours.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Dropdown>
            )}
            <span className="spacer"></span>
            <DeleteButton onClick={() => setPending({ kind: "ruta", id: r.id, name: r.name, trips: trips.length })}>Eliminar ruta</DeleteButton>
          </div>
        )}
      </details>
    );
  }

  const firstDate = (routeIds: string[], data: BandTrips) => data.trips.find((t) => t.routeId && routeIds.includes(t.routeId))?.date || "9999";

  function tourBlock(g: Tour, data: BandTrips) {
    const routes = data.routes.filter((r) => r.tourId === g.id).sort((a, b) => firstDate([a.id], data).localeCompare(firstDate([b.id], data)));
    const ids = new Set(routes.map((r) => r.id));
    const trips = data.trips.filter((t) => t.routeId && ids.has(t.routeId));
    return (
      <section key={g.id} className="panel tour-block">
        <div className="tour-head">
          <span className="route-level gira">Gira</span>
          <EditableName key={g.name} kind="gira" id={g.id} name={g.name} canEdit={data.canEdit} onDone={() => router.refresh()} />
          <span className="t-dim route-summary">{routes.length ? `${plural(routes.length, "ruta", "rutes")} · ${summary(trips, data)}` : "Encara sense rutes"}</span>
          {data.canEdit && <DeleteButton onClick={() => setPending({ kind: "gira", id: g.id, name: g.name, trips: 0 })}>Eliminar gira</DeleteButton>}
        </div>
        {routes.map((r) => routeBlock(r, data))}
      </section>
    );
  }

  function bandBlock(data: BandTrips) {
    const past: React.ReactNode[] = [], next: React.ReactNode[] = [];
    data.tours.forEach((g) => {
      const ids = data.routes.filter((r) => r.tourId === g.id).map((r) => r.id);
      (isPast(data.trips.filter((t) => t.routeId && ids.includes(t.routeId))) ? past : next).push(tourBlock(g, data));
    });
    data.routes.filter((r) => !r.tourId).sort((a, b) => firstDate([a.id], data).localeCompare(firstDate([b.id], data))).forEach((r) => {
      (isPast(data.trips.filter((t) => t.routeId === r.id)) ? past : next).push(<section key={r.id} className="panel tour-block">{routeBlock(r, data)}</section>);
    });
    const loose = data.trips.filter((t) => !t.routeId);
    const looseNext = loose.filter((t) => t.date >= today), loosePast = loose.filter((t) => t.date < today);
    const looseBlock = (title: string, list: Trip[]) => <section key={"solts" + list[0].id} className="panel tour-block"><div className="panel-title">{title}</div>{tripList(list, data)}</section>;
    if (looseNext.length) next.push(looseBlock("Viatges programats", looseNext));
    if (loosePast.length) past.push(looseBlock("Viatges passats", loosePast));
    if (!next.length && !past.length) return null;
    return (
      <div key={data.bandId} className="route-band">
        {bands.length > 1 && <h2 className="route-band-name">{data.bandName}</h2>}
        {next}
        {showPast && past}
      </div>
    );
  }

  const anything = bands.some((b) => b.trips.length || b.routes.length || b.tours.length);
  const anyPast = bands.some((b) => b.trips.some((t) => t.date < today));

  return (
    <div className="glow routes-view">
      <div className="glow-blooms" aria-hidden="true"></div>
      <div className="routes-top">
        <BackLink href={`${base}/concerts`} className="icon-only"><span className="sr-only">Torna a Esdeveniments</span></BackLink>
        <h1 className="routes-title">Rutes i gires</h1>
        <span className="spacer"></span>
        {anyPast && <button type="button" className={"btn-outline" + (showPast ? " active" : "")} onClick={() => setShowPast((v) => !v)}>{showPast ? "Amaga les passades" : "Mostra les passades"}</button>}
        {editable.length === 1 && editable[0].routes.length > 0 && <button type="button" className="btn-outline" disabled={busy} onClick={() => run(() => createTourAction(editable[0].bandId, ""))}>+ Gira buida</button>}
        {editable.length > 0 && <button type="button" className="glow-cta" onClick={() => setCreating(true)} data-help="rutes-planifica">+ Planifica viatges</button>}
      </div>
      {msg && <div className="route-msg" role="status">{msg}</div>}
      {anything ? bands.map(bandBlock) : (
        <div className="empty-state">
          {editable.length ? "Tria els bolos que vols enllaçar i es crearan els viatges: un bolo és un viatge; uns quants en menys d'una setmana, una ruta; i un període més llarg, una gira feta de rutes."
            : "Encara no hi ha cap viatge publicat per a tu."}
        </div>
      )}

      {creating && <CreateModal bands={editable} initialBandId={editable[0].bandId} today={today} onClose={() => setCreating(false)} onDone={(m) => { setCreating(false); setMsg(m); router.refresh(); }} />}
      {editing && <TripEditor data={editing.data} initial={editing.trip} onClose={() => setEditing(null)} onSaved={(_, stay) => { if (!stay) setEditing(null); router.refresh(); }} />}
      {pending && (
        <ConfirmDialog
          title={`Eliminar la ${pending.kind} «${pending.name}»`}
          confirmLabel={`Eliminar la ${pending.kind}`}
          message={pending.kind === "gira" ? "Les rutes de la gira no s'eliminen: quedaran soltes." : `S'eliminarà la ruta${pending.trips ? (pending.trips === 1 ? " i el seu viatge" : ` i els seus ${pending.trips} viatges`) : ""}. Els esdeveniments no es toquen. No es pot desfer.`}
          busy={busy}
          onConfirm={async () => { await run(() => deleteGroupingAction(pending.kind, pending.id)); setPending(null); }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
