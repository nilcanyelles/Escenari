import { cleanSeats, vehicleLine } from "@/lib/vehicles";
import type { Vehicle } from "@/lib/types";
import { createHash } from "node:crypto";
import { db } from "./db";
import { shownSql } from "./hidden-events";
import type { BandAccess } from "./band-access";
import { bandRoster } from "./roster";
import { geocodePlace } from "./geo-search";
import { linkCoords } from "./maps-link";
import { normalize } from "./text";
import { getTeamPhotosAndIg } from "./person-profile";
import { kindLabel } from "./event-screen";
import { mealOf, mealPins, mealsOffArrival, mealStops } from "./meals";
import { defaultRouteSheet, isParkingItem, isPlaceItem, gigSpot, llocColor, llocIcon, normalizeRouteSheet, venuePointOf, type LlocColor, type LlocIcon, type RouteSheet, type RouteSheetDefaults } from "./route-sheet";
import { geocodeCitiesCached, haversineKm, type LatLon } from "./geocode";
import {
  arrivalPoint, assignmentOf, canSeeTrip, cityFactor, cleanPlace, routeVia, upgradeRoad, compareTrips, concertPeople, concertPlace, EMPTY_PLACE, isOwnVehicle, isVerified, meetingPoint, onlyCalled,
  type BandTrips, type KmSource, type Trip, type TripConcert, type TripHotel, type TripPhase, type TripPlace, type TripSpot,
} from "./trips";
import { liveSchedule, shownHour } from "./event-hour";

function dateStr(d: Date | string): string {
  if (typeof d === "string") return d.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
}

// Com són els vehicles i qui hi va: si canvia, és que algú hi ha tocat mentrestant.
export const tripStamp = (r: { transports: unknown; assignments: unknown }) => createHash("sha1").update(JSON.stringify([r.transports || [], r.assignments || {}])).digest("hex").slice(0, 16);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function rowToTrip(r: any): Trip {
  return {
    id: r.id, bandId: r.band_id, routeId: r.route_id || null, date: dateStr(r.date), arriveDate: dateStr(r.arrive_date || r.date),
    fromConcertId: r.from_concert_id || null, toConcertId: r.to_concert_id || null,
    from: cleanPlace(r.from_place), to: cleanPlace(r.to_place),
    departTime: r.depart_time, arriveTime: r.arrive_time,
    km: r.km ?? null, minutes: r.minutes ?? null, kmSource: (r.km_source || "") as KmSource, kmKey: r.km_key || "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    transports: (r.transports || []).map((x: any) => upgradeRoad(x)), assignments: r.assignments || {}, notes: r.notes, published: !!r.published, stamp: tripStamp(r),
  };
}

// Hora de la fase "Arribada" del full de ruta, si s'ha omplert.
export function routeSheetArrival(rs: { schedule?: { phase?: string; start?: string }[] } | null): string {
  const phase = (Array.isArray(rs?.schedule) ? rs.schedule : []).find((p) => normalize(p?.phase || "").trim() === "arribada");
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(phase?.start || "") ? phase!.start! : "";
}

// Horaris que ja tenen hora, els mateixos que ensenya el "dia de bolo".
export function routeSheetSchedule(rs: Partial<RouteSheet> | null, c: { time: string; exactTime: string; kind: string }): TripPhase[] {
  const own = Array.isArray(rs?.schedule) && rs.schedule.length ? rs.schedule : c.kind === "bolo" ? defaultRouteSheet(c).schedule : [];
  const off = mealsOffArrival(rs), skip = (phase: string) => { const m = mealOf(phase); return !!m && off.includes(m); };
  return liveSchedule(own, c).filter((p) => p?.start && (p.phase || "").trim()) // sense nom, encara no surt enlloc
    .map((p) => ({ phase: String(p.phase || ""), start: String(p.start), end: String(p.end || ""), ...(p.highlight ? { highlight: true } : {}), ...(skip(p.phase) ? { noArrival: true } : {}) }));
}

// Els llocs del full de ruta amb adreça: tots els de Lloc menys l'actuació
// (que ja és el lloc de l'esdeveniment) i l'allotjament, si n'hi ha.
export function routeSheetSpots(raw: Partial<RouteSheet> | null): NonNullable<TripConcert["spots"]> {
  if (!raw || !Array.isArray(raw.lloc)) return [];
  const rs = normalizeRouteSheet(raw as RouteSheet, {});
  const at = (lat?: number, lon?: number) => (typeof lat === "number" && typeof lon === "number" ? { lat, lon } : {});
  const real = (a?: string) => !!(a || "").trim() && !/^https?:\/\//i.test((a || "").trim()); // un enllaç enganxat no és cap adreça
  const out: NonNullable<TripConcert["spots"]> = rs.lloc.filter((it) => isPlaceItem(it) && real(it.address))
    .map((it) => ({ name: (it.label || "").trim() || "Lloc", address: it.address!.trim(), city: "", icon: llocIcon(it), color: llocColor(it), ...at(it.lat, it.lon) }));
  const hotel = rs.hospitalitat.find((h) => (h.label || "").trim().toLowerCase() === "allotjament");
  const hotelAddress = (hotel?.location || "").trim();
  if (hotel && hotel.included !== false && real(hotelAddress)) out.push({ name: (hotel.value || "").trim() || "Allotjament", address: hotelAddress, city: "", ...at(hotel.lat, hotel.lon) });
  return out;
}

// Tots els llocs de l'apartat «Lloc» menys l'actuació, amb adreça o sense, per
// triar-los com a destí d'un vehicle. Un bolo que encara no té full de ruta desat
// té els del grup, igual que a la fitxa.
export function routeSheetLloc(raw: Partial<RouteSheet> | null, bandDefault: RouteSheetDefaults | null, kind: string): TripSpot[] {
  if (kind !== "bolo" && !Array.isArray(raw?.lloc)) return [];
  return normalizeRouteSheet(raw as RouteSheet | null, {}, bandDefault).lloc.filter((it) => it.id && isPlaceItem(it) && (it.label || "").trim()).map((it) => {
    const address = (it.address || "").trim(), real = !!address && !/^https?:\/\//i.test(address);
    return {
      id: it.id!, name: it.label.trim(), address: real ? address : "",
      ...(real && typeof it.lat === "number" && typeof it.lon === "number" ? { lat: it.lat, lon: it.lon } : {}), ...(isParkingItem(it) ? { parking: true } : {}), icon: llocIcon(it), color: llocColor(it),
    };
  });
}

// L'allotjament del full de ruta, si n'hi ha (no descartat amb la creu i amb
// nom o adreça).
export function routeSheetHotel(raw: Partial<RouteSheet> | null): TripHotel | null {
  if (!raw || !Array.isArray(raw.hospitalitat)) return null;
  const h = raw.hospitalitat.find((it) => ["allotjament", "hotel"].includes((it?.label || "").trim().toLowerCase()));
  if (!h || h.included === false) return null;
  const s = (v: unknown) => String(v || "").trim();
  const address = /^https?:\/\//i.test(s(h.location)) ? "" : s(h.location);
  if (!s(h.value) && !address) return null;
  return {
    name: s(h.value), address, ...(typeof h.lat === "number" && typeof h.lon === "number" ? { lat: h.lat, lon: h.lon } : {}),
    phone: s(h.phone), checkIn: s(h.checkIn), checkOut: s(h.checkOut), breakfast: h.breakfastAvailable, breakfastTime: s(h.breakfastTime),
    parking: h.parkingAvailable, stay: h.stay === true,
  };
}

// Esdeveniments d'un grup, només amb el que cal per planificar viatges (mai
// diners ni contactes: això també arriba als músics).
// «shown»: sense els ocults.
export async function getTripConcerts(bandId: string, shown = false): Promise<TripConcert[]> {
  const [band, concerts] = await Promise.all([
    db().query("select members, crew, default_route_sheet from bands where id=$1", [bandId]),
    db().query(
      `select id, band_id, date, time, exact_time, venue, city, address, festa_entitat, status, kind,
              invited, attendance, substitutes, convocatoria_excluded, route_sheet, formation_assignments,
              (select f.slots from formations f where f.id = concerts.formation_id) as slots
       from concerts
       where band_id=$1 ${shown ? "and " + shownSql("concerts") : ""} and (date >= current_date - interval '12 months'
         or id in (select from_concert_id from trips where band_id=$1 union select to_concert_id from trips where band_id=$1))
       order by date`, [bandId]),
  ]);
  const b = { members: band.rows[0]?.members || [], crew: band.rows[0]?.crew || [] };
  return concerts.rows.map((r) => ({
    id: r.id, bandId: r.band_id, date: dateStr(r.date), time: r.time || "", exactTime: r.exact_time || "", hour: shownHour({ kind: r.kind || "bolo", time: r.time || "", exactTime: r.exact_time || "", routeSheet: r.route_sheet }),
    venue: r.venue || "", city: r.city || "", address: r.address || "", title: r.festa_entitat || "",
    status: r.status, kind: r.kind || "bolo", arrival: routeSheetArrival(r.route_sheet), spots: routeSheetSpots(r.route_sheet), lloc: routeSheetLloc(r.route_sheet, band.rows[0]?.default_route_sheet || null, r.kind || "bolo"), gig: gigSpot(normalizeRouteSheet(r.route_sheet, {}, band.rows[0]?.default_route_sheet || null).lloc), hotel: routeSheetHotel(r.route_sheet), meals: mealStops(r.route_sheet),
    schedule: routeSheetSchedule(r.route_sheet, { time: r.time || "", exactTime: r.exact_time || "", kind: r.kind || "bolo" }),
    people: concertPeople(b, {
      kind: r.kind || "bolo", invited: r.invited || [], attendance: r.attendance || {},
      substitutes: r.substitutes || {}, convocatoriaExcluded: r.convocatoria_excluded || {},
      slots: r.slots, formationAssignments: r.formation_assignments,
    }),
  }));
}

// Tot el que cal per pintar els viatges d'un grup, ja filtrat segons qui
// mira: qui pot editar esdeveniments ho veu tot; la resta, només els viatges
// publicats que fa (i els esdeveniments, rutes i gires que hi surten).
export async function getBandTrips(bandId: string, access: BandAccess): Promise<BandTrips> {
  const [bandRes, concerts, tripRes, routeRes, tourRes, team] = await Promise.all([
    db().query("select name, members, crew, vehicles, color1, color2 from bands where id=$1", [bandId]),
    getTripConcerts(bandId, !access.perms.events),
    // Un viatge d'un esdeveniment ocult, tampoc no surt a qui no el pot editar.
    db().query(`select * from trips t where band_id=$1 ${access.perms.events ? "" : `and not exists (select 1 from concerts c where c.id in (t.from_concert_id, t.to_concert_id) and not (${shownSql()}))`} order by date`, [bandId]),
    db().query("select id, band_id, tour_id, name from routes where band_id=$1 order by created_at", [bandId]),
    db().query("select id, band_id, name from tours where band_id=$1 order by created_at", [bandId]),
    access.workspaceId ? getTeamPhotosAndIg(access.workspaceId, [bandId]).catch(() => null) : null,
  ]);
  const band = bandRes.rows[0];
  const people = bandRoster({ members: band?.members || [], crew: band?.crew || [] }).map((p) => p.name);
  const canEdit = access.perms.events;
  const all = onlyCalled(tripRes.rows.map(rowToTrip).sort(compareTrips), concerts, people);
  const trips = canEdit ? all : all.filter((t) => canSeeTrip(t, concerts, people, access.memberName));
  let routes = routeRes.rows.map((r) => ({ id: r.id, bandId: r.band_id, tourId: r.tour_id || null, name: r.name }));
  let tours = tourRes.rows.map((r) => ({ id: r.id, bandId: r.band_id, name: r.name }));
  let visibleConcerts = concerts;
  if (!canEdit) {
    // Els restaurants només hi són per triar-los de destí.
    for (const c of concerts) delete c.meals;
    // Els esdeveniments dels seus viatges i aquells on és convocat (encara
    // sense cap viatge: el bolo i els seus horaris es veuen igualment).
    const cIds = new Set(trips.flatMap((t) => [t.fromConcertId, t.toConcertId]));
    const me = normalize(access.memberName || ""), since = dateStr(new Date(Date.now() - 86400000));
    visibleConcerts = concerts.filter((c) => cIds.has(c.id) || (!!me && c.date >= since && c.people.some((n) => normalize(n) === me)));
    const rIds = new Set(trips.map((t) => t.routeId));
    routes = routes.filter((r) => rIds.has(r.id));
    const tIds = new Set(routes.map((r) => r.tourId));
    tours = tours.filter((t) => tIds.has(t.id));
  }

  // Llocs reals que ja s'han fet servir, del més recent al més antic. D'on se
  // surt normalment: l'últim origen.
  const places: TripPlace[] = [];
  for (const t of [...all].reverse()) {
    for (const p of [...t.transports.flatMap((x) => [x.from, x.to]), t.toConcertId && !t.to.custom ? null : t.to]) {
      if (p && isVerified(p) && !places.some((x) => x.name === p.name && x.address === p.address)) places.push({ ...p, custom: undefined, stay: undefined, goal: undefined });
    }
  }
  const lastBase = [...all].reverse().filter((t) => !t.fromConcertId)
    .flatMap((t) => t.transports.filter((x) => isOwnVehicle(x.mode) && x.from && isVerified(x.from)))[0];
  const cars = (band?.vehicles || []) as Partial<Vehicle>[], vehicles: string[] = cars.map(vehicleLine).filter(Boolean);
  const vehicleSeats = Object.fromEntries(cars.flatMap((v) => (vehicleLine(v) && cleanSeats(v.seats) ? [[vehicleLine(v), v.seats!]] : [])));
  return {
    bandId, bandName: band?.name || "", ...(band?.color1 ? { colors: [band.color1, band.color2 || band.color1] as [string, string] } : {}), canEdit, myName: access.memberName, people,
    vehicles: canEdit ? vehicles : [], ...(canEdit ? { vehicleSeats } : {}),
    defaultBase: canEdit ? lastBase?.from || EMPTY_PLACE : EMPTY_PLACE, places: canEdit ? places.slice(0, 30) : [],
    concerts: visibleConcerts, trips, routes, tours,
    // La foto de perfil de cada persona del grup, per a les bombolles.
    photos: Object.fromEntries(people.map((n) => [n, team?.photosByName[normalize(n)] || ""]).filter(([, f]) => f)),
  };
}

// Punts de sortida que se suggereixen a qui proposa un cotxe: on assaja el grup i
// d'on ha sortit ell mateix altres vegades. Mai d'on surten els altres.
export async function carStarts(bandId: string, trips: Trip[], me: string): Promise<TripPlace[]> {
  const { rows } = await db().query(
    "select venue, address, city, route_sheet from concerts where band_id=$1 and kind='assaig' and coalesce(address, '') <> '' and date >= current_date - interval '12 months' and " + shownSql("concerts") + " order by date desc limit 40", [bandId]);
  const out: TripPlace[] = [], add = (p: TripPlace) => { if (isVerified(p) && !out.some((o) => normalize(o.address) === normalize(p.address))) out.push({ name: p.name, address: p.address, city: p.city, lat: p.lat, lon: p.lon }); };
  for (const r of rows) {
    const at = venuePointOf({ address: r.address, routeSheet: r.route_sheet });
    if (at) add({ name: r.venue || "Local d'assaig", address: r.address.trim(), city: r.city || "", lat: at.lat, lon: at.lon });
  }
  for (const t of me ? [...trips].reverse() : []) for (const x of t.transports) if (x.from && assignmentOf(t, me) === x.id && (!x.proposedBy || normalize(x.proposedBy) === normalize(me))) add(x.from);
  return out.slice(0, 5);
}

// ---- Quilòmetres ----

// Coordenades d'un lloc: les de l'adreça triada al cercador o, si és la d'un
// esdeveniment, geocodificada. La població (amb cache permanent) fa de
// control: si l'adreça surt massa lluny de la seva pròpia població, és que el
// cercador s'ha equivocat i mana la població.
const MAX_KM_FROM_CITY = 20;
const located = new Map<string, LatLon>(); // adreces ja buscades
export async function locate(p: TripPlace): Promise<LatLon | null> {
  if (isVerified(p)) return { lat: p.lat!, lon: p.lon! };
  const city = (p.city || "").split(",")[0].trim();
  const cityCoord = city ? (await geocodeCitiesCached([city]))[city] : null;
  if (!p.address) return cityCoord;
  const exact = located.get(p.address) || await geocodePlace(p.address);
  if (exact && located.size < 500) located.set(p.address, exact);
  if (exact && (!cityCoord || haversineKm(exact, cityCoord) <= MAX_KM_FROM_CITY)) return exact;
  return cityCoord;
}

// De 5 en 5 minuts: amb el trànsit, més precisió enganyaria.
const roundMinutes = (min: number) => Math.max(5, Math.round(min / 5) * 5);

type Road = { km: number; minutes: number; source: KmSource };
// Els minuts del router, amb el que hi afegeixen els semàfors de ciutat (cityFactor).
const driveMinutes = (meters: number, seconds: number) => roundMinutes((seconds / 60) * cityFactor(meters / 1000, seconds / 60));

// Router d'OpenStreetMap (OSRM al servidor de FOSSGIS, el mateix que fa servir
// openstreetmap.org): respecta el sentit dels carrers i les prohibicions de
// girar, cosa que CartoCiudad no fa dins de les poblacions. Es demana poc (els
// km es desen amb el viatge i els traçats queden en memòria). El traçat arriba
// en el mateix format comprimit que el de CartoCiudad.
type OsmRoad = { meters: number; seconds: number; geom: string };
async function osmRoad(a: LatLon, b: LatLon): Promise<OsmRoad | null> {
  try {
    const url = `https://routing.openstreetmap.de/routed-car/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full`;
    const res = await fetch(url, { headers: { "User-Agent": "Escenari (escenari.app)" }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error("ha respost " + res.status);
    const r = (await res.json()).routes?.[0];
    if (!(r?.distance > 0) || !(r?.duration > 0) || typeof r.geometry !== "string") return null;
    return { meters: r.distance, seconds: r.duration, geom: r.geometry };
  } catch (err) { console.error("osmRoad:", err); return null; }
}
const osmRoute = async (a: LatLon, b: LatLon): Promise<Road | null> => {
  const r = await osmRoad(a, b);
  return r && { km: Math.round(r.meters / 1000), minutes: driveMinutes(r.meters, r.seconds), source: "ruta" };
};

// CartoCiudad (IGN), de reserva: rutes reals per carretera dins d'Espanya, amb llicència
// CC-BY 4.0 (es poden desar, citant-ne l'origen). Amb un extrem fora
// d'Espanya o sense camí per terra (les illes) respon found=false.
async function cartoCiudad(a: LatLon, b: LatLon) {
  const url = `https://www.cartociudad.es/services/api/route?orig=${a.lat},${a.lon}&dest=${b.lat},${b.lon}&locale=es&vehicle=CAR`;
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error("ha respost " + res.status);
  return res.json();
}

async function cartoCiudadRoute(a: LatLon, b: LatLon): Promise<Road | null> {
  try {
    const d = await cartoCiudad(a, b);
    const meters = Number(d.distance), ms = Number(d.time);
    if (d.found !== "true" || !(meters > 0) || !(ms > 0)) return null;
    return { km: Math.round(meters / 1000), minutes: driveMinutes(meters, ms / 1000), source: "ruta" };
  } catch (err) { console.error("cartoCiudadRoute:", err); return null; }
}

// openrouteservice, opcional (ORS_API_KEY): cobreix també els altres països.
async function orsRoute(a: LatLon, b: LatLon): Promise<Road | null> {
  const key = process.env.ORS_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.openrouteservice.org/v2/directions/driving-car/json", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ coordinates: [[a.lon, a.lat], [b.lon, b.lat]] }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("ha respost " + res.status);
    const s = (await res.json()).routes?.[0]?.summary;
    if (!(s?.distance > 0)) return null;
    return { km: Math.round(s.distance / 1000), minutes: driveMinutes(s.distance, s.duration), source: "ruta" };
  } catch (err) { console.error("orsRoute:", err); return null; }
}

// Km i durada per carretera entre dos llocs. Si cap servei no en troba el
// camí, una estimació a partir de la línia recta, marcada sempre com a tal.
const ROAD_FACTOR = 1.3;
const ROAD_KMH = 75;
export async function roadDistance(from: TripPlace, to: TripPlace): Promise<Road | null> {
  const [a, b] = await Promise.all([locate(from), locate(to)]);
  if (!a || !b) return null;
  const real = (await osmRoute(a, b)) || (await cartoCiudadRoute(a, b)) || (await orsRoute(a, b));
  if (real) return real;
  const km = haversineKm(a, b) * ROAD_FACTOR;
  return { km: Math.round(km), minutes: roundMinutes((km / ROAD_KMH) * 60), source: "aprox" };
}

// ---- Mapa ----

// Com es dibuixa un vehicle al mapa: els dos extrems i el camí entre l'un i
// l'altre. "road": és la carretera de debò; si no, una recta.
export type TripLine = { tripId: string; transportId: string; road: boolean; from: LatLon; to: LatLon; line: [number, number][] };

// El traçat arriba comprimit (format "encoded polyline"). Com a molt uns 1.200
// punts: n'hi ha prou per seguir la carretera encara que s'ampliï el mapa.
export function decodeLine(s: string, max = 1200): [number, number][] {
  const pts: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  const next = () => {
    let shift = 0, n = 0, b = 0;
    do { b = s.charCodeAt(i++) - 63; n |= (b & 31) << shift; shift += 5; } while (b >= 32 && i < s.length);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < s.length) { lat += next(); lon += next(); pts.push([lon / 1e5, lat / 1e5]); }
  const step = Math.ceil(pts.length / max);
  return pts.filter((_, k) => k % step === 0 || k === pts.length - 1);
}

const roadLines = new Map<string, [number, number][]>();
async function roadLine(a: LatLon, b: LatLon): Promise<[number, number][] | null> {
  const key = [a.lat, a.lon, b.lat, b.lon].map((n) => n.toFixed(4)).join(",");
  const known = roadLines.get(key);
  if (known) return known;
  try {
    const osm = await osmRoad(a, b);
    const d = osm ? null : await cartoCiudad(a, b);
    const geom = osm ? osm.geom : d.found === "true" && typeof d.geom === "string" ? d.geom : null;
    if (!geom) return null;
    const line = decodeLine(geom);
    if (line.length < 2) return null;
    if (roadLines.size > 300) roadLines.clear();
    roadLines.set(key, line);
    return line;
  } catch (err) { console.error("roadLine:", err); return null; }
}

// Traçats de tots els vehicles d'uns viatges. Els que no tenen els dos extrems
// localitzables no hi surten.
export async function tripLines(trips: Trip[], concerts: TripConcert[]): Promise<TripLine[]> {
  const found = new Map<string, Promise<LatLon | null>>();
  const where = (p: TripPlace) => {
    const key = JSON.stringify([p.address, p.city, p.lat, p.lon]);
    if (!found.has(key)) found.set(key, locate(p));
    return found.get(key)!;
  };
  // Una sola ruta per trajecte, d'exemple (per anar-hi de debò hi ha l'enllaç
  // al navegador): dos vehicles del mateix viatge que fan el mateix trajecte no
  // es tornen a dibuixar. La tornada sí que hi surt, amb el seu color: on
  // comparteix carretera amb l'anada, l'anada va a sobre (vegeu TripMap).
  const ends = await Promise.all(trips.flatMap((t) => t.transports.map(async (x) => {
    const [from, to] = await Promise.all([where(meetingPoint(t, x, concerts)), where(arrivalPoint(t, x, concerts))]);
    return { t, x, from, to };
  })));
  const SAME_KM = 0.1;
  const kept: { tripId: string; from: LatLon; to: LatLon }[] = [];
  // Els mateixos dos extrems (en qualsevol sentit), amb el marge donat.
  const twin = (a: { from: LatLon; to: LatLon }, b: { from: LatLon; to: LatLon }, km: number) =>
    (haversineKm(a.from, b.from) <= km && haversineKm(a.to, b.to) <= km) || (haversineKm(a.from, b.to) <= km && haversineKm(a.to, b.from) <= km);
  const unique = ends.filter((e): e is typeof e & { from: LatLon; to: LatLon } => !!e.from && !!e.to)
    .sort((a, b) => Number(!!a.t.fromConcertId) - Number(!!b.t.fromConcertId))
    .filter((e) => {
      if (kept.some((k) => k.tripId === e.t.id && twin(e, k, SAME_KM))) return false;
      kept.push({ tripId: e.t.id, from: e.from, to: e.to });
      return true;
    });
  return Promise.all(unique.map(async ({ t, x, from, to }): Promise<TripLine> => {
    // Amb parades, la carretera passa per cadascuna: un tram rere l'altre.
    const via = isOwnVehicle(x.mode) ? (await Promise.all(routeVia(x).map(where))).filter((p): p is LatLon => !!p) : [];
    const pts = [from, ...via, to];
    const parts = isOwnVehicle(x.mode) ? await Promise.all(pts.slice(1).map((p, i) => roadLine(pts[i], p))) : [];
    const road = parts.length && parts.every(Boolean) ? (parts as [number, number][][]).flat() : null;
    return { tripId: t.id, transportId: x.id, road: !!road, from, to, line: road || [[from.lon, from.lat], [to.lon, to.lat]] };
  }));
}

// id: el lloc que és, amb el mateix nom que a eventPlaces. icon: la que porta el pin a dins (vegeu TripMap).
// query: l'adreça, per obrir-la amb l'app de navegació; exact: el punt és el
// triat, i s'obre aquest en lloc de buscar l'adreça.
export type MapSpot = { id?: string; at: [number, number]; label: string; icon?: Exclude<LlocIcon, "dot">; color?: LlocColor; gig?: boolean; query?: string; exact?: boolean; placeId?: string };


// On és un esdeveniment i els altres llocs del seu full de ruta (descàrrega,
// pàrquing, allotjament, restaurants), per al mapa del viatge. Un lloc que no es troba, o
// que surt massa lluny del bolo (el cercador s'ha equivocat), no hi surt. "points":
// on és cada lloc, també els que al mapa comparteixen pin.
const MAX_KM_FROM_GIG = 80;
export async function concertPlaces(id: string): Promise<{ spot: MapSpot | null; extras: MapSpot[]; points: Record<string, [number, number]> }> {
  const c = (await db().query("select venue, address, city, time, coalesce(kind, 'bolo') as kind, route_sheet, (select default_route_sheet from bands b where b.id=band_id) as defaults from concerts where id=$1", [id])).rows[0];
  if (!c) return { spot: null, extras: [], points: {} };
  const rs = normalizeRouteSheet(c.route_sheet as RouteSheet | null, { venue: c.venue, time: c.time }, c.defaults as RouteSheetDefaults | null);
  const place = concertPlace(c);
  // L'adreça de l'actuació triada al full de ruta és més exacta que buscar-la.
  const exact = venuePointOf({ address: c.address, routeSheet: rs });
  const gig = exact || await locate(place).catch(() => null);
  const near = (p: LatLon | null) => (p && (!gig || haversineKm(p, gig) <= MAX_KM_FROM_GIG) ? p : null);
  const find = async (address: string) => near(await geocodePlace(address).catch(() => null));
  const wanted: Promise<MapSpot | null>[] = rs.lloc.map(async (it): Promise<MapSpot | null> => {
    // Tots els llocs del full de ruta (Descàrrega, Pàrquing o els que s'hi afegeixin).
    if (!isPlaceItem(it)) return null;
    const label = (it.label || "").trim() || "Lloc";
    const own = llocIcon(it), icon = own === "dot" ? undefined : own;
    const p = typeof it.lat === "number" && typeof it.lon === "number" && it.address?.trim() ? { lat: it.lat, lon: it.lon }
      : it.address?.trim() ? await find(it.address.trim())
      : it.link ? near(await linkCoords(it.link)) : null;
    const query = it.address?.trim() || it.link || "";
    return p ? { id: it.id, at: [p.lon, p.lat], label, ...(icon ? { icon } : {}), color: llocColor(it), ...(query ? { query } : {}), ...(typeof it.lat === "number" ? { exact: true, placeId: it.placeId } : {}) } : null;
  });
  const hotel = rs.hospitalitat.find((h) => (h.label || "").trim().toLowerCase() === "allotjament");
  const hotelQ = hotel && hotel.included !== false ? (hotel.location || hotel.value || "").trim() : "";
  const hotelAt = hotel && typeof hotel.lat === "number" && typeof hotel.lon === "number" && (hotel.location || "").trim() ? { lat: hotel.lat, lon: hotel.lon } : null;
  if (hotelQ) wanted.push((hotelAt ? Promise.resolve(near(hotelAt)) : find(hotelQ)).then((p): MapSpot | null => (p ? { id: "hotel", at: [p.lon, p.lat], label: "Allotjament", icon: "hotel", query: hotelQ, exact: !!hotelAt, placeId: hotel?.placeId } : null)));
  // Els restaurants de Dietes. El que s'ha triat hi surt sempre, encara que sigui
  // lluny del bolo: es pot dinar a mig camí.
  for (const m of mealPins(rs)) {
    const at = m.lat != null && m.lon != null ? { lat: m.lat, lon: m.lon } : null;
    wanted.push((at ? Promise.resolve(at) : m.link ? linkCoords(m.query).then(near, () => null) : find(m.query))
      .then((p): MapSpot | null => (p ? { id: m.id, at: [p.lon, p.lat], label: m.label, icon: "meal", query: m.query, exact: !!at, placeId: m.placeId } : null)));
  }
  // Un lloc al mateix punt que el bolo no cal repetir-lo. I si es menja on ja hi ha
  // un altre lloc (l'hotel, o el restaurant de l'altre àpat), és un sol punt amb
  // tots dos noms.
  const close = (s: MapSpot, lon: number, lat: number) => Math.abs(s.at[0] - lon) < 1e-4 && Math.abs(s.at[1] - lat) < 1e-4;
  const extras: MapSpot[] = [], points: Record<string, [number, number]> = gig ? { actuacio: [gig.lon, gig.lat] } : {};
  for (const s of await Promise.all(wanted)) {
    if (s?.id) points[s.id] = s.at;
    if (!s || (gig && close(s, gig.lon, gig.lat))) continue;
    const old = s.icon === "meal" ? extras.find((e) => close(e, s.at[0], s.at[1])) : undefined;
    if (old) { old.label += "\u00a0· " + s.label; old.icon ||= "meal"; } else extras.push(s);
  }
  const act = gigSpot(rs.lloc);
  const gigQuery = [c.venue, c.address, c.city].map((v) => String(v || "").trim()).filter(Boolean).join(", ");
  return { spot: gig && { id: "actuacio", at: [gig.lon, gig.lat], gig: true, label: act.name || (c.kind === "bolo" ? "Actuació" : kindLabel(c.kind) || "Lloc"), icon: act.icon === "dot" ? "gig" : act.icon, color: act.color, query: gigQuery, exact: !!exact, placeId: exact?.placeId }, extras, points };
}
