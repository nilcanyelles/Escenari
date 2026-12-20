"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TripEditor from "@/components/TripEditor";
import TripList from "@/components/TripList";
import TripMap from "@/components/TripMap";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import type { BandTrips, Trip } from "@/lib/trips";
import type { TripLine } from "@/lib/trips-data";

// Com s'hi va a un bolo, desplegat a l'inici del grup: el mapa i, a sota, cada
// viatge. D'una ruta o una gira, només els trams que hi arriben o en surten.
export default function GigTrips({ concertId, data }: { concertId: string; data: BandTrips }) {
  const router = useRouter();
  const [lines, setLines] = useState<TripLine[] | null>(null);
  const [navApp, setNavApp] = useState<NavApp>("google");
  const [opening, setOpening] = useState(""); // viatge que s'està a punt d'editar
  const [editing, setEditing] = useState<{ data: BandTrips; trip: Trip } | null>(null);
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
    fetch(`/api/trip-lines/${concertId}`).then((r) => (r.ok ? r.json() : []))
      .then((l: TripLine[]) => { if (alive) setLines(l); }).catch(() => { if (alive) setLines([]); });
    return () => { alive = false; };
  }, [concertId, shape]);

  // Aquí només hi ha un resum dels viatges: per editar-ne un es demana sencer,
  // i així s'obre sempre l'última versió desada.
  async function edit(id: string) {
    if (opening) return;
    setOpening(id); setError("");
    try {
      const r = await fetch(`/api/trips/${concertId}`);
      if (!r.ok) throw new Error(String(r.status));
      const full = (await r.json()) as BandTrips, trip = full.trips.find((t) => t.id === id);
      if (trip) setEditing({ data: full, trip });
      else { setError("Aquest viatge ja no existeix."); router.refresh(); }
    } catch { setError("No s'ha pogut obrir el viatge. Torna-ho a provar."); } finally { setOpening(""); }
  }

  return (
    <div className="gig-trips">
      {part.length > 0 && <div className="t-dim trip-note">Forma part de {part.join(" i de ")}</div>}
      {lines === null ? <div className="trip-map-box trip-map-wait">Dibuixant el mapa…</div>
        : lines.length > 0 && <TripMap lines={lines} trips={trips} concerts={data.concerts} />}
      {error && <div className="trip-error" role="alert">{error}</div>}
      <TripList trips={trips} data={data} navApp={navApp} onEdit={data.canEdit ? (t) => edit(t.id) : undefined} opening={opening} />
      {editing && <TripEditor data={editing.data} initial={editing.trip} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); router.refresh(); }} />}
    </div>
  );
}
