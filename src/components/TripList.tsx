"use client";

import { Fragment, type ReactNode } from "react";
import TripCard, { TripStop } from "@/components/TripCard";
import { arrivalTime, defaultArrival, isReturn, pairByGig, tripEnds, type BandTrips, type Trip } from "@/lib/trips";

const Down = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v16M6 14l6 6 6-6" /></svg>
);

// Llista de viatges en l'ordre en què passen. Entre una anada i la seva
// tornada, l'esdeveniment surt un sol cop i a fora de totes dues targetes.
export default function TripList({ trips, data, navApp, actions, onEdit, opening, fold = false }: {
  trips: Trip[]; data: BandTrips; navApp?: string; actions?: (t: Trip) => ReactNode;
  onEdit?: (t: Trip) => void; opening?: string; fold?: boolean; // llapis a la capçalera; id del viatge que s'està obrint
}) {
  const card = (t: Trip, hideGig: boolean) => (
    <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips}
      actions={actions?.(t)} onEdit={onEdit && (() => onEdit(t))} opening={opening === t.id} hideGig={hideGig} fold={fold} />
  );
  // L'esdeveniment, ressaltat i amb els horaris plegats: amb la fletxa de
  // l'anada a sobre, si n'hi ha, i la de la tornada a sota, si n'hi ha.
  const gigStop = (there: Trip | null, back: Trip | null) => {
    const e = tripEnds((there || back)!, data.concerts);
    const place = there ? e.to : e.from, gig = there ? e.toConcert : e.fromConcert;
    return (
      <div className="trip-gig">
        {there && <div className="trip-leg"><Down /></div>}
        <TripStop label="Arribada" time={there ? arrivalTime(there, data.concerts) : gig ? defaultArrival(gig).time : ""} place={place} schedule={gig?.schedule} />
        {back && <div className="trip-leg"><span className="trip-time">{back.departTime || "--:--"}</span><Down /><span>Tornada</span></div>}
      </div>
    );
  };
  return pairByGig(trips, data.concerts).map(({ there, back }) => {
    // Un viatge sol també es veu així: l'anada, la fletxa i el bolo; o el bolo,
    // la fletxa i la tornada. Un viatge que no va a cap esdeveniment ni en
    // torna, tal com és.
    if (!back.length) {
      const t = there[0];
      if (isReturn(t)) return <Fragment key={t.id}>{gigStop(null, t)}{card(t, true)}</Fragment>;
      if (!t.toConcertId) return card(t, false);
      return <Fragment key={t.id}>{card(t, true)}{gigStop(t, null)}</Fragment>;
    }
    return (
      <Fragment key={there[0].id}>
        {there.map((t) => card(t, true))}
        {gigStop(there[0], back[0])}
        {back.map((t) => card(t, true))}
      </Fragment>
    );
  });
}
