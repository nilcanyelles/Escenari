"use client";

import { useCallback, useEffect, useState } from "react";
import TripCard from "@/components/TripCard";
import TripEditor, { newTripInput } from "@/components/TripEditor";
import { getConcertTripsAction } from "@/app/(app)/rutes/actions";
import { readNavAppCookie, type NavApp } from "@/lib/nav-app";
import { findConcert, realDate, type BandTrips, type TripInput } from "@/lib/trips";

// Pestanya "Viatges" de la fitxa d'un esdeveniment: com s'hi va i com se'n
// torna. Es carrega ella mateixa en obrir-la (les pàgines no han de saber-ne
// res) i el servidor decideix què hi veu cadascú.
export default function TripsPanel({ concertId, base = "" }: { concertId: string; base?: string }) {
  const [data, setData] = useState<BandTrips | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<TripInput | null>(null);
  const [navApp, setNavApp] = useState<NavApp>("google");

  const load = useCallback(async () => {
    setFailed(false);
    try { setData(await getConcertTripsAction(concertId)); } catch { setFailed(true); }
  }, [concertId]);
  useEffect(() => { load(); setNavApp(readNavAppCookie()); }, [load]);

  const trips = (data?.trips || []).filter((t) => t.fromConcertId === concertId || t.toConcertId === concertId);
  const concert = data ? findConcert(data.concerts, concertId) : null;
  const hasArrival = trips.some((t) => t.toConcertId === concertId);
  const hasDeparture = trips.some((t) => t.fromConcertId === concertId);
  const routeIds = new Set(trips.map((t) => t.routeId).filter(Boolean));
  const routeNames = (data?.routes || []).filter((r) => routeIds.has(r.id)).map((r) => r.name);

  return (
    <div className="panel cd-section">
      <div className="panel-header-row cd-section-title">
        <div>
          <div className="panel-title">Viatges</div>
          {routeNames.length > 0 && <div className="t-dim trip-note">Forma part de la ruta {routeNames.join(" i ")}</div>}
        </div>
        {/* <a> i no Link: la fitxa pot ser una finestra interceptada, que amb
            una navegació interna es quedaria oberta a sobre. */}
        <a href={`${base}/rutes`} className="btn-outline trip-btn">Rutes i gires</a>
      </div>
      {failed ? (
        <div className="t-dim">No s&apos;han pogut carregar els viatges. <button type="button" className="btn-outline trip-btn" onClick={load}>Torna-ho a provar</button></div>
      ) : !data ? (
        <div className="t-dim">Carregant…</div>
      ) : (
        <div className="trip-list">
          {trips.length === 0 && <div className="t-dim">{data.canEdit ? "Encara no hi ha cap viatge per a aquest esdeveniment." : "Encara no hi ha cap viatge publicat per a tu."}</div>}
          {trips.map((t) => (
            <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips}
              actions={data.canEdit && <button type="button" className="btn-outline trip-btn" onClick={() => setEditing(t)}>Edita</button>} />
          ))}
          {data.canEdit && concert && (
            <div className="trip-add-modes">
              {!hasArrival && <button type="button" className="btn-save" onClick={() => setEditing(newTripInput(data, { date: concert.date, toConcertId: concertId }))}>+ Anada</button>}
              {!hasDeparture && <button type="button" className={hasArrival ? "btn-save" : "btn-outline"} onClick={() => setEditing(newTripInput(data, { date: realDate(concert), fromConcertId: concertId }))}>+ Tornada</button>}
            </div>
          )}
        </div>
      )}
      {editing && data && <TripEditor data={data} initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
