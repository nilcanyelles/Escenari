"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getProfile } from "@/lib/current-user";
import { requireBandAccess, requireConcertAccess, type BandAccess } from "@/lib/band-access";
import { searchAddresses, type AddressHit } from "@/lib/address-search";
import { deleteUnusedTickets, ownTickets, ticketIds } from "@/lib/trip-tickets";
import { getBandTrips, getTripConcerts, roadDistance, routeSheetArrival, routeSheetLloc, rowToTrip, tripStamp } from "@/lib/trips-data";
import {
  arrivalPoint, assignmentOf, blankTransport, NOT_GOING, ON_OWN, onlyCalled, withAssignment, buildLegs, cleanPlace, cleanTripFields, concertPlace, defaultArrival, EMPTY_PLACE, isReturn, isUsablePlace, isVerified, kmKeyFor, levelFor, routeKey, routeVia, modeMeta, placeQuery, routeName, splitIntoRoutes, tripSummary,
  type BandTrips, type KmSource, type Trip, type TripConcert, type TripInput, type TripLevel, type TripPlace, type TripTransport,
} from "@/lib/trips";

// Viatges, rutes i gires. Es veuen amb accés al grup; es creen i s'editen amb
// el permís "Editar esdeveniments" (el gestor i els admins sempre el tenen).

const newId = (prefix: string) => prefix + randomUUID().replace(/-/g, "").slice(0, 20);

function revalidate() {
  revalidatePath("/rutes");
  revalidatePath("/artista/rutes");
}

async function requireOwn(table: "trips" | "routes" | "tours", id: string): Promise<{ bandId: string; access: BandAccess }> {
  const row = (await db().query(`select band_id from ${table} where id=$1`, [id])).rows[0];
  if (!row) throw new Error("No s'ha trobat: potser algú ho ha eliminat");
  return { bandId: row.band_id, access: await requireBandAccess(row.band_id, "events") };
}

// Viatges relacionats amb un esdeveniment (pestanya "Viatges" de la fitxa).
// "data" inclou tots els del grup perquè l'editor hi pugui enllaçar.
export async function getConcertTripsAction(concertId: string): Promise<BandTrips> {
  const access = await requireConcertAccess(concertId);
  return getBandTrips(access.bandId, access);
}

export async function searchAddressesAction(query: string): Promise<AddressHit[]> {
  if (!(await getProfile())) throw new Error("Sessió no vàlida");
  return searchAddresses(query);
}

export async function calcDistanceAction(from: TripPlace, to: TripPlace): Promise<{ km: number; minutes: number; source: KmSource } | null> {
  if (!(await getProfile())) throw new Error("Sessió no vàlida");
  const a = cleanPlace(from), b = cleanPlace(to);
  if (!placeQuery(a) || !placeQuery(b)) return null;
  return roadDistance(a, b);
}

// Km i durada passant per unes parades: la suma de cada tram, i els minuts de
// cadascun per saber a quina hora s'arriba a cada parada.
export async function calcRouteAction(points: TripPlace[]): Promise<{ km: number; minutes: number; source: KmSource; legs: number[] } | null> {
  if (!(await getProfile())) throw new Error("Sessió no vàlida");
  const ps = (Array.isArray(points) ? points.slice(0, 22) : []).map(cleanPlace);
  if (ps.length < 2 || ps.some((p) => !placeQuery(p))) return null;
  const legs = await Promise.all(ps.slice(1).map((p, i) => roadDistance(ps[i], p)));
  if (legs.some((l) => !l)) return null;
  const ok = legs as NonNullable<(typeof legs)[number]>[];
  return {
    km: ok.reduce((n, l) => n + l.km, 0), minutes: ok.reduce((n, l) => n + l.minutes, 0),
    source: ok.some((l) => l.source === "aprox") ? "aprox" : "ruta", legs: ok.map((l) => l.minutes),
  };
}

export async function saveTripAction(input: TripInput): Promise<{ trip?: Trip; error?: string }> {
  let bandId = input.bandId;
  if (input.id) ({ bandId } = await requireOwn("trips", input.id));
  const { workspaceId } = await requireBandAccess(bandId, "events");
  const f = cleanTripFields(input);
  if (!f.arriveDate) return { error: "Falta el dia d'arribada." };

  // Els esdeveniments i la ruta han de ser d'aquest mateix grup.
  const ids = [input.fromConcertId, input.toConcertId].filter(Boolean) as string[];
  const found = ids.length
    ? (await db().query("select id, venue, city, address, coalesce(kind, 'bolo') as kind, to_char(date, 'YYYY-MM-DD') as date, route_sheet, (select default_route_sheet from bands where id=band_id) as defaults from concerts where id = any($1) and band_id=$2", [ids, bandId])).rows : [];
  const fromC = found.find((c) => c.id === input.fromConcertId) || null;
  const toC = found.find((c) => c.id === input.toConcertId) || null;
  if ((input.fromConcertId && !fromC) || (input.toConcertId && !toC)) return { error: "Aquest esdeveniment ja no existeix." };
  // Amb esdeveniment i sense canvis a mà es desa el seu lloc; si no, cal una
  // adreça real, triada del cercador. Un vehicle pot quedar sense punt de
  // trobada mentre no es decideix, però no amb una adreça que no existeix.
  // En una tornada, el lloc comú és el de sortida i l'arribada és de cada vehicle.
  // Un tram que no va a cap esdeveniment pot sortir, com la tornada, d'on va acabar el d'abans.
  const back = isReturn(input), away = !!fromC && !toC && !!f.from.custom;
  const to = toC && !f.to.custom ? concertPlace(toC) : f.to;
  const start = fromC ? (away ? f.from : concertPlace(fromC)) : EMPTY_PLACE;
  if (away && !isUsablePlace(start, fromC)) return { error: "Tria de la llista l'adreça del punt de partida." };
  if (!back && (!toC || to.custom) && !isUsablePlace(to, toC)) return { error: "Tria de la llista l'adreça del destí." };
  // On va cada vehicle: el lloc del full de ruta que té triat, tal com és ara.
  const gigs = found.map((c) => ({ ...c, lloc: routeSheetLloc(c.route_sheet, c.defaults, c.kind) })) as TripConcert[];
  const goal = (x: TripTransport) => (back ? x.to || to : arrivalPoint({ fromConcertId: input.fromConcertId, toConcertId: input.toConcertId, from: start, to, transports: [] }, x, gigs));
  const arrival = `${f.arriveDate} ${f.arriveTime || "99"}`;
  for (const x of f.transports) {
    const label = modeMeta(x.mode).label + (x.name ? ` (${x.name})` : "");
    if (x.from?.address && !isUsablePlace(x.from, fromC)) return { error: `${label}: tria de la llista l'adreça del punt de trobada.` };
    if (x.to?.address && !isUsablePlace(x.to, back ? null : toC)) return { error: `${label}: tria de la llista l'adreça del ${back ? "punt d'arribada" : "destí"}.` };
    if (!back && `${x.departDate} ${x.departTime}` > arrival) return { error: `${label}: surt després de l'hora d'arribada.` };
    // Uns km d'un altre trajecte no s'han de desar mai.
    if (x.kmKey !== routeKey(x.from || start, routeVia(x), goal(x))) Object.assign(x, { km: null, minutes: null, kmSource: "", kmKey: "", legs: undefined });
  }
  // Si l'hora és la del full de ruta no es desa: així, si allà canvia, el
  // viatge la segueix. Només es desa la que s'ha posat expressament.
  const due = toC ? defaultArrival({ date: toC.date, arrival: routeSheetArrival(toC.route_sheet) }) : null;
  if (due && due.date === f.arriveDate && due.time === f.arriveTime) f.arriveTime = "";
  const sum = tripSummary(f.transports, f.arriveDate);
  const from = fromC ? start : sum.from;
  if (fromC && toC && fromC.id === toC.id) return { error: "L'origen i el destí són el mateix esdeveniment." };
  if (input.routeId) {
    const r = (await db().query("select 1 from routes where id=$1 and band_id=$2", [input.routeId, bandId])).rows[0];
    if (!r) return { error: "Aquesta ruta ja no existeix." };
  }

  const transports = await ownTickets(bandId, f.transports);
  const saved = input.id ? (await db().query("select transports, assignments from trips where id=$1", [input.id])).rows[0] : null;
  const before = ticketIds(saved?.transports || []);
  // Mentre s'editava, algú s'ha apuntat a un vehicle o n'ha proposat un: no s'hi passa per sobre.
  const late = { error: "Mentre l'editaves, algú ha canviat els vehicles o qui hi va. Tanca'l i torna'l a obrir per veure-ho." };
  if (saved && input.stamp && input.stamp !== tripStamp(saved)) return late;
  const values = [
    input.routeId || null, sum.date, fromC?.id || null, toC?.id || null, JSON.stringify(from), JSON.stringify(back ? sum.to : to),
    sum.departTime, f.arriveTime, f.arriveDate, sum.km, sum.minutes, sum.kmSource, sum.kmKey,
    JSON.stringify(transports), JSON.stringify(f.assignments), f.notes, f.published,
  ];
  const { rows } = input.id
    ? await db().query(
        `update trips set route_id=$1, date=$2, from_concert_id=$3, to_concert_id=$4, from_place=$5, to_place=$6,
           depart_time=$7, arrive_time=$8, arrive_date=$9, km=$10, minutes=$11, km_source=$12, km_key=$13,
           transports=$14, assignments=$15, notes=$16, published=$17
         where id=$18 and band_id=$19 and coalesce(transports, '[]'::jsonb) = $20::jsonb and coalesce(assignments, '{}'::jsonb) = $21::jsonb returning *`,
        [...values, input.id, bandId, JSON.stringify(saved?.transports || []), JSON.stringify(saved?.assignments || {})])
    : await db().query(
        `insert into trips (route_id, date, from_concert_id, to_concert_id, from_place, to_place,
           depart_time, arrive_time, arrive_date, km, minutes, km_source, km_key, transports, assignments, notes, published,
           id, band_id, workspace_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning *`,
        [...values, newId("t"), bandId, workspaceId]);
  if (!rows[0]) return late;
  await deleteUnusedTickets(bandId, before);
  revalidate();
  return { trip: rowToTrip(rows[0]) };
}

// Dona transport a algú que encara no en té, des de la llista de viatges. Només es
// desa aquesta persona: la resta del viatge es queda com està, encara que mentrestant
// algú altre l'hagi canviat.
export async function assignTransportAction(id: string, name: string, value: string): Promise<{ error?: string }> {
  const { bandId } = await requireOwn("trips", id);
  const who = String(name || "").trim().slice(0, 200), to = String(value || "");
  if (!who) return { error: "Falta dir qui és." };
  const concerts = await getTripConcerts(bandId);
  for (let go = 0; go < 3; go++) {
    const row = (await db().query("select * from trips where id=$1 and band_id=$2", [id, bandId])).rows[0];
    if (!row) return { error: "Aquest viatge ja no existeix." };
    // Com es veu a la llista: qui ha quedat fora de la convocatòria no hi ocupa plaça.
    const [seen] = onlyCalled([rowToTrip(row)], concerts, []);
    const has = assignmentOf(seen, who);
    if (has) return has === to ? {} : { error: `${who} ja té transport en aquest viatge.` };
    if (to !== ON_OWN && to !== NOT_GOING && !seen.transports.some((x) => x.id === to)) return { error: "Aquest vehicle ja no hi és." };
    const drives = withAssignment(seen, who, to).transports.find((x) => x.id === to)?.driver === who;
    const transports = !drives ? row.transports : (row.transports as TripTransport[]).map((x) => (x.id === to ? { ...x, driver: who, external: undefined } : x));
    const { assignments } = withAssignment({ assignments: row.assignments || {}, transports: [] as TripTransport[] }, who, to);
    const done = await db().query(
      "update trips set assignments=$3, transports=$4 where id=$1 and band_id=$2 and assignments=$5::jsonb and transports=$6::jsonb",
      [id, bandId, JSON.stringify(assignments), JSON.stringify(transports), JSON.stringify(row.assignments), JSON.stringify(row.transports)]);
    if (done.rowCount) { revalidate(); revalidatePath("/grup"); return {}; }
  }
  return { error: "Algú altre està canviant aquest viatge. Torna-ho a provar." };
}

export async function deleteTripAction(id: string): Promise<void> {
  const { bandId } = await requireOwn("trips", id);
  const { rows } = await db().query("delete from trips where id=$1 returning transports", [id]);
  await deleteUnusedTickets(bandId, ticketIds(rows[0]?.transports || []));
  revalidate();
}

// Bitllets pujats a l'editor que al final no s'han desat a cap viatge.
export async function discardTicketsAction(bandId: string, ids: string[]): Promise<void> {
  await requireBandAccess(bandId, "events");
  await deleteUnusedTickets(bandId, ids.slice(0, 500));
}

// Publica (o amaga) uns quants viatges alhora: tots els d'una ruta o d'un bolo.
export async function setTripsPublishedAction(bandId: string, tripIds: string[], published: boolean): Promise<void> {
  await requireBandAccess(bandId, "events");
  await db().query("update trips set published=$1 where id = any($2) and band_id=$3", [published, tripIds, bandId]);
  revalidate();
}

// Crea d'un sol cop els viatges que enllacen uns esdeveniments, i l'agrupació
// que els toca: 1 bolo → viatges solts; menys d'una setmana → una ruta; més →
// una gira amb les seves rutes. Tot queda en esborrany fins que es publica.
export async function createFromConcertsAction(input: {
  bandId: string; concertIds: string[]; base: TripPlace; name: string;
}): Promise<{ level?: TripLevel; reused?: number; error?: string }> {
  const { workspaceId } = await requireBandAccess(input.bandId, "events");
  const base = cleanPlace(input.base);
  if (!isVerified(base)) return { error: "Tria de la llista l'adreça d'on se surt." };
  const wanted = new Set(input.concertIds);
  const all = await getTripConcerts(input.bandId);
  const concerts = all.filter((c) => wanted.has(c.id) && c.status !== "cancel·lat");
  if (!concerts.length) return { error: "Tria almenys un esdeveniment." };

  const level = levelFor(concerts);
  const groups = splitIntoRoutes(concerts);
  const name = (input.name || "").trim().slice(0, 200);

  // Els km es calculen abans d'obrir la transacció (són peticions externes).
  const plan = [];
  const kmCache = new Map<string, ReturnType<typeof roadDistance>>();
  for (const g of groups) {
    const legs = buildLegs(g).map((l) => {
      const from = l.from ? concertPlace(l.from) : base, to = l.to ? concertPlace(l.to) : base;
      const key = kmKeyFor(from, to);
      if (placeQuery(from) && placeQuery(to) && !kmCache.has(key)) kmCache.set(key, roadDistance(from, to).catch(() => null));
      return { ...l, fromPlace: from, toPlace: to, key };
    });
    for (const l of legs) await kmCache.get(l.key);
    plan.push({ concerts: g, legs });
  }

  let reused = 0;
  const client = await db().connect();
  try {
    await client.query("begin");
    let tourId: string | null = null;
    if (level === "gira") {
      tourId = newId("g");
      await client.query("insert into tours (id, workspace_id, band_id, name) values ($1,$2,$3,$4)",
        [tourId, workspaceId, input.bandId, name || `Gira ${concerts[0].date.slice(0, 4)}`]);
    }
    for (const p of plan) {
      let routeId: string | null = null;
      if (level !== "viatge") {
        routeId = newId("r");
        await client.query("insert into routes (id, workspace_id, band_id, tour_id, name) values ($1,$2,$3,$4,$5)",
          [routeId, workspaceId, input.bandId, tourId, (level === "ruta" && name) || routeName(p.concerts)]);
      }
      for (const l of p.legs) {
        // Si ja hi havia un viatge solt idèntic (fet des del bolo), s'aprofita
        // amb tot el que ja s'hi hagi omplert.
        const same = (await client.query(
          `select id from trips where band_id=$1 and route_id is null
             and from_concert_id is not distinct from $2 and to_concert_id is not distinct from $3 limit 1`,
          [input.bandId, l.from?.id || null, l.to?.id || null])).rows[0];
        if (same) {
          reused++;
          if (routeId) await client.query("update trips set route_id=$1 where id=$2", [routeId, same.id]);
          continue;
        }
        const due = l.to ? defaultArrival(l.to) : null;
        const dist = (await kmCache.get(l.key)) || null;
        const van: TripTransport = {
          ...blankTransport(newId("x"), "furgoneta", l.date), ...(l.from ? {} : { from: base }), ...(l.to ? {} : { to: base }),
          ...(dist ? { km: dist.km, minutes: dist.minutes, kmSource: dist.source, kmKey: l.key } : {}),
        };
        await client.query(
          `insert into trips (id, workspace_id, band_id, route_id, date, from_concert_id, to_concert_id, from_place, to_place,
             km, minutes, km_source, km_key, transports, assignments, arrive_date, arrive_time)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
          [newId("t"), workspaceId, input.bandId, routeId, l.date, l.from?.id || null, l.to?.id || null,
            JSON.stringify(l.fromPlace), JSON.stringify(l.toPlace), dist?.km ?? null, dist?.minutes ?? null,
            dist?.source || "", dist ? l.key : "", JSON.stringify([van]), "{}",
            due && due.date > l.date ? due.date : l.date, ""]);
      }
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
  revalidate();
  return { level, reused };
}

export async function renameGroupingAction(kind: "ruta" | "gira", id: string, name: string): Promise<void> {
  const table = kind === "gira" ? "tours" : "routes";
  await requireOwn(table, id);
  const n = (name || "").trim().slice(0, 200);
  if (n) await db().query(`update ${table} set name=$1 where id=$2`, [n, id]);
  revalidate();
}

export async function createTourAction(bandId: string, name: string): Promise<void> {
  const { workspaceId } = await requireBandAccess(bandId, "events");
  await db().query("insert into tours (id, workspace_id, band_id, name) values ($1,$2,$3,$4)",
    [newId("g"), workspaceId, bandId, (name || "").trim().slice(0, 200) || "Gira nova"]);
  revalidate();
}

// Posa una ruta dins d'una gira (o la'n treu, amb null).
export async function setRouteTourAction(routeId: string, tourId: string | null): Promise<void> {
  const { bandId } = await requireOwn("routes", routeId);
  if (tourId) {
    const t = (await db().query("select 1 from tours where id=$1 and band_id=$2", [tourId, bandId])).rows[0];
    if (!t) throw new Error("Aquesta gira ja no existeix");
  }
  await db().query("update routes set tour_id=$1 where id=$2", [tourId, routeId]);
  revalidate();
}

// Eliminar una ruta n'elimina els viatges; eliminar una gira en deixa les
// rutes soltes. Els esdeveniments no es toquen mai.
export async function deleteGroupingAction(kind: "ruta" | "gira", id: string): Promise<void> {
  const table = kind === "gira" ? "tours" : "routes";
  await requireOwn(table, id);
  await db().query(`delete from ${table} where id=$1`, [id]);
  revalidate();
}

// Quedar-se a dormir a l'allotjament del full de ruta d'un bolo (o deixar-ho
// de fer): surt al recorregut dels viatges, entre el bolo i la tornada. Només
// canvia aquesta marca de l'allotjament; la resta del full de ruta, tal com és.
export async function setHotelStayAction(concertId: string, stay: boolean): Promise<{ error?: string }> {
  await requireConcertAccess(concertId, "events");
  const row = (await db().query("select route_sheet from concerts where id=$1", [concertId])).rows[0];
  const rs = row?.route_sheet;
  const list = Array.isArray(rs?.hospitalitat) ? rs.hospitalitat : [];
  const i = list.findIndex((it: { label?: string }) => ["allotjament", "hotel"].includes(String(it?.label || "").trim().toLowerCase()));
  if (i < 0) return { error: "El full de ruta d'aquest bolo no té allotjament." };
  await db().query(
    "update concerts set route_sheet = jsonb_set(route_sheet, array['hospitalitat', $2::text, 'stay'], to_jsonb($3::boolean)) where id=$1",
    [concertId, String(i), !!stay]);
  revalidate();
  revalidatePath("/grup");
  return {};
}
