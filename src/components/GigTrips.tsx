"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TripEditor, { newTripInput } from "@/components/TripEditor";
import TripList from "@/components/TripList";
import TripMap from "@/components/TripMap";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import { setHotelStayAction } from "@/app/(app)/rutes/actions";
import { realDate, type BandTrips, type TripInput } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

// Com s'hi va a un bolo, desplegat a l'inici del grup: el mapa i, a sota, cada
// viatge. D'una ruta o una gira, només els trams que hi arriben o en surten.
// Sense cap viatge, el mapa marca on és el bolo i s'hi pot afegir el viatge
// d'anada o el de tornada (l'editor s'obre sense vehicle: s'hi tria).
// onChanged: qui carrega les dades (la pestanya Viatges de la fitxa) les torna
// a demanar; si no, es refresca la pàgina (l'inici del grup).
export default function GigTrips({ concertId, data, onChanged }: { concertId: string; data: BandTrips; onChanged?: () => void }) {
  const router = useRouter();
  const refresh = () => (onChanged ? onChanged() : router.refresh());
  const [lines, setLines] = useState<TripLine[] | null>(null);
  const [spot, setSpot] = useState<MapSpot | null>(null);
  const [extras, setExtras] = useState<MapSpot[]>([]);
  const [navApp, setNavApp] = useState<NavApp>("google");
  const [opening, setOpening] = useState(""); // viatge que s'està a punt d'editar
  const [editing, setEditing] = useState<{ data: BandTrips; trip: TripInput } | null>(null);
  const [error, setError] = useState("");
  const trips = data.trips.filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  const routes = data.routes.filter((r) => trips.some((t) => t.routeId === r.id));
  const tours = data.tours.filter((t) => routes.some((r) => r.tourId === t.id));
  const part = [...routes.map((r) => `la ruta ${r.name}`), ...tours.map((t) => `la gira ${t.name}`)];
  // El mapa només es torna a dibuixar si canvia algun lloc o algun vehicle.
  const shape = JSON.stringify(trips.map((t) => [t.id, t.from, t.to, t.transports.map((x) => [x.id, x.mode, x.from, x.to])]));

  useEffect(() => { setNavApp(readNavAppCookie()); }, []);
  useEffect(() => {
    let alive = true;
    fetch(`/api/trip-lines/${concertId}`).then((r) => (r.ok ? r.json() : null))
      .then((d: { lines: TripLine[]; spot: MapSpot | null; extras?: MapSpot[] } | null) => { if (alive) { setLines(d?.lines || []); setSpot(d?.spot || null); setExtras(d?.extras || []); } })
      .catch(() => { if (alive) setLines([]); });
    return () => { alive = false; };
  }, [concertId, shape]);

  // Aquí només hi ha un resum dels viatges: per editar-ne un, o afegir-ne un,
  // es demanen sencers, i així s'obre sempre l'última versió desada.
  async function open(key: string, make: (full: BandTrips) => TripInput | null, gone: string) {
    if (opening) return;
    setOpening(key); setError("");
    try {
      const r = await fetch(`/api/trips/${concertId}`);
      if (!r.ok) throw new Error(String(r.status));
      const full = (await r.json()) as BandTrips, trip = make(full);
      if (trip) setEditing({ data: full, trip });
      else { setError(gone); refresh(); }
    } catch { setError("No s'ha pogut obrir el viatge. Torna-ho a provar."); } finally { setOpening(""); }
  }
  const edit = (id: string) => open(id, (full) => full.trips.find((t) => t.id === id) || null, "Aquest viatge ja no existeix.");
  const add = (back: boolean) => open(back ? "+tornada" : "+anada", (full) => {
    const c = full.concerts.find((x) => x.id === concertId);
    return c ? newTripInput(full, back ? { date: realDate(c), fromConcertId: concertId } : { date: c.date, toConcertId: concertId }) : null;
  }, "No s'ha trobat el bolo.");
  const hasArrival = trips.some((t) => t.toConcertId === concertId);
  const hasDeparture = trips.some((t) => t.fromConcertId === concertId);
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

  return (
    <div className="gig-trips">
      {part.length > 0 && <div className="t-dim trip-note">Forma part de {part.join(" i de ")}</div>}
      {lines === null ? <div className="trip-map-box trip-map-wait">Dibuixant el mapa…</div>
        : (lines.length > 0 || spot) && <TripMap lines={lines} trips={trips} concerts={data.concerts} spot={spot} extras={extras} />}
      {error && <div className="trip-error" role="alert">{error}</div>}
      {trips.length === 0 && <div className="t-dim trip-none">No hi ha cap viatge programat.</div>}
      <TripList trips={trips} data={shown} navApp={navApp} onEdit={data.canEdit ? (t) => edit(t.id) : undefined} opening={opening} fold
        gigId={concertId} onStay={data.canEdit ? (_, on) => changeStay(on) : undefined} />
      {data.canEdit && (!hasArrival || !hasDeparture || (hotel && !staying)) && (
        <div className="trip-add-modes">
          {!hasArrival && <button type="button" className="btn-outline trip-btn" disabled={!!opening} onClick={() => add(false)}>{opening === "+anada" ? "Obrint…" : "+ Afegeix un viatge d'anada"}</button>}
          {hotel && !staying && <button type="button" className="btn-outline trip-btn" onClick={() => changeStay(true)}>+ Es queden a dormir a l&apos;allotjament</button>}
          {!hasDeparture && <button type="button" className="btn-outline trip-btn" disabled={!!opening} onClick={() => add(true)}>{opening === "+tornada" ? "Obrint…" : "+ Afegeix un viatge de tornada"}</button>}
        </div>
      )}
      {editing && <TripEditor data={editing.data} initial={editing.trip} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    </div>
  );
}
