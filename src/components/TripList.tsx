"use client";

import type { ReactNode } from "react";
import TripCard, { StayStop, TripStop, type CarExtras } from "@/components/TripCard";
import type { AssignTransport } from "@/components/NoTransport";
import { concertPlace, findConcert, isReturn, tripEnds, tripSteps, type BandTrips, type Trip } from "@/lib/trips";

// Entre una parada i la següent del trajecte, uns puntets.
const Down = () => <span className="trip-leg-dots" aria-hidden="true" />;

// Llista de viatges en l'ordre en què passen. Entre les anades i les tornades,
// l'esdeveniment surt un sol cop i a fora de les targetes; i, si s'hi queden a
// dormir, la nit a l'allotjament, entre el bolo i la tornada.
export default function TripList({ trips, data, navApp, actions, onEdit, tapEdit, opening, fold = false, gigId, onStay, onAssign, car }: {
  trips: Trip[]; data: BandTrips; navApp?: string; actions?: (t: Trip) => ReactNode;
  onEdit?: (t: Trip) => void; tapEdit?: boolean; opening?: string; fold?: boolean; // llapis a la capçalera o, amb «tapEdit», tocant-lo dos cops (useDoubleTapEdit); id del viatge que s'està obrint
  gigId?: string; // sense cap viatge, el bolo i la nit a l'allotjament igualment, si n'hi ha
  onStay?: (gigId: string, stay: boolean) => void; // per treure la nit a l'allotjament
  onAssign?: AssignTransport; // per donar transport a qui no en té
  car?: CarExtras; // el que s'hi pot fer amb cada vehicle, plegat (vegeu TripCard)
}) {
  const steps = tripSteps(trips, data.concerts, gigId);
  // El dia de cada viatge, només si no és el mateix que el del viatge d'abans.
  const dayOf = (t: Trip) => (isReturn(t) ? t.date : t.arriveDate);
  const inOrder = steps.flatMap((s) => (s.kind === "trip" ? [s.trip] : []));
  const repeats = (t: Trip) => { const i = inOrder.indexOf(t); return i > 0 && dayOf(inOrder[i - 1]) === dayOf(t); };

  return steps.map((s, i) => {
    if (s.kind === "trip") {
      const t = s.trip;
      return (
        <TripCard key={t.id} trip={t} concerts={data.concerts} everyone={data.people} myName={data.myName} canEdit={data.canEdit} navApp={navApp} allTrips={data.trips} photos={data.photos}
          actions={actions?.(t)} onAssign={onAssign} onEdit={onEdit && (() => onEdit(t))} tapEdit={tapEdit} opening={opening === t.id} hideGig={s.hideEnd} own={s.own} hideDate={repeats(t)} fold={fold} car={car} />
      );
    }
    // Entre el que hi arriba i l'esdeveniment, i entre aquest i el que en surt,
    // uns puntets. L'hora de tornada ja surt dins del vehicle de tornada.
    const gig = findConcert(data.concerts, s.id), prev = steps[i - 1], next = steps[i + 1];
    const above = !!prev && (s.kind === "stay" || (prev.kind === "trip" && prev.trip.toConcertId === s.id));
    const below = next?.kind === "trip" && next.trip.fromConcertId === s.id;
    if (s.kind === "stay") return gig?.hotel && (
      <div key={"nit " + s.id} className="trip-gig">
        {above && <div className="trip-leg"><Down /></div>}
        <StayStop hotel={gig.hotel} navApp={navApp} onRemove={onStay && (() => onStay(s.id, false))} />
        {below && <div className="trip-leg"><Down /></div>}
      </div>
    );
    // D'un bolo, el nom del bolo i el poble, encara que s'arribi al pàrquing.
    // En desplegar-lo, només els horaris: els llocs ja són al mapa.
    const place = gig ? concertPlace(gig) : s.there.length ? tripEnds(s.there[0], data.concerts).to : tripEnds(s.back[0], data.concerts).from;
    return (
      <div key={"bolo " + s.id} className="trip-gig">
        {above && <div className="trip-leg"><Down /></div>}
        <TripStop label="Arribada" time={s.time} place={place} schedule={gig?.schedule} sub={gig ? "" : undefined} />
        {below && <div className="trip-leg"><Down /></div>}
      </div>
    );
  });
}
