import { comingUp, eventMoments, momentAt, nowAndNext, type EventData, type Moment } from "./event-screen";
import { assignmentOf, isReturn, meetingPoint, restMinutes, type Trip, type TripConcert, type TripTransport } from "./trips";
import { legTrips, type Leg } from "./cars";
import { addDays } from "./format";
import { dayPending } from "./route-sheet";
import type { Concert } from "./types";

// «Ara»: quan un esdeveniment és en curs, per a qui el mira. Ho fan servir
// la pantalla de l'esdeveniment i l'Inici del grup, perquè diguin sempre el mateix.

/** Quantes hores abans de la primera fase (o de la sortida del viatge) es comença a ensenyar. */
export const LEAD_HOURS = 4;
const HOUR = 3600000;

/** Els que poden ser en curs aquests dies: bolos, assajos, reunions... Un viatge pot sortir dies
 *  abans, i el rellotge de qui mira pot anar per un altre dia que el servidor. */
export function nearEvents(concerts: Concert[], bandId: string, today: string): Concert[] {
  const from = addDays(today, -3), to = addDays(today, 7);
  return concerts.filter((c) => c.bandId === bandId && c.status !== "cancel·lat" && c.date >= from && c.date <= to);
}

export type LiveTrips = { trips: Trip[]; concerts: TripConcert[] };
export type LiveGig = { phases: Moment[]; from: number; to: number };

// Un dia i una hora de calendari, tal com s'escriuen als viatges (no com la data
// d'un esdeveniment, on una hora de matinada és de l'endemà).
const calendarAt = (date: string, time: string): number => {
  const [y, m, d] = date.split("-").map(Number), [h, min] = time.split(":").map(Number);
  return y && Number.isFinite(h) ? new Date(y, m - 1, d, h, min || 0).getTime() : 0;
};

type Ride = { trip: Trip; car: TripTransport; at: number; until: number };

// Quan surt i quan arriba un vehicle. L'arribada és la que s'hi ha posat o, si no
// n'hi ha, la sortida més la durada i les parades. 0: no se sap.
function rideTimes(trip: Trip, car: TripTransport, minutes: number | null): Ride {
  const date = car.departDate || trip.date, at = calendarAt(date, car.departTime), fixed = car.arriveTime || (isReturn(trip) ? "" : trip.arriveTime);
  let until = 0;
  if (at && fixed) {
    until = calendarAt(trip.arriveDate || date, fixed);
    if (until <= at) until = calendarAt(date, fixed);
    if (until <= at) until += 24 * HOUR;
  } else if (at && minutes) until = at + (minutes + restMinutes(car)) * 60000;
  return { trip, car, at, until };
}

// Els vehicles d'un sentit amb hora de sortida, i el de qui mira: on va o, si no
// va a cap, el que surt abans.
function rides(c: Pick<Concert, "id">, data: LiveTrips | null | undefined, leg: Leg, me: string, minutes: number | null = null) {
  const trips = legTrips(data?.trips || [], c.id, leg).filter((t) => leg === "anada" || isReturn(t));
  const all = trips.flatMap((t) => t.transports.map((x) => rideTimes(t, x, x.minutes ?? minutes))).filter((r) => r.at).sort((a, b) => a.at - b.at);
  const own = me ? all.find((r) => assignmentOf(r.trip, me) === r.car.id) : undefined;
  return { all, own, pick: own || all[0] };
}

const two = (n: number) => String(n).padStart(2, "0");
const clock = (at: number) => { const d = new Date(at); return `${two(d.getHours())}:${two(d.getMinutes())}`; };

function ridePhase(r: Ride, name: string, concerts: TripConcert[]): Moment {
  return { name, time: clock(r.at), end: r.until ? clock(r.until) : "", hl: false, notes: "", at: r.at, until: r.until, from: meetingPoint(r.trip, r.car, concerts) };
}

/**
 * Totes les fases d'un esdeveniment, amb els viatges de qui mira com una més, i de
 * quan a quan és en curs. null si no té cap hora, si no se n'ha triat el dia o si s'ha cancel·lat.
 * «moments»: els horaris ja calculats, si es tenen (eventMoments).
 */
export function liveGig(c: Concert, data: LiveTrips | null | undefined, me: string, moments = eventMoments(c)): LiveGig | null {
  if (c.status === "cancel·lat" || dayPending(c)) return null;
  const gig: Moment[] = moments.length || !/^\d{2}:\d{2}/.test(c.exactTime || "") ? moments
    : [{ name: "Concert", time: c.exactTime.slice(0, 5), end: "", hl: true, notes: "", at: momentAt(c.date, c.exactTime), until: 0 }];
  const go = rides(c, data, "anada", me);
  // La durada de l'anada serveix per a una tornada que no en té.
  const back = rides(c, data, "tornada", me, go.pick?.car.minutes ?? null);
  // Amb tornada, s'acaba quan arriba el seu vehicle o, si no va a cap, l'últim.
  const home = Math.max(0, ...(back.own ? [back.own] : back.all).map((r) => r.until || r.at));
  const phases = [...gig, ...(go.pick ? [ridePhase(go.pick, "Viatge d'anada", data!.concerts)] : []), ...(back.pick ? [ridePhase({ ...back.pick, until: back.pick.until && home }, "Viatge de tornada", data!.concerts)] : [])]
    .sort((a, b) => a.at - b.at);
  if (!phases.length) return null;

  // El final: el de l'última fase. Si no se sap, a mitjanit o, si ja hi ha
  // començat passada la mitjanit, dues hores després.
  const [y, m, d] = c.date.split("-").map(Number), midnight = new Date(y, m - 1, d + 1).getTime(), last = gig[gig.length - 1];
  const end = Math.max(0, ...gig.map((p) => p.until), last && !last.until ? (last.at >= midnight ? last.at + 2 * HOUR : midnight) : 0) || midnight;
  return { phases, from: phases[0].at - LEAD_HOURS * HOUR, to: Math.max(end, go.pick?.until || 0, home) };
}

export const liveOfEvent = (d: EventData, moments?: Moment[]) => liveGig(d.concert, d.trips, d.me, moments);

/** De tots, el que és en curs i, si n'hi ha més d'un, el que té la pròxima fase més a prop; «others»: els altres. */
export function pickLive<T extends { live: LiveGig | null }>(gigs: T[], now: number): { gig: T; others: T[] } | null {
  const on = gigs.flatMap((gig) => {
    const { next, cur } = nowAndNext(gig.live, now);
    if (!gig.live || !comingUp(gig.live, now)) return []; // no ho és, o ja no li queda res per fer
    const p = gig.live.phases[next] || gig.live.phases[cur];
    return [{ gig, wait: p ? (p.at > now ? p.at : p.until > now ? p.until : gig.live.to) - now : Infinity }];
  }).sort((a, b) => a.wait - b.wait);
  return on.length ? { gig: on[0].gig, others: on.slice(1).map((x) => x.gig) } : null;
}
