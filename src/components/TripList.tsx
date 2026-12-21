"use client";

import { Fragment, type ReactNode } from "react";
import TripCard, { StayStop, TripStop } from "@/components/TripCard";
import { arrivalTime, concertPlace, defaultArrival, isReturn, pairByGig, tripEnds, type BandTrips, type Trip, type TripConcert } from "@/lib/trips";

const Down = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v16M6 14l6 6 6-6" /></svg>
);

// Llista de viatges en l'ordre en què passen. Entre una anada i la seva
// tornada, l'esdeveniment surt un sol cop i a fora de totes dues targetes.
export default function TripList({ trips, data, navApp, actions, onEdit, opening, fold = false, gigId, onStay }: {
  trips: Trip[]; data: BandTrips; navApp?: string; actions?: (t: Trip) => ReactNode;
  onEdit?: (t: Trip) => void; opening?: string; fold?: boolean; // llapis a la capçalera; id del viatge que s'està obrint
  gigId?: string; // sense cap viatge, el bolo i la nit a l'allotjament igualment, si n'hi ha
  onStay?: (gigId: string, stay: boolean) => void; // per treure la nit a l'allotjament
}) {
  const card = (t: Trip, hideGig: boolean) => (
    <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips}
      actions={actions?.(t)} onEdit={onEdit && (() => onEdit(t))} opening={opening === t.id} hideGig={hideGig} fold={fold} />
  );
  // L'esdeveniment, ressaltat i amb els horaris plegats: amb la fletxa de
  // l'anada a sobre, si n'hi ha, i la de la tornada a sota, si n'hi ha.
  // L'hora de sortida de la tornada: la del viatge o, si no en té, la del
  // primer vehicle que surt (cadascun pot tenir la seva).
  const leaveTime = (t: Trip) => t.departTime || t.transports.filter((x) => x.departTime)
    .map((x) => ({ k: `${x.departDate || t.date} ${x.departTime}`, time: x.departTime })).sort((a, b) => a.k.localeCompare(b.k))[0]?.time || "";
  // I, si s'hi queden a dormir, la nit a l'allotjament, entre el bolo i la tornada.
  const gigStop = (there: Trip | null, back: Trip | null, only?: TripConcert) => {
    const e = there || back ? tripEnds((there || back)!, data.concerts) : null;
    const gig = only || (there ? e!.toConcert : e!.fromConcert);
    // D'un bolo, el nom del bolo i el poble, encara que s'arribi al pàrquing:
    // els llocs (actuació, pàrquing…) surten en desplegar-lo.
    const place = gig ? concertPlace(gig) : e ? (there ? e.to : e.from) : concertPlace(only!);
    const hotel = gig?.hotel?.stay ? gig.hotel : null;
    return (
      <div className="trip-gig">
        {there && <div className="trip-leg"><Down /></div>}
        <TripStop label="Arribada" time={there ? arrivalTime(there, data.concerts) : gig ? defaultArrival(gig).time : ""} place={place}
          schedule={gig?.schedule} places={gig?.places} sub={gig ? "" : undefined} navApp={navApp} />
        {hotel && gig && <>
          <div className="trip-leg"><Down /></div>
          <StayStop hotel={hotel} navApp={navApp} onRemove={onStay && (() => onStay(gig.id, false))} />
        </>}
        {back && <div className="trip-leg"><span className="trip-time">{leaveTime(back) || "--:--"}</span><Down /><span>Tornada</span></div>}
      </div>
    );
  };
  if (!trips.length) {
    const gig = gigId ? data.concerts.find((c) => c.id === gigId) : undefined;
    return gig?.hotel?.stay ? gigStop(null, null, gig) : null;
  }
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
