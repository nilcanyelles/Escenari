"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import FoldTitle, { isFolded } from "@/components/FoldTitle";
import type TripEditor from "@/components/TripEditor";
import type { CarExtras } from "@/components/TripCard";
import TripList from "@/components/TripList";
import TripMap from "@/components/TripMap";
import Icon from "@/components/Icon";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import { assignTransportAction, setHotelStayAction } from "@/app/(app)/rutes/actions";
import { withCallup, type BandTrips, type Trip, type TripInput } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

/** Un apartat de la pestanya «Desplaçaments» (.cd-fsec): el títol el plega i el
 *  desplega, i les eines (tools) van a la dreta de la capçalera. */
export function TripsSection({ title, tools, onToggle, children }: { title: string; tools?: ReactNode; onToggle?: (open: boolean) => void; children: ReactNode }) {
  return (
    <section className="cd-fsec">
      <div className="cd-fsec-head">
        <FoldTitle onToggle={onToggle}>{title}</FoldTitle>
        {tools && <div className="cd-fsec-tools">{tools}</div>}
      </div>
      {children}
    </section>
  );
}

// Els trajectes d'un esdeveniment («list»), i l'editor que s'hi obre a sobre
// («editor»). Iguals a la pestanya «Desplaçaments» i a la pantalla de l'esdeveniment,
// que hi afegeix el que es pot fer amb cada vehicle («car») i proposar-ne un («foot»).
export function useGigTripList({ concertId, data: all, people, onChanged, locked = false, car, foot }: {
  concertId: string; data: BandTrips; people?: string[]; onChanged?: () => void;
  locked?: boolean; // només per mirar
  car?: CarExtras; foot?: ReactNode;
}): { trips: Trip[]; list: ReactNode; editor: ReactNode; edit: (id: string) => void; plan: () => void; opening: string } {
  const router = useRouter();
  const refresh = () => (onChanged ? onChanged() : router.refresh());
  const [navApp, setNavApp] = useState<NavApp>("google");
  const [opening, setOpening] = useState(""); // viatge que s'està a punt d'editar
  const [editing, setEditing] = useState<{ View: typeof TripEditor; data: BandTrips; trip: TripInput } | null>(null);
  const [error, setError] = useState("");
  const canEdit = all.canEdit && !locked, data = canEdit === all.canEdit ? all : { ...all, canEdit };
  const trips = data.trips.filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  const routes = data.routes.filter((r) => trips.some((t) => t.routeId === r.id));
  const tours = data.tours.filter((t) => routes.some((r) => r.tourId === t.id));
  const part = [...routes.map((r) => `la ruta ${r.name}`), ...tours.map((t) => `la gira ${t.name}`)];

  useEffect(() => { setNavApp(readNavAppCookie()); }, []);

  // Aquí només hi ha un resum dels viatges: per editar-ne un, o afegir-ne un,
  // es demanen sencers, i així s'obre sempre l'última versió desada.
  async function open(key: string, make: (full: BandTrips, editor: typeof import("@/components/TripEditor")) => TripInput | null, gone: string) {
    if (opening) return;
    setOpening(key); setError("");
    try {
      const [m, r] = await Promise.all([import("@/components/TripEditor"), fetch(`/api/trips/${concertId}`)]);
      if (!r.ok) throw new Error(String(r.status));
      const full = withCallup((await r.json()) as BandTrips, concertId, people), trip = make(full, m);
      if (trip) setEditing({ View: m.default, data: full, trip });
      else { setError(gone); refresh(); }
    } catch { setError("No s'ha pogut obrir el viatge. Torna-ho a provar."); } finally { setOpening(""); }
  }
  const edit = (id: string) => open(id, (full) => full.trips.find((t) => t.id === id) || null, "Aquest viatge ja no existeix.");
  const plan = () => open("+anada", (full, m) => {
    const c = full.concerts.find((x) => x.id === concertId);
    return c ? m.newTripInput(full, { date: c.date, toConcertId: concertId }) : null;
  }, "No s'ha trobat el bolo.");
  // La nit a l'allotjament del full de ruta: es veu de seguida i es desa a part.
  const hotel = data.concerts.find((c) => c.id === concertId)?.hotel || null;
  const [stay, setStay] = useState<boolean | null>(null);
  const staying = stay ?? !!hotel?.stay;
  const shown = stay === null || !hotel ? data
    : { ...data, concerts: data.concerts.map((c) => (c.id === concertId && c.hotel ? { ...c, hotel: { ...c.hotel, stay } } : c)) };
  async function changeStay(on: boolean) {
    setStay(on); setError("");
    try {
      const r = await setHotelStayAction(concertId, on);
      if (r.error) { setStay(!on); setError(r.error); } else refresh();
    } catch { setStay(!on); setError("No s'ha pogut desar. Torna-ho a provar."); }
  }

  async function assign(t: Trip, name: string, value: string) {
    const r = await assignTransportAction(t.id, name, value);
    refresh();
    return r;
  }

  const list = (
    <div className="gig-trips">
      {part.length > 0 && <div className="t-dim trip-note">Forma part de {part.join(" i de ")}</div>}
      {error && <div className="trip-error" role="alert">{error}</div>}
      {trips.length === 0 && (canEdit
        ? <button type="button" className="trip-plan" disabled={!!opening} onClick={plan} data-help="viatge-programa">
            <Icon name="wheel" />
            {opening === "+anada" ? "Obrint…" : "Programa el viatge"}
          </button>
        : <div className="t-dim trip-none">No hi ha cap viatge programat.</div>)}
      <TripList trips={trips} data={shown} navApp={navApp} onEdit={canEdit ? (t) => edit(t.id) : undefined} opening={opening} fold onAssign={canEdit ? assign : undefined}
        car={car} gigId={concertId} onStay={canEdit ? (_, on) => changeStay(on) : undefined} />
      {canEdit && hotel && !staying && (
        <div className="trip-add-modes">
          <button type="button" className="btn-outline trip-btn" onClick={() => changeStay(true)}>+ Es queden a dormir a l&apos;allotjament</button>
        </div>
      )}
      {foot}
    </div>
  );
  return { trips, list, editor: editing && <editing.View data={editing.data} initial={editing.trip} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />, edit, plan, opening };
}

// Com s'hi va a un bolo, en dos apartats que es pleguen cadascun pel seu compte
// (Nil, #379): «Mapa» i, a sota, «Trajectes», amb cada viatge. D'una ruta o una
// gira, només els trams que hi arriben o en surten.
// Sense cap viatge, el mapa surt igualment, amb el bolo i els altres llocs del
// full de ruta; el bolo surt igualment (amb
// els horaris) i, a sobre, «Programa el viatge»: l'editor s'obre amb l'anada i
// la tornada. Si ja n'hi ha un, l'editor afegeix sol el tram que falti.
// onChanged: qui carrega les dades (la pestanya Desplaçaments de la fitxa) les
// torna a demanar; si no, es refresca la pàgina.
// tools: les eines de la capçalera de «Trajectes» («Rutes i gires»).
export default function GigTrips({ concertId, data, people, onChanged, tools }: { concertId: string; data: BandTrips; people?: string[]; onChanged?: () => void; tools?: ReactNode }) {
  const [lines, setLines] = useState<TripLine[] | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [spot, setSpot] = useState<MapSpot | null>(null);
  const [extras, setExtras] = useState<MapSpot[]>([]);
  const { trips, list, editor } = useGigTripList({ concertId, data, people, onChanged });
  // El mapa només es torna a dibuixar si canvia algun lloc o algun vehicle.
  const shape = JSON.stringify(trips.map((t) => [t.id, t.from, t.to, t.transports.map((x) => [x.id, x.mode, x.from, x.to])]));

  // El mapa es crea el primer cop que «Mapa» està desplegat. Plegat (com es
  // queda en tornar a la pestanya) no es demana la ruta ni es baixa cap tros de
  // mapa, i MapLibre no neix en una caixa de 0×0, on podria no acabar de carregar.
  const [mapOn, setMapOn] = useState(false);
  const mapToggled = (open: boolean) => { if (open) setMapOn(true); };

  useEffect(() => { if (!isFolded("Mapa")) setMapOn(true); }, []);
  useEffect(() => {
    if (!mapOn) return;
    let alive = true;
    fetch(`/api/trip-lines/${concertId}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: { lines: TripLine[]; spot: MapSpot | null; extras?: MapSpot[] } | null) => { if (alive) { setMapFailed(false); setLines(d?.lines || []); setSpot(d?.spot || null); setExtras(d?.extras || []); } })
      .catch(() => { if (alive) { setMapFailed(true); setLines([]); } });
    return () => { alive = false; };
  }, [concertId, shape, mapOn]);

  return (
    <>
      <TripsSection title="Mapa" onToggle={mapToggled}>
        <div className="gig-trips">
          {lines === null ? <div className="trip-map-box trip-map-wait">Dibuixant el mapa…</div>
            : <TripMap lines={lines} trips={trips} concerts={data.concerts} spot={spot} extras={extras} />}
          {lines && !mapFailed && !lines.length && !spot && !extras.length && data.canEdit && (
            <div className="t-dim trip-none">Quan hi hagi l&apos;adreça del recinte o algun lloc al full de ruta, sortiran al mapa.</div>
          )}
        </div>
      </TripsSection>
      <TripsSection title="Trajectes" tools={tools}>
        {list}
      </TripsSection>
      {/* Fora dels apartats: plegar-ne un no ha d'amagar l'editor obert. */}
      {editor}
    </>
  );
}
