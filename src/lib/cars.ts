import { normalize } from "./text";
import { assignmentOf, findConcert, isOwnVehicle, isReturn, modeMeta, ON_OWN, transportLabel, tripPeople, type BandTrips, type Trip, type TripConcert, type TripTransport } from "./trips";

// Els cotxes que proposa la gent d'un esdeveniment i qui s'hi apunta: el que
// comparteixen la pantalla i el servidor (rutes/car-actions.ts).

export type Leg = "anada" | "tornada";
// Un vehicle tal com surt de la finestra de viatges, amb qui hi va. «was»: en canviar-lo,
// qui hi havia en obrir-lo, per no fer baixar qui s'hi hagi apuntat mentrestant.
export type CarItem = { leg: Leg; car: TripTransport; riders: string[]; was?: string[] };

const same = (a: string, b: string) => normalize(a) === normalize(b);
const has = (list: string[], name: string) => list.some((n) => same(n, name));

// Els viatges d'un esdeveniment, per sentits: els que hi porten i els que en surten.
export function legOf(t: Pick<Trip, "fromConcertId" | "toConcertId">, concertId: string): Leg | null {
  return t.toConcertId === concertId ? "anada" : t.fromConcertId === concertId ? "tornada" : null;
}
export const legTrips = (trips: Trip[], concertId: string, leg: Leg) => trips.filter((t) => legOf(t, concertId) === leg);
// On es pot posar un cotxe proposat: un viatge publicat que ve de casa o que hi torna.
export const holdsCars = (t: Trip, concertId: string, leg: Leg) => t.published && legOf(t, concertId) === leg && (leg === "anada" ? !t.fromConcertId : isReturn(t));

// Amb què va algú en aquest sentit: el vehicle, o si té dit que hi va pel seu compte.
export function rideOf(trips: Trip[], name: string): { trip: Trip; car: TripTransport | null; own: boolean } | null {
  for (const trip of name ? trips : []) {
    const v = assignmentOf(trip, name);
    if (v) return { trip, car: trip.transports.find((x) => x.id === v) || null, own: v === ON_OWN };
  }
  return null;
}
export const ridersOf = (t: Pick<Trip, "assignments">, x: TripTransport) => Object.keys(t.assignments).filter((n) => t.assignments[n] === x.id);
// Els passatgers, sense qui condueix.
export const passengersOf = (t: Pick<Trip, "assignments">, x: TripTransport) => ridersOf(t, x).filter((n) => x.external || !same(n, x.driver));

// Els convocats que encara no van enlloc en aquest sentit.
export function noRide(trips: Trip[], people: string[]): string[] {
  return people.filter((n) => !rideOf(trips, n));
}

// El viatge sense algú: ni plaça, ni volant, ni la parada on se'l recollia.
export function getOff<T extends Pick<Trip, "assignments" | "transports">>(t: T, name: string): T {
  return {
    ...t, assignments: Object.fromEntries(Object.entries(t.assignments).filter(([n]) => !same(n, name))),
    transports: t.transports.map((x) => ({
      ...x, driver: !x.external && same(x.driver, name) ? "" : x.driver, seating: (x.seating || []).map((n) => (same(n, name) ? "" : n)),
      ...(x.stops ? { stops: x.stops.map((s) => ({ ...s, people: s.people.filter((n) => !same(n, name)) })) } : {}),
    })),
  };
}

// Qui hi haurà en desar un cotxe: els que s'hi han apuntat mentre s'editava s'hi queden.
export function mergeRiders(now: string[], was: string[], want: string[]): string[] {
  const kept = now.filter((n) => has(want, n) || !has(was, n));
  return [...kept, ...want.filter((n) => !has(kept, n) && !has(was, n)), ...want.filter((n) => has(was, n) && !has(kept, n) && has(now, n))];
}

// «de la Marta»: sense article, que no se sap; davant de vocal, «d'».
export const of = (name: string) => (/^h?[aeiouàèéíòóú]/i.test(name) && !/^[iu][aeiou]/i.test(name) ? "d'" : "de ") + name;
const first = (name: string) => name.trim().split(/\s+/)[0];
export function carName(t: Trip, x: TripTransport): string {
  return x.name || (x.mode === "cotxe" && x.driver ? `Cotxe ${of(first(x.driver))}` : transportLabel(t, x));
}
export const isCar = (x: TripTransport) => isOwnVehicle(x.mode);
export const iconOf = (x: TripTransport) => modeMeta(x.mode).icon;

// Només els viatges d'un esdeveniment i el que cal per pintar-los.
export function tripsOf(d: BandTrips, concertId: string): BandTrips {
  const trips = d.trips.filter((t) => legOf(t, concertId)), ids = new Set([concertId, ...trips.flatMap((t) => [t.fromConcertId, t.toConcertId])]);
  const routes = d.routes.filter((r) => trips.some((t) => t.routeId === r.id));
  return { ...d, trips, routes, tours: d.tours.filter((t) => routes.some((r) => r.tourId === t.id)), concerts: d.concerts.filter((c) => ids.has(c.id)) };
}
export const calledTo = (d: BandTrips, concertId: string): string[] => { const c = findConcert(d.concerts, concertId); return c ? tripPeople({ fromConcertId: null, toConcertId: c.id }, d.concerts, d.people) : []; };
