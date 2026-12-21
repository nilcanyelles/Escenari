"use client";

import { Fragment, type ReactNode } from "react";
import TripCard, { StayStop, TripStop } from "@/components/TripCard";
import { arrivalTime, concertPlace, defaultArrival, isReturn, pairByGig, tripEnds, type BandTrips, type Trip, type TripConcert } from "@/lib/trips";

// Entre una parada i la següent del trajecte, uns puntets.
const Down = () => <span className="trip-leg-dots" aria-hidden="true" />;

// Llista de viatges en l'ordre en què passen. Entre una anada i la seva
// tornada, l'esdeveniment surt un sol cop i a fora de totes dues targetes.
export default function TripList({ trips, data, navApp, actions, onEdit, opening, fold = false, gigId, onStay }: {
  trips: Trip[]; data: BandTrips; navApp?: string; actions?: (t: Trip) => ReactNode;
  onEdit?: (t: Trip) => void; opening?: string; fold?: boolean; // llapis a la capçalera; id del viatge que s'està obrint
  gigId?: string; // sense cap viatge, el bolo i la nit a l'allotjament igualment, si n'hi ha
  onStay?: (gigId: string, stay: boolean) => void; // per treure la nit a l'allotjament
}) {
  // El dia de cada viatge, només si no és el mateix que el del viatge d'abans.
  const dayOf = (t: Trip) => (isReturn(t) ? t.date : t.arriveDate);
  const repeats = (t: Trip) => { const i = trips.indexOf(t); return i > 0 && dayOf(trips[i - 1]) === dayOf(t); };
  const card = (t: Trip, hideGig: boolean, hideDate = repeats(t)) => (
    <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips} photos={data.photos}
      actions={actions?.(t)} onEdit={onEdit && (() => onEdit(t))} opening={opening === t.id} hideGig={hideGig} hideDate={hideDate} fold={fold} />
  );
  // L'esdeveniment, ressaltat i amb els horaris plegats: amb la fletxa de
  // l'anada a sobre, si n'hi ha, i la de la tornada a sota, si n'hi ha.
  // I, si s'hi queden a dormir, la nit a l'allotjament, entre el bolo i la tornada.
  const gigStop = (there: Trip | null, back: Trip | null, only?: TripConcert) => {
    const e = there || back ? tripEnds((there || back)!, data.concerts) : null;
    const gig = only || (there ? e!.toConcert : e!.fromConcert);
    // D'un bolo, el nom del bolo i el poble, encara que s'arribi al pàrquing.
    // En desplegar-lo, només els horaris: els llocs ja són al mapa.
    const place = gig ? concertPlace(gig) : e ? (there ? e.to : e.from) : concertPlace(only!);
    const hotel = gig?.hotel?.stay ? gig.hotel : null;
    return (
      <div className="trip-gig">
        {there && <div className="trip-leg"><Down /></div>}
        <TripStop label="Arribada" time={there ? arrivalTime(there, data.concerts) : gig ? defaultArrival(gig).time : ""} place={place}
          schedule={gig?.schedule} sub={gig ? "" : undefined} />
        {hotel && gig && <>
          <div className="trip-leg"><Down /></div>
          <StayStop hotel={hotel} navApp={navApp} onRemove={onStay && (() => onStay(gig.id, false))} />
        </>}
        {/* L'hora de tornada ja surt dins del vehicle de tornada. */}
        {back && <div className="trip-leg"><Down /></div>}
      </div>
    );
  };
  if (!trips.length) {
    // Sense cap viatge, el bolo igualment, amb els horaris per desplegar.
    const gig = gigId ? data.concerts.find((c) => c.id === gigId) : undefined;
    return gig ? gigStop(null, null, gig) : null;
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
        {/* La tornada del mateix dia que l'anada no repeteix la data. */}
        {back.map((t) => card(t, true))}
      </Fragment>
    );
  });
}
