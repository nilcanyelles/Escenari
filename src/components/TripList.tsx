"use client";

import { Fragment, type ReactNode } from "react";
import TripCard, { TripStop } from "@/components/TripCard";
import { arrivalTime, pairByGig, tripEnds, type BandTrips, type Trip } from "@/lib/trips";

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
  return pairByGig(trips, data.concerts).map(({ there, back }) => {
    if (!back.length) return card(there[0], false);
    const e = tripEnds(there[0], data.concerts);
    return (
      <Fragment key={there[0].id}>
        {there.map((t) => card(t, true))}
        <div className="trip-gig">
          <div className="trip-leg"><Down /></div>
          <TripStop label="Arribada" time={arrivalTime(there[0], data.concerts)} place={e.to} schedule={e.toConcert?.schedule} />
          <div className="trip-leg"><span className="trip-time">{back[0].departTime || "--:--"}</span><Down /><span>Tornada</span></div>
        </div>
        {back.map((t) => card(t, true))}
      </Fragment>
    );
  });
}
