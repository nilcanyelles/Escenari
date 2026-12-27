"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireConcertAccess } from "@/lib/band-access";
import { today, addDays } from "@/lib/format";
import { normalize } from "@/lib/text";
import { getOff, holdsCars, isCar, legOf, legTrips, mergeRiders, ridersOf, rideOf, type CarItem, type Leg } from "@/lib/cars";
import { soonMode } from "@/lib/soon";
import { getTripConcerts, rowToTrip } from "@/lib/trips-data";
import {
  arrivalPoint, arrivalTime, cleanTransports, compareTrips, concertPlace, defaultArrival, EMPTY_PLACE, findConcert, GIG_SPOT, isOwnVehicle, isReturn, isUsablePlace, meetingPoint,
  onlyCalled, realDate, roomIn, routeKey, routeVia, seatPlan, tripSummary, withAssignment, type Trip, type TripConcert, type TripTransport,
} from "@/lib/trips";

// «Proposar cotxe» i «M'hi apunto». Ho pot fer qualsevol persona convocada, i cada
// acció només toca un vehicle: mai el d'una altra persona ni ningú que ja en tingui.
// Els canvis d'un mateix esdeveniment van en fila (amb el bolo bloquejat), i així dues
// persones que s'apunten alhora no es trepitgen ni ocupen la mateixa plaça.

type Result = { error?: string };
class No extends Error {}
const newId = (prefix: string) => prefix + randomUUID().replace(/-/g, "").slice(0, 20);
const same = (a: string, b: string) => normalize(a) === normalize(b);
const has = (list: string[], name: string) => list.some((n) => same(n, name));

type Ctx = { id: string; bandId: string; workspaceId: string; editor: boolean; me: string; gig: TripConcert; concerts: TripConcert[]; called: string[] };
async function enter(concertId: string): Promise<Ctx> {
  const access = await requireConcertAccess(concertId), pool = db();
  // El gestor també pot ser del grup amb el mateix compte.
  const me = access.memberName || (await pool.query("select member_name from band_members where band_id=$1 and clerk_user_id=$2", [access.bandId, access.profile.clerkUserId])).rows[0]?.member_name || "";
  const concerts = await getTripConcerts(access.bandId), gig = findConcert(concerts, concertId);
  if (!gig) throw new No("En aquest esdeveniment ja no s'hi poden posar vehicles.");
  const editor = access.perms.events;
  if (!editor && !has(gig.people, me)) throw new No("Només ho pot fer qui hi està convocat.");
  if (!editor && addDays(realDate(gig), 1) < today()) throw new No("Aquest esdeveniment ja ha passat.");
  return { id: concertId, bandId: access.bandId, workspaceId: access.workspaceId, editor, me, gig, concerts, called: gig.people };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = (sql: string, args?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }>;
type Work = { trips: Trip[]; query: Query };
// Els viatges tal com són ara i, fins que s'acaba, ningú més no hi pot tocar.
async function change(c: Ctx, run: (w: Work) => Promise<void>): Promise<void> {
  const client = await db().connect(), query: Query = (sql, args) => client.query(sql, args);
  try {
    await query("begin");
    await query("select 1 from concerts where id=$1 for update", [c.id]);
    const { rows } = await query("select * from trips where band_id=$1 and (to_concert_id=$2 or from_concert_id=$2) order by id for update", [c.bandId, c.id]);
    await run({ trips: rows.map(rowToTrip).sort(compareTrips), query });
    await query("commit");
  } catch (err) { await query("rollback").catch(() => {}); throw err; } finally { client.release(); }
}

async function attempt(run: () => Promise<void>): Promise<Result> {
  try { await run(); } catch (err) { if (err instanceof No) return { error: err.message }; throw err; }
  for (const p of ["/rutes", "/artista/rutes", "/grup", "/artista"]) revalidatePath(p);
  return {};
}

// Desa els vehicles i qui hi va, amb el resum del viatge al dia. Un viatge que es
// queda buit, i que només existia pels cotxes proposats, s'elimina.
async function save(w: Work, t: Trip, dropIfEmpty = false) {
  if (dropIfEmpty && !t.transports.length && !t.routeId && !t.notes && !t.arriveTime && !t.to.custom && !Object.keys(t.assignments).length) {
    await w.query("delete from trips where id=$1", [t.id]);
    return;
  }
  const back = isReturn(t), day = (back && t.transports.map((x) => x.departDate).sort().pop()) || t.arriveDate, sum = tripSummary(t.transports, day);
  await w.query(
    `update trips set transports=$2, assignments=$3, date=$4, arrive_date=$5, depart_time=$6, km=$7, minutes=$8, km_source=$9, km_key=$10, from_place=$11, to_place=$12 where id=$1`,
    [t.id, JSON.stringify(t.transports), JSON.stringify(t.assignments), sum.date, day, sum.departTime, sum.km, sum.minutes, sum.kmSource, sum.kmKey,
      JSON.stringify(t.fromConcertId ? t.from : sum.from), JSON.stringify(back ? sum.to : t.to)]);
}

// El que arriba de la finestra: es repassa tot, com en desar un viatge (saveTripAction).
type Item = { leg: Leg; car: TripTransport; riders: string[]; was?: string[] };
function clean(c: Ctx, input: CarItem): Item {
  const leg = input?.leg, back = leg === "tornada";
  if (leg !== "anada" && !back) throw new No("Falta dir si és l'anada o la tornada.");
  const [x] = cleanTransports([input.car], back ? realDate(c.gig) : c.gig.date), own = isOwnVehicle(x?.mode || "");
  if (!x) throw new No(GONE);
  if (soonMode(x.mode)) throw new No("Els viatges en tren, avió i vaixell encara no estan disponibles.");
  const who = (n: string) => c.called.find((p) => same(p, n)), names = (Array.isArray(input.riders) ? input.riders : []).slice(0, 80).map(String);
  const riders = [...new Set(names.map((n) => { const p = who(n); if (!p) throw new No(`${n} ja no hi està convocat.`); return p; }))];
  const driver = x.external ? x.driver : who(x.driver) || "";
  if (own && !driver) throw new No("Falta dir qui condueix.");
  if (driver && !x.external && !riders.includes(driver)) riders.unshift(driver);
  if (!x.departTime) throw new No(back ? "Falta l'hora de tornada." : "Falta l'hora de sortida.");
  const door = back ? x.to : x.from;
  if (!door || !isUsablePlace(door, null)) throw new No(back ? "Falta on arriba: tria l'adreça de la llista." : "Falta d'on surt: tria l'adreça de la llista.");
  if ((x.stops || []).some((p) => p.place.address && !isUsablePlace(p.place, c.gig))) throw new No("Tria de la llista l'adreça de la parada.");
  if (!back && x.to?.address && !isUsablePlace(x.to, c.gig)) throw new No("Tria de la llista l'adreça del destí.");
  // Ni un dia que no té res a veure amb l'esdeveniment, ni sortir quan ja s'hi hauria de ser.
  if (x.departDate < addDays(c.gig.date, -7) || x.departDate > addDays(realDate(c.gig), 7)) throw new No("Repassa el dia de sortida.");
  const { proposedBy: _by, confirmed: _ok, pair: _pair, ...rest } = x; // això no ho diu mai qui l'envia
  void _by; void _ok; void _pair;
  const goes = (n: string) => riders.includes(n);
  const car: TripTransport = {
    ...rest, driver, tickets: [], seating: (x.seating || []).map((n) => (goes(n) ? n : "")), ...(x.stops ? { stops: x.stops.map((p) => ({ ...p, people: p.people.filter(goes) })) } : {}),
    ...(back ? { from: undefined, toSpot: undefined } : x.toSpot && x.toSpot !== GIG_SPOT && !(c.gig.lloc || []).some((l) => l.id === x.toSpot) ? { toSpot: undefined } : {}),
  };
  if (own && seatPlan(car, riders).left.length) throw new No("No hi ha prou places per a tothom.");
  return { leg, car, riders, was: Array.isArray(input.was) ? input.was.map(String) : undefined };
}

// Fa seure algú en un cotxe. Si ja té transport, no se'l treu: només es pot moure un mateix.
function seat(c: Ctx, w: Work, leg: Leg, name: string): void {
  const trips = legTrips(w.trips, c.id, leg).filter((t) => t.published), ride = rideOf(trips, name);
  if (!ride) return;
  if (!same(name, c.me)) throw new No(`${name} ja té transport per a ${leg === "anada" ? "l'anada" : "la tornada"}.`);
  w.trips = w.trips.map((t) => (t.id === ride.trip.id ? getOff(t, name) : t));
}

const GONE = "Aquest vehicle ja no hi és.";
function find(c: Ctx, w: Work, tripId: string, carId: string): { t: Trip; x: TripTransport } {
  const t = w.trips.find((v) => v.id === tripId), x = t?.transports.find((v) => v.id === carId);
  // Un esborrany, per a qui no edita, és com si no hi fos.
  if (!t || !x || (!t.published && !c.editor)) throw new No(GONE);
  return { t, x };
}
const mine = (c: Ctx, x: TripTransport) => !!x.proposedBy && (c.editor || (!!c.me && same(x.proposedBy, c.me)));

// Proposa un vehicle, o canvia el que ja s'havia proposat; si serveix per a l'anada i
// la tornada, tots dos de cop. O es desa tot o res.
export async function saveCarAction(concertId: string, input: CarItem[]): Promise<Result> {
  return attempt(async () => {
    const c = await enter(concertId), items = (Array.isArray(input) ? input.slice(0, 2) : []).map((i) => clean(c, i));
    if (!items.length || (items[1] && (items[0].leg === items[1].leg || items[0].car.id === items[1].car.id))) throw new No("Falta el vehicle.");
    await change(c, async (w) => {
      const before = w.trips, held = new Set<string>();
      for (const [i, d] of items.entries()) {
        const { leg, car } = d, back = leg === "tornada", id = car.id, was = w.trips.find((t) => t.transports.some((x) => x.id === id)), old = was?.transports.find((x) => x.id === id);
        if (was && (legOf(was, c.id) !== leg || (!was.published && !c.editor))) throw new No(GONE);
        if (old && !mine(c, old)) throw new No("Aquest cotxe només el pot canviar qui l'ha proposat o qui edita esdeveniments.");
        if (!old && d.was) throw new No(GONE); // s'ha eliminat mentre s'editava
        // Qui s'hi ha apuntat mentrestant s'hi queda.
        const seen = was && onlyCalled([was], c.concerts, [])[0], now = seen ? ridersOf(seen, seen.transports.find((x) => x.id === id)!) : [];
        const riders = mergeRiders(now, d.was || now, d.riders);
        if (isOwnVehicle(car.mode) && seatPlan(car, riders).left.length) throw new No("Mentrestant s'hi ha apuntat algú i ja no hi ha prou places. Torna a obrir-lo.");
        riders.filter((n) => !has(now, n)).forEach((n) => seat(c, w, leg, n));
        const t = w.trips.find((v) => (was ? v.id === was.id : holdsCars(v, c.id, leg))) || await newTrip(c, w, leg, car);
        if (!old && t.transports.length >= 30) throw new No("Aquest viatge ja té massa vehicles.");
        if (!back && `${car.departDate} ${car.departTime}` > `${t.arriveDate || c.gig.date} ${arrivalTime(t, c.concerts) || "99"}`) throw new No("Surt després de l'hora d'arribada.");
        // Uns km d'un altre trajecte no s'han de desar mai.
        const road = car.kmKey === routeKey(meetingPoint(t, car, c.concerts), routeVia(car), arrivalPoint(t, car, c.concerts)) ? {} : { km: null, minutes: null, kmSource: "" as const, kmKey: "", legs: undefined };
        // El que ja estava confirmat s'ha de tornar a mirar si canvia l'hora, el recorregut o les places.
        const what = (x: TripTransport) => JSON.stringify([x.mode, x.departDate, x.departTime, x.seats, [x.from, x.to, ...(x.stops || []).map((p) => p.place)].map((p) => normalize(p?.address || "")), x.toSpot || "", (x.stops || []).map((p) => p.minutes)]);
        const pair = items[1 - i]?.car.id || old?.pair;
        const next: TripTransport = {
          ...car, ...road, tickets: old?.tickets || [], ...(old ? { proposedBy: old.proposedBy } : c.editor ? {} : { proposedBy: c.me }), ...(pair ? { pair } : {}),
          ...(old?.confirmed && (c.editor || what(old) === what(car)) ? { confirmed: true } : {}),
        };
        const others = Object.entries(t.assignments).filter(([n, v]) => v !== id && !has(riders, n));
        const full = { ...t, transports: old ? t.transports.map((x) => (x.id === id ? next : x)) : [...t.transports, next], assignments: Object.fromEntries([...others, ...riders.map((n) => [n, id])]) };
        w.trips = w.trips.map((v) => (v.id === t.id ? full : v));
        held.add(t.id);
      }
      for (const t of w.trips) if (!before.includes(t)) await save(w, t, !held.has(t.id));
    });
  });
}

// Encara no hi ha cap viatge publicat: el vehicle en té un de seu. Els esborranys no
// es toquen ni s'ensenyen.
async function newTrip(c: Ctx, w: Work, leg: Leg, car: TripTransport): Promise<Trip> {
  const back = leg === "tornada", gig = concertPlace(c.gig);
  const { rows } = await w.query(
    `insert into trips (id, workspace_id, band_id, date, from_concert_id, to_concert_id, from_place, to_place, arrive_date, arrive_time, transports, assignments, published)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'','[]','{}',true) returning *`,
    [newId("t"), c.workspaceId, c.bandId, car.departDate, back ? c.id : null, back ? null : c.id, JSON.stringify(back ? gig : car.from), JSON.stringify(back ? EMPTY_PLACE : gig), back ? car.departDate : defaultArrival(c.gig).date]);
  const t = rowToTrip(rows[0]);
  w.trips = [...w.trips, t];
  return t;
}

// Elimina un cotxe proposat i, si n'hi ha, el de l'altre sentit que hi anava lligat.
export async function removeCarAction(concertId: string, tripId: string, carId: string): Promise<Result> {
  return attempt(async () => {
    const c = await enter(concertId);
    await change(c, async (w) => {
      const { x } = find(c, w, tripId, carId);
      if (!mine(c, x)) throw new No("Aquest cotxe només el pot eliminar qui l'ha proposat o qui edita esdeveniments.");
      const gone = w.trips.flatMap((t) => t.transports).filter((v) => v.id === carId || (x.pair === v.id && v.pair === x.id && mine(c, v))).map((v) => v.id);
      for (const t of w.trips) {
        if (!t.transports.some((v) => gone.includes(v.id))) continue;
        await save(w, { ...t, transports: t.transports.filter((v) => !gone.includes(v.id)), assignments: Object.fromEntries(Object.entries(t.assignments).filter(([, v]) => !gone.includes(v))) }, true);
      }
    });
  });
}

export async function confirmCarAction(concertId: string, tripId: string, carId: string): Promise<Result> {
  return attempt(async () => {
    const c = await enter(concertId);
    if (!c.editor) throw new No("Només ho pot confirmar qui edita esdeveniments.");
    await change(c, async (w) => {
      const { x } = find(c, w, tripId, carId), ok = (v: TripTransport) => !!v.proposedBy && (v.id === carId || (x.pair === v.id && v.pair === x.id));
      for (const t of w.trips) if (t.transports.some(ok)) await save(w, { ...t, transports: t.transports.map((v) => (ok(v) ? { ...v, confirmed: true } : v)) });
    });
  });
}

// «M'hi apunto»: una plaça lliure, per a un mateix. Si només queda la de qui
// condueix, és aquesta.
export async function joinCarAction(concertId: string, tripId: string, carId: string): Promise<Result> {
  return attempt(async () => {
    const c = await enter(concertId);
    if (!has(c.called, c.me)) throw new No("Només s'hi pot apuntar qui hi està convocat.");
    await change(c, async (w) => {
      const { t, x } = find(c, w, tripId, carId), leg = legOf(t, c.id)!;
      if (!isCar(x)) throw new No("En aquest vehicle no s'hi pot agafar plaça.");
      const ride = rideOf(legTrips(w.trips, c.id, leg).filter((v) => v.published), c.me);
      if (ride?.car?.id === carId) return;
      if (ride?.car) throw new No("Ja tens plaça en un altre vehicle. Baixa'n primer.");
      const before = w.trips;
      seat(c, w, leg, c.me);
      // Qui ja no hi està convocat no hi ocupa plaça.
      const now = w.trips.find((v) => v.id === tripId)!, [seen] = onlyCalled([now], c.concerts, []), car = seen.transports.find((v) => v.id === carId)!;
      if (roomIn(seen, car).full) throw new No("Ja no hi queden places.");
      const drives = same(withAssignment(seen, c.me, carId).transports.find((v) => v.id === carId)!.driver || "", c.me);
      const full = { ...now, assignments: { ...now.assignments, [c.me]: carId }, transports: drives ? now.transports.map((v) => (v.id === carId ? { ...v, driver: c.me, external: undefined } : v)) : now.transports };
      w.trips = w.trips.map((v) => (v.id === tripId ? full : v));
      for (const [k, v] of w.trips.entries()) if (v !== before[k]) await save(w, v);
    });
  });
}

// Baixar d'un vehicle: cadascú, del seu.
export async function leaveCarAction(concertId: string, tripId: string, carId: string): Promise<Result> {
  return attempt(async () => {
    const c = await enter(concertId);
    await change(c, async (w) => {
      const { t, x } = find(c, w, tripId, carId);
      if (rideOf([t], c.me)?.car?.id !== carId) throw new No("Ja no hi tens plaça.");
      if (x.proposedBy && same(x.proposedBy, c.me) && same(x.driver, c.me)) throw new No("El condueixes tu: canvia qui condueix o elimina el cotxe.");
      await save(w, getOff(t, c.me));
    });
  });
}
