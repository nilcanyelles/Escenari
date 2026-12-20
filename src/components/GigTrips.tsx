"use client";

import { useEffect, useState } from "react";
import TripCard from "@/components/TripCard";
import TripMap from "@/components/TripMap";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import type { BandTrips } from "@/lib/trips";
import type { TripLine } from "@/lib/trips-data";

// Com s'hi va a un bolo, desplegat a l'inici del grup: el mapa i, a sota, cada
// viatge. D'una ruta o una gira, només els trams que hi arriben o en surten.
export default function GigTrips({ concertId, data }: { concertId: string; data: BandTrips }) {
  const [lines, setLines] = useState<TripLine[] | null>(null);
  const [navApp, setNavApp] = useState<NavApp>("google");
  const trips = data.trips.filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  const routes = data.routes.filter((r) => trips.some((t) => t.routeId === r.id));
  const tours = data.tours.filter((t) => routes.some((r) => r.tourId === t.id));
  const part = [...routes.map((r) => `la ruta ${r.name}`), ...tours.map((t) => `la gira ${t.name}`)];

  useEffect(() => {
    let alive = true;
    setNavApp(readNavAppCookie());
    fetch(`/api/trip-lines/${concertId}`).then((r) => (r.ok ? r.json() : []))
      .then((l: TripLine[]) => { if (alive) setLines(l); }).catch(() => { if (alive) setLines([]); });
    return () => { alive = false; };
  }, [concertId]);

  return (
    <div className="gig-trips">
      {part.length > 0 && <div className="t-dim trip-note">Forma part de {part.join(" i de ")}</div>}
      {lines === null ? <div className="trip-map-box trip-map-wait">Dibuixant el mapa…</div>
        : lines.length > 0 && <TripMap lines={lines} trips={trips} concerts={data.concerts} />}
      {trips.map((t) => (
        <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips} />
      ))}
    </div>
  );
}
