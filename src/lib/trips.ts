import type { Band, FormationSlot } from "./types";
import type { IconName } from "@/components/Icon";
import { mainPhaseName } from "./event-hour";
import { normalize } from "./text";
import { calledPeople } from "./callup";
import { MEAL_NAMES, MEALS, type MealKind } from "./meals";
import { bandRoster } from "./roster";
import { addDays, daysBetween } from "./format";
import type { LlocColor, LlocIcon } from "./route-sheet";

// Viatges, rutes i gires (vegeu la migració 0073). Aquí només hi ha tipus i
// lògica pura, compartida entre servidor i client.
//   viatge — un trajecte, normalment per a 1 bolo
//   ruta   — viatges que enllacen bolos seguits, en menys d'una setmana
//   gira   — diverses rutes al llarg d'un període més llarg

export type TransportMode = "furgoneta" | "cotxe" | "bus" | "tren" | "avio" | "vaixell" | "altre";

export const TRANSPORT_MODES: { mode: TransportMode; label: string; icon: IconName; road: boolean; nameHint: string }[] = [
  { mode: "furgoneta", label: "Furgoneta", icon: "van", road: true, nameHint: "Quina furgoneta o matrícula" },
  { mode: "cotxe", label: "Cotxe", icon: "car", road: true, nameHint: "Quin cotxe o matrícula" },
  { mode: "bus", label: "Autobús", icon: "bus", road: true, nameHint: "Companyia o línia" },
  { mode: "tren", label: "Tren", icon: "train", road: false, nameHint: "Número de tren i estació" },
  { mode: "avio", label: "Avió", icon: "plane", road: false, nameHint: "Número de vol i terminal" },
  { mode: "vaixell", label: "Vaixell", icon: "ship", road: false, nameHint: "Companyia i port" },
  { mode: "altre", label: "Altre", icon: "compass", road: false, nameHint: "Quin transport" },
];
export function modeMeta(mode: string) {
  return TRANSPORT_MODES.find((m) => m.mode === mode) || TRANSPORT_MODES[TRANSPORT_MODES.length - 1];
}

// Furgoneta i cotxe: condueix algú del grup i se'n calculen els km. La resta
// (avió, tren, bus…) tenen horari d'arribada propi.
export function isOwnVehicle(mode: string): boolean {
  return mode === "furgoneta" || mode === "cotxe";
}

// Transport públic: s'hi poden penjar els bitllets.
export function hasTickets(mode: string): boolean {
  return mode === "bus" || mode === "tren" || mode === "avio" || mode === "vaixell";
}

export function blankTransport(id: string, mode: TransportMode, departDate: string): TripTransport {
  return { id, mode, name: "", driver: "", departDate, departTime: "", arriveTime: "", notes: "", seats: defaultSeats(mode), seating: [], km: null, minutes: null, kmSource: "", kmKey: "" };
}

export const MAX_SEATS = 60;
export function defaultSeats(mode: string): number | null {
  return mode === "cotxe" ? 5 : mode === "furgoneta" ? 9 : null;
}

// Qui va a cada plaça. Es respecten les posicions triades i la resta de gent
// del vehicle omple les que queden, però mai la de qui condueix: això s'ha de
// dir. "left" són els que no hi tenen plaça.
export function seatPlan(x: Pick<TripTransport, "driver" | "seats" | "seating" | "external">, riders: string[]): { seats: string[]; left: string[] } {
  const rest = [...riders];
  const take = (name: string) => {
    const i = name ? rest.findIndex((n) => normalize(n) === normalize(name)) : -1;
    return i < 0 ? "" : rest.splice(i, 1)[0];
  };
  const total = x.seats ?? Math.max(1, riders.length + (x.driver && !x.external ? 0 : 1));
  const seats = [x.external ? x.driver : take(x.driver)];
  for (let i = 1; i < total; i++) seats.push(take((x.seating || [])[i] || ""));
  for (let i = 1; i < total; i++) if (!seats[i] && rest.length) seats[i] = rest.shift()!;
  return { seats, left: rest };
}

// Valors especials d'una assignació, a banda de l'id d'un transport.
export const ON_OWN = "compte"; // hi va pel seu compte
export const NOT_GOING = "no";  // no fa aquest viatge

// lat/lon: només si l'adreça s'ha triat del cercador. "custom": en un extrem
// enllaçat a un esdeveniment, s'ha canviat a mà el lloc que se'n suggeria.
// "stay": el destí d'un tram que no va a cap esdeveniment (l'allotjament, un
// restaurant o un altre lloc). Un viatge així no és la tornada a casa.
// "goal": quina mena de lloc és, i per tant com se'n diu (vegeu goalName).
export type TripPlace = { name: string; address: string; city: string; lat?: number; lon?: number; custom?: boolean; stay?: boolean; goal?: PlaceGoal };
// "restaurant": un de Dietes que no diu de quin àpat és. "altre": qualsevol altre lloc.
export type PlaceGoal = "hotel" | MealKind | "restaurant" | "altre";
const GOALS: PlaceGoal[] = ["hotel", ...MEALS, "restaurant", "altre"];

export type TripTicket = { id: string; name: string }; // id del fitxer

export type TripTransport = {
  id: string;
  mode: TransportMode;
  name: string;
  driver: string;
  // Qui condueix no és del grup (un taxi, un xofer): el nom només és aquí,
  // ocupa la primera plaça i no té assignació.
  external?: boolean;
  // Punt de trobada, propi de cada vehicle. Sense definir = el lloc de
  // l'esdeveniment d'on ve el viatge (una tornada, o un tram d'una ruta).
  from?: TripPlace;
  // Punt d'arribada propi, només en una tornada (vegeu isReturn): allà el lloc
  // comú és el de sortida.
  // A l'anada, si no va a l'actuació: una altra adreça, només d'aquest vehicle.
  to?: TripPlace;
  // El destí d'un vehicle de l'anada, vinculat a un lloc del full de ruta: el seu
  // identificador (o GIG_SPOT, l'actuació). El nom i l'adreça es llegeixen sempre
  // d'allà. Sense "toSpot" ni "to", el destí del viatge.
  toSpot?: string;
  departDate: string;
  departTime: string;
  arriveTime: string; // només si té horari propi; si no, la del viatge
  notes: string;
  // Places (amb la de qui condueix) i qui seu a cadascuna; la primera és la
  // de "driver". Qui va al vehicle ho diuen les assignacions del viatge: això
  // només en guarda la posició. Només en furgoneta i cotxe.
  seats: number | null;
  seating: string[];
  // Km i durada fins al destí, només en furgoneta i cotxe.
  km: number | null;
  minutes: number | null;
  kmSource: KmSource;
  kmKey: string;
  tickets?: TripTicket[]; // bitllets en PDF, només en transport públic
  // Parades pel camí, en ordre (només en furgoneta i cotxe), i els minuts de
  // cada tram de carretera entre parades, si s'han calculat amb elles.
  stops?: TripStop[];
  legs?: number[];
  // Un cotxe que ha proposat algú de la convocatòria (el seu nom): el pot canviar i
  // eliminar, i un editor el confirma. "pair": el de l'altre sentit, si es va proposar
  // per a l'anada i la tornada alhora.
  proposedBy?: string;
  confirmed?: boolean;
  pair?: string;
};

// Una parada: per descansar (s'hi està uns minuts) o per recollir algú (es
// passa a buscar i es continua, sense temps afegit).
export type StopKind = "rest" | "pickup";
export type TripStop = { id: string; kind: StopKind; place: TripPlace; minutes: number; people: string[] };
export const REST_MINUTES = 20;

export type KmSource = "" | "aprox" | "ruta" | "manual";

export type Trip = {
  id: string;
  bandId: string;
  routeId: string | null;
  // Dia, hora, origen i km de sortida els posa cada vehicle. Aquí n'hi ha el
  // resum, que es calcula en desar: la primera sortida i el primer vehicle.
  date: string;
  arriveDate: string; // dia d'arribada
  fromConcertId: string | null;
  toConcertId: string | null;
  from: TripPlace;
  to: TripPlace;
  departTime: string;
  arriveTime: string;
  km: number | null;
  minutes: number | null;
  kmSource: KmSource;
  kmKey: string;
  transports: TripTransport[];
  assignments: Record<string, string>;
  notes: string;
  published: boolean;
  stamp?: string; // com eren els vehicles i qui hi anava en llegir-lo, per no trepitjar canvis d'altres
};

export type TripInput = Omit<Trip, "id"> & { id: string | null };

// Un lloc del full de ruta on es pot anar (Descàrrega, Pàrquing...), amb adreça
// o encara sense. L'actuació no hi és: sempre es pot triar.
export type TripSpot = { id: string; name: string; address: string; lat?: number; lon?: number; parking?: boolean; icon?: LlocIcon; color?: LlocColor };
export const GIG_SPOT = "actuacio";

export type TripPhase = { phase: string; start: string; end: string; highlight?: boolean; noArrival?: boolean }; // noArrival: un àpat que no compta per a l'arribada

// L'allotjament del full de ruta d'un esdeveniment, per al recorregut dels
// viatges. "stay": s'hi queden a dormir (surt entre el bolo i la tornada).
export type TripHotel = {
  name: string; address: string; lat?: number; lon?: number; phone: string;
  checkIn: string; checkOut: string; breakfast?: boolean; breakfastTime: string; parking?: boolean;
  stay: boolean;
};

// El que cal saber d'un esdeveniment per planificar-hi viatges.
export type TripConcert = {
  id: string;
  bandId: string;
  date: string;
  time: string;
  exactTime: string; // la seva hora pròpia, la de «Concert»
  hour: string; // la que es veu de l'esdeveniment (vegeu shownHour)
  venue: string;
  city: string;
  address: string;
  title: string;
  status: string;
  kind: string;
  arrival: string;  // hora d'arribada del full de ruta, o ""
  // Els altres llocs del full de ruta (Descàrrega, Pàrquing, l'allotjament...),
  // per triar-los com a destí d'un viatge.
  spots?: (TripPlace & { icon?: LlocIcon; color?: LlocColor })[];
  gig?: { name: string; icon: LlocIcon; color?: LlocColor }; // el nom i la icona que té l'actuació al full de ruta ("": els de sempre)
  lloc?: TripSpot[]; // els mateixos, amb identificador i també els que no tenen adreça
  hotel?: TripHotel | null; // l'allotjament del full de ruta, si n'hi ha
  meals?: TripPlace[]; // els restaurants de Dietes amb adreça, per anar-hi (només per a qui edita viatges)
  schedule: TripPhase[]; // horaris del full de ruta que ja tenen hora
  people: string[]; // convocats (i suplents)
};

export type TripRoute = { id: string; bandId: string; tourId: string | null; name: string };
export type Tour = { id: string; bandId: string; name: string };

// Tot el que necessiten les pantalles de viatges d'un grup.
export type BandTrips = {
  bandId: string;
  bandName: string;
  canEdit: boolean;
  myName: string;
  people: string[];
  vehicles: string[];
  defaultBase: TripPlace;
  places: TripPlace[]; // llocs que ja s'han fet servir, per no tornar-los a escriure
  concerts: TripConcert[];
  trips: Trip[];
  routes: TripRoute[];
  tours: Tour[];
  photos?: Record<string, string>; // nom → fitxer de la foto de perfil
  colors?: [string, string]; // els dos colors del grup, per a la capçalera
};

export const EMPTY_PLACE: TripPlace = { name: "", address: "", city: "" };

// Lloc d'un esdeveniment: "Bolo Palamós" com a títol i l'adreça sencera, amb població.
const KIND_TITLE: Record<string, string> = { bolo: "Bolo", assaig: "Assaig", reunio: "Reunió", altre: "Esdeveniment", premsa: "Premsa" };
export function concertPlace(c: { venue: string; address: string; city: string; kind: string }): TripPlace {
  const city = (c.city || "").trim(), town = city.split(",")[0].trim();
  const first = (c.address || "").trim() || (c.venue || "").trim();
  const address = !first ? city : town && !normalize(first).includes(normalize(town)) ? `${first}, ${city}` : first;
  return { name: [KIND_TITLE[c.kind] || "Bolo", town || (c.venue || "").trim()].filter(Boolean).join(" "), address, city };
}

export function concertShortName(c: { city: string; venue: string; title: string }): string {
  return (c.city || "").split(",")[0].trim() || c.venue || c.title || "Esdeveniment";
}

// L'allotjament i els àpats es diuen pel que són; el nom del lloc va a sota.
export function goalName(p: Pick<TripPlace, "goal">): string {
  return p.goal === "hotel" ? "Allotjament" : p.goal === "restaurant" ? "Restaurant" : p.goal && p.goal !== "altre" ? MEAL_NAMES[p.goal] : "";
}

export function placeLabel(p: TripPlace): string {
  return goalName(p) || p.name || p.address || (p.city || "").split(",")[0].trim() || "Per decidir";
}

// El que va a sota del nom: l'adreça i, si és un allotjament o un àpat, també
// com es diu el lloc.
export function placeDetail(p: TripPlace): string {
  const label = placeLabel(p), address = placeQuery(p), name = goalName(p) ? p.name.trim() : "";
  return [name && name !== label && !normalize(address).includes(normalize(name)) ? name : "", address === label ? "" : address].filter(Boolean).join(" · ");
}

const sameAddress = (a: string, b?: string) => !!a && !!b && normalize(a).trim() === normalize(b).trim();
// Quina mena de lloc és una adreça, segons el full de ruta del bolo d'on es ve.
export function goalOf(p: TripPlace, c: Pick<TripConcert, "hotel" | "meals"> | null): PlaceGoal {
  return sameAddress(p.address, c?.hotel?.address) ? "hotel" : (c?.meals || []).find((m) => sameAddress(p.address, m.address))?.goal || "altre";
}
// Els viatges d'abans no ho tenen desat: si és l'adreça de l'allotjament, ho és.
function withGoal(p: TripPlace, concerts: (TripConcert | null)[]): TripPlace {
  if (p.goal || !p.address || !(p.stay || p.custom)) return p;
  const c = concerts.find((v) => v && sameAddress(p.address, v.hotel?.address) && (p.stay || !sameAddress(p.address, concertPlace(v).address)));
  return c ? { ...p, goal: "hotel" } : p;
}

// Text per buscar un lloc al mapa: sempre l'adreça, mai el títol (que pot ser
// qualsevol cosa, com "casa del Josep").
export function placeQuery(p: TripPlace): string {
  return (p.address || p.city || "").trim();
}

// Adreça triada de la llista del cercador, i per tant real.
export function isVerified(p: TripPlace): boolean {
  return !!p.address && typeof p.lat === "number" && typeof p.lon === "number";
}

// Un lloc amb què es pot calcular i desar: adreça triada del cercador, o la
// mateixa de l'esdeveniment (encara que se n'hagi canviat el títol), o
// l'allotjament o un restaurant del full de ruta, encara que s'hi escrivís a mà.
export function isUsablePlace(p: TripPlace, concert: Pick<TripConcert, "venue" | "address" | "city" | "kind"> | null): boolean {
  return isVerified(p) || (!!p.address && !!goalName(p)) || (!!concert && !!p.address && p.address === concertPlace(concert).address);
}

export function findConcert(concerts: TripConcert[], id: string | null): TripConcert | null {
  return id ? concerts.find((c) => c.id === id) || null : null;
}

// Extrems reals d'un viatge: si va lligat a un esdeveniment, sempre el lloc
// actual d'aquest, tret que s'hagi canviat a mà o ja no existeixi.
export function tripEnds(t: Pick<Trip, "fromConcertId" | "toConcertId" | "from" | "to">, concerts: TripConcert[]) {
  const fromConcert = findConcert(concerts, t.fromConcertId);
  const toConcert = findConcert(concerts, t.toConcertId);
  const sheets = [fromConcert, toConcert];
  const from = fromConcert && !t.from.custom ? concertPlace(fromConcert) : withGoal(t.from, sheets);
  const to = toConcert && !t.to.custom ? concertPlace(toConcert) : withGoal(t.to, sheets);
  return {
    fromConcert, toConcert, from, to,
    fromLabel: placeLabel(from),
    toLabel: placeLabel(to),
  };
}

// El recorregut d'uns viatges, pas a pas: cada esdeveniment hi surt un sol cop,
// després de totes les anades i abans de tot el que en surt; i la nit a
// l'allotjament, també un sol cop, abans de la tornada. El bolo diu la primera
// arribada; si els llocs o les hores no coincideixen, cada viatge hi porta el
// seu a "own".
export type TripStep =
  | { kind: "trip"; trip: Trip; hideEnd: boolean; own: { time: string; place: string } }
  | { kind: "gig"; id: string; there: Trip[]; back: Trip[]; time: string }
  | { kind: "stay"; id: string }; // la nit a l'allotjament d'aquest esdeveniment

export function tripSteps(trips: Trip[], concerts: TripConcert[], gigId?: string): TripStep[] {
  const key = (p: TripPlace) => placeLabel(p) + "|" + placeQuery(p);
  const same = (a: TripPlace, b?: { address: string } | null) => !!a.address && !!b?.address && normalize(a.address) === normalize(b.address);
  const varied = (list: string[]) => new Set(list).size > 1;
  const arriving = (id: string) => trips.filter((t) => t.toConcertId === id);
  const leaving = (id: string) => trips.filter((t) => t.fromConcertId === id && !t.toConcertId);
  const legs = (id: string) => leaving(id).filter((t) => !isReturn(t)); // a sopar, a dormir..., abans de tornar
  const night = (id: string) => { const h = findConcert(concerts, id)?.hotel; return h?.stay ? h : null; };
  const at = (t: Trip) => { const time = arrivalTime(t, concerts); return time && t.arriveDate + " " + time; };

  const ownOf = (t: Trip) => {
    const id = t.toConcertId || t.fromConcertId, gig = findConcert(concerts, id), back = isReturn(t);
    if (!id || (!t.toConcertId && !back)) return { time: "", place: "" };
    const there = arriving(id), home = leaving(id).filter(isReturn);
    const places = varied([...there.map((o) => key(tripEnds(o, concerts).to)), ...home.map((o) => key(tripEnds(o, concerts).from))]);
    const e = tripEnds(t, concerts), place = back ? e.from : e.to;
    // De l'allotjament, si ja surt just a sobre, no cal tornar-ho a dir.
    const known = (!!gig && key(place) === key(concertPlace(gig))) || (back && (same(place, night(id)) || legs(id).some((l) => same(place, l.to))));
    return {
      // L'hora de tornada ja la diu cada vehicle.
      time: back ? (!t.transports.length && varied(home.map((o) => o.departTime)) ? t.departTime : "") : varied(there.map(at)) ? arrivalTime(t, concerts) : "",
      place: places && !known ? placeLabel(place) : "",
    };
  };

  const out: TripStep[] = [], placed = new Set<string>(), gigs = new Set<string>();
  const stop = (id: string) => {
    if (gigs.has(id)) return;
    gigs.add(id);
    const there = arriving(id), gig = findConcert(concerts, id);
    there.forEach(place);
    const first = there.map(at).filter(Boolean).sort()[0];
    out.push({ kind: "gig", id, there, back: leaving(id), time: there.length ? (first || "").slice(-5) : gig ? defaultArrival(gig).time : "" });
    if (night(id) && !legs(id).length) out.push({ kind: "stay", id });
  };
  const place = (t: Trip) => {
    if (placed.has(t.id)) return;
    placed.add(t.id);
    const from = t.fromConcertId !== t.toConcertId ? t.fromConcertId : null;
    // El bolo d'on ve un viatge que va a un altre només surt si és d'aquesta llista.
    if (from && (from === gigId || arriving(from).length || leaving(from).length)) stop(from);
    // Primer, el tram que porta fins al lloc d'on surt aquest.
    if (from && !t.toConcertId) legs(from).filter((l) => l !== t && same(t.from, l.to)).forEach(place);
    const leg = !!from && legs(from).includes(t), sleeps = leg && same(t.to, night(from));
    // La nit va just després d'arribar a l'allotjament; si cap tram no hi va, després de tots.
    const last = !leg || !from ? [] : legs(from).some((l) => same(l.to, night(from))) ? legs(from).filter((l) => same(l.to, night(from))) : legs(from);
    out.push({ kind: "trip", trip: t, hideEnd: !!t.toConcertId || isReturn(t) || sleeps, own: sleeps ? { time: t.arriveTime, place: "" } : ownOf(t) });
    if (t.toConcertId) stop(t.toConcertId);
    else if (from && night(from) && last.includes(t) && last.every((l) => placed.has(l.id))) out.push({ kind: "stay", id: from });
  };
  trips.forEach(place);
  if (gigId && findConcert(concerts, gigId)) stop(gigId);
  return out;
}

// Els routers lliures no compten semàfors ni trànsit: per carretera encerten,
// però dins de ciutat es queden curts (Maria Cristina → Diagonal Mar: 16 min,
// i Google Maps en dona 23-28). Com més lenta és la ruta (més ciutat), més s'hi
// afegeix: a 55 km/h o més, res; a 33 km/h, un 65%; com a molt, un 90%.
export function cityFactor(km: number, minutes: number): number {
  if (!(km > 0) || !(minutes > 0)) return 1;
  const kmh = km / (minutes / 60);
  return 1 + Math.min(0.9, Math.max(0, (55 - kmh) * 0.03));
}
// Els temps desats abans d'aquesta correcció porten la clau sense "v2": en
// llegir-los s'hi aplica, i l'editor els torna a calcular.
export const ROAD_KEY_V = "v2 ";
const roundTo5 = (min: number) => Math.max(5, Math.round(min / 5) * 5);
export function upgradeRoad<T extends Pick<TripTransport, "km" | "minutes" | "kmSource" | "kmKey" | "legs">>(x: T): T {
  if (!x.kmKey || x.kmKey.startsWith(ROAD_KEY_V) || x.kmSource !== "ruta" || !x.km || !x.minutes) return x;
  const f = cityFactor(x.km, x.minutes);
  if (f === 1) return x;
  return { ...x, minutes: roundTo5(x.minutes * f), ...(x.legs ? { legs: x.legs.map((m) => roundTo5(m * f)) } : {}) };
}

export function kmKeyFor(from: TripPlace, to: TripPlace): string {
  return ROAD_KEY_V + normalize(placeQuery(from)) + " → " + normalize(placeQuery(to));
}

// Les parades d'un vehicle que tenen una adreça triada: per on passa la ruta.
export function routeVia(x: Pick<TripTransport, "stops">): TripPlace[] {
  return (x.stops || []).map((s) => s.place).filter(isVerified);
}
// La clau dels km d'un vehicle: d'on surt, per on passa i on arriba. Sense
// parades és la de sempre, i els km ja desats continuen valent.
export function routeKey(from: TripPlace, via: TripPlace[], to: TripPlace): string {
  return ROAD_KEY_V + [from, ...via, to].map((p) => normalize(placeQuery(p))).join(" → ");
}
// Minuts aturats a les parades per descansar.
export function restMinutes(x: Pick<TripTransport, "stops">): number {
  return (x.stops || []).reduce((n, s) => n + (s.kind === "rest" ? s.minutes : 0), 0);
}
// Hora aproximada a cada parada (amb adreça) a partir de l'hora de sortida i
// dels minuts de cada tram. Les que no tenen adreça no en tenen.
export function stopTimes(x: Pick<TripTransport, "stops" | "legs" | "departDate" | "departTime">): Record<string, string> {
  const out: Record<string, string> = {};
  if (!x.departTime || !x.legs?.length) return out;
  let min = 0, leg = 0;
  for (const s of x.stops || []) {
    if (!isVerified(s.place)) continue;
    if (x.legs[leg] == null) break;
    min += x.legs[leg++];
    const at = shiftTime(x.departDate, x.departTime, min);
    if (at) out[s.id] = at.time;
    if (s.kind === "rest") min += s.minutes;
  }
  return out;
}

// Una tornada surt d'un esdeveniment i no va a cap altre. És l'anada girada:
// tothom surt del mateix lloc i cada vehicle arriba allà on li convé.
export function isReturn(t: Pick<Trip, "fromConcertId" | "toConcertId"> & { to?: Pick<TripPlace, "stay"> | null }): boolean {
  return !!t.fromConcertId && !t.toConcertId && !t.to?.stay;
}

// Els trams seguits d'un viatge de bolos (fora de les rutes), en ordre:
// l'anada, els que van d'un bolo a un altre (o a sopar, a dormir..., i
// d'allà al bolo següent) i, al final, la tornada.
export function tripChain(trips: Trip[], id: string): Trip[] {
  const free = trips.filter((t) => !t.routeId);
  const me = free.find((t) => t.id === id);
  if (!me) return [];
  const at = (p?: TripPlace | null) => (p?.address ? "p:" + normalize(p.address) : "");
  // On acaba: en un bolo, en un altre lloc o (la tornada) a casa de cadascú.
  const end = (t: Trip) => (t.toConcertId ? "c:" + t.toConcertId : t.to?.stay ? at(t.to) : "");
  // On comença: d'on va acabar el tram d'abans o, si no n'hi ha, del bolo.
  const starts = (t: Trip) => [!t.fromConcertId || (!t.toConcertId && t.from?.custom) ? at(t.from) : "", t.fromConcertId ? "c:" + t.fromConcertId : ""].filter(Boolean);
  const used = new Set([me.id]);
  const out = [me];
  for (let t = me; out.length < 20;) {
    const p = starts(t).map((k) => free.find((o) => !used.has(o.id) && end(o) === k)).find(Boolean);
    if (!p) break;
    used.add(p.id); out.unshift(p); t = p;
  }
  for (let t = me; end(t) && out.length < 20;) {
    const k = end(t), next = free.filter((o) => !used.has(o.id) && starts(o).includes(k));
    // Dos trams seguits (a sopar i a dormir) són tots dos d'aquest bolo: primer, el que en surt.
    const n = next.find((o) => end(o) && starts(o)[0] === k) || next.find((o) => end(o)) || next.find((o) => isReturn(o));
    if (!n) break;
    used.add(n.id); out.push(n); t = n;
  }
  return out;
}

// Punt d'arribada real d'un vehicle. Les tornades desades abans que cadascun
// tingués el seu van totes al destí del viatge.
export function arrivalPoint(t: Pick<Trip, "fromConcertId" | "toConcertId" | "from" | "to"> & { transports: TripTransport[] }, x: TripTransport, concerts: TripConcert[]): TripPlace {
  if (!isReturn(t)) {
    const e = tripEnds(t, concerts), c = e.toConcert;
    if (!x.toSpot || !c) return x.to || e.to;
    if (x.toSpot === GIG_SPOT) return concertPlace(c);
    const s = (c.lloc || []).find((v) => v.id === x.toSpot);
    return s ? { name: s.name, address: s.address, city: c.city, ...(s.lat != null && s.lon != null ? { lat: s.lat, lon: s.lon } : {}) } : EMPTY_PLACE;
  }
  return x.to || (t.transports.some((v) => v.to) ? EMPTY_PLACE : t.to);
}

// Un vehicle de l'anada que no va a l'actuació, sinó a un altre lloc.
export function hasOwnGoal(x: Pick<TripTransport, "to" | "toSpot">): boolean {
  return x.toSpot ? x.toSpot !== GIG_SPOT : !!x.to;
}
// Què li falta al destí vinculat: el lloc s'ha tret del full de ruta ("spot") o
// encara no té adreça ("address").
export function goalIssue(t: Pick<Trip, "fromConcertId" | "toConcertId" | "to">, x: Pick<TripTransport, "toSpot">, concerts: TripConcert[]): "" | "spot" | "address" {
  const c = isReturn(t) || !x.toSpot || x.toSpot === GIG_SPOT ? null : findConcert(concerts, t.toConcertId);
  if (!c) return "";
  const s = (c.lloc || []).find((v) => v.id === x.toSpot);
  return !s ? "spot" : s.address ? "" : "address";
}

// Punt de trobada real d'un vehicle.
export function meetingPoint(t: Pick<Trip, "fromConcertId" | "toConcertId" | "from" | "to">, x: TripTransport, concerts: TripConcert[]): TripPlace {
  return (!isReturn(t) && x.from) || tripEnds(t, concerts).from;
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  const hours = `${h} ${h === 1 ? "hora" : "hores"}`;
  return h ? (m ? `${hours} i ${m} min` : hours) : `${m} min`;
}

// Temps que es compta per a un trajecte: la durada aproximada més 10 minuts de
// marge per cada mitja hora començada (15 min són 25; 30, 40; una hora, 1 h 20).
// 10 minuts per cada hora de carretera, proporcional (mitja hora, 5; una hora
// i mitja, 15), de 5 en 5 i com a mínim 5.
export function timeWithMargin(minutes: number): number {
  return minutes + Math.max(5, Math.round(minutes / 6 / 5) * 5);
}

// Un dia i una hora, moguts uns minuts endavant o enrere (pot canviar de dia).
export function shiftTime(date: string, time: string, minutes: number): { date: string; time: string } | null {
  const at = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(at)) return null;
  const iso = new Date(at + minutes * 60000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

export function formatKm(t: Pick<Trip, "km" | "minutes" | "kmSource">): string {
  if (t.km == null) return "";
  const approx = t.kmSource === "aprox" ? "≈ " : "";
  // La durada sempre és aproximada: depèn del trànsit.
  return approx + t.km + " km" + (t.minutes ? " · aprox. " + formatMinutes(t.minutes) : "");
}

// Convocats a un esdeveniment: plantilla menys els que s'han tret de la
// convocatòria i els que han dit que no, més els suplents d'aquests últims.
export function concertPeople(
  band: Pick<Band, "members" | "crew">,
  c: {
    kind: string; invited: string[]; attendance: Record<string, string>;
    substitutes: Record<string, string>; convocatoriaExcluded: Record<string, boolean>;
    slots?: FormationSlot[] | null; formationAssignments?: Record<string, string> | null;
  }
): string[] {
  // A un bolo mana la formació, si n'hi ha (vegeu lib/callup).
  if (c.kind === "bolo") return calledPeople(band, c, c.slots, c.formationAssignments).map((p) => p.name);
  const out: string[] = [];
  const add = (n: string) => { if (n && !out.some((x) => normalize(x) === normalize(n))) out.push(n); };
  for (const p of bandRoster(band as Band)) {
    if (c.convocatoriaExcluded[p.name]) continue;
    if (c.invited.length && !c.invited.includes(p.name)) continue;
    if (c.attendance[p.name] === "no") { add((c.substitutes[p.name] || "").trim()); continue; }
    add(p.name);
  }
  return out;
}

// Qui fa el viatge: els convocats als esdeveniments dels dos extrems, o tot
// el grup si el viatge no en toca cap.
export function tripPeople(t: Pick<Trip, "fromConcertId" | "toConcertId">, concerts: TripConcert[], everyone: string[]): string[] {
  const ends = [findConcert(concerts, t.fromConcertId), findConcert(concerts, t.toConcertId)].filter(Boolean) as TripConcert[];
  if (!ends.length) return everyone;
  const out: string[] = [];
  ends.forEach((c) => c.people.forEach((n) => { if (!out.some((x) => normalize(x) === normalize(n))) out.push(n); }));
  return out;
}

// Els viatges només amb qui està convocat: qui ha quedat fora perd la plaça, el
// volant i la parada on se'l recollia. A la base de dades hi continua fins que
// es torna a desar el viatge: si torna a la convocatòria, recupera el lloc.
export function onlyCalled(trips: Trip[], concerts: TripConcert[], everyone: string[]): Trip[] {
  return trips.map((t) => {
    const people = tripPeople(t, concerts, everyone);
    const goes = (n: string) => people.some((p) => normalize(p) === normalize(n));
    const names = [...Object.keys(t.assignments), ...t.transports.flatMap((x) => [...(x.external ? [] : [x.driver]), ...(x.seating || []), ...(x.stops || []).flatMap((s) => s.people)])];
    if (!people.length || names.every((n) => !n || goes(n))) return t;
    return {
      ...t,
      assignments: Object.fromEntries(Object.entries(t.assignments).filter(([n]) => goes(n))),
      transports: t.transports.map((x) => ({
        ...x,
        driver: x.external || goes(x.driver) ? x.driver : "",
        seating: (x.seating || []).map((n) => (n && goes(n) ? n : "")),
        ...(x.stops ? { stops: x.stops.map((s) => ({ ...s, people: s.people.filter(goes) })) } : {}),
      })),
    };
  });
}

// Les dades dels viatges amb la convocatòria d'un bolo tal com es veu a la
// fitxa, que pot tenir canvis encara sense desar.
export function withCallup(data: BandTrips, concertId: string, people?: string[]): BandTrips {
  if (!people) return data;
  const concerts = data.concerts.map((c) => (c.id === concertId ? { ...c, people } : c));
  return { ...data, concerts, trips: onlyCalled(data.trips, concerts, data.people) };
}

export function assignmentOf(t: Pick<Trip, "assignments">, name: string): string {
  if (t.assignments[name]) return t.assignments[name];
  const key = Object.keys(t.assignments).find((k) => normalize(k) === normalize(name));
  return key ? t.assignments[key] : "";
}

// Qui ha de fer el viatge i encara no té vehicle (ni hi va pel seu compte).
export function withoutTransport(t: Pick<Trip, "fromConcertId" | "toConcertId" | "assignments">, concerts: TripConcert[], everyone: string[]): string[] {
  return tripPeople(t, concerts, everyone).filter((n) => !assignmentOf(t, n));
}

// Com es diu un vehicle: el nom que té o la mena, numerada si n'hi ha més d'un.
export function transportLabel(t: Pick<Trip, "transports">, x: TripTransport): string {
  const same = t.transports.filter((y) => y.mode === x.mode);
  return x.name || modeMeta(x.mode).label + (same.length > 1 ? " " + (same.indexOf(x) + 1) : "");
}

// Les places d'un vehicle: quantes n'hi ha d'ocupades, si és ple i si només hi
// queda la de qui condueix. Un tren o un avió no s'omplen mai.
export function roomIn(t: Pick<Trip, "assignments">, x: TripTransport): { taken: number; full: boolean; wheel: boolean } {
  const riders = Object.keys(t.assignments).filter((n) => t.assignments[n] === x.id);
  const taken = riders.length + (x.external && x.driver ? 1 : 0);
  if (!isOwnVehicle(x.mode) || x.seats == null) return { taken, full: false, wheel: false };
  const { seats } = seatPlan(x, riders), free = seats.some((n, i) => i > 0 && !n);
  return { taken, full: !free && !!seats[0], wheel: !free && !seats[0] };
}

// El viatge amb transport per a algú que no en tenia. Seu a la primera plaça que
// quedi; la de qui condueix, només si és l'última.
export function withAssignment<T extends Pick<Trip, "assignments" | "transports">>(t: T, name: string, value: string): T {
  const x = t.transports.find((v) => v.id === value), wheel = !!x && roomIn(t, x).wheel;
  const others = Object.entries(t.assignments).filter(([n]) => normalize(n) !== normalize(name));
  return {
    ...t, assignments: { ...Object.fromEntries(others), [name]: value },
    transports: wheel ? t.transports.map((v) => (v === x ? { ...v, driver: name, external: undefined } : v)) : t.transports,
  };
}

// Un músic veu el viatge si està publicat i el fa.
export function canSeeTrip(t: Trip, concerts: TripConcert[], everyone: string[], me: string): boolean {
  if (!t.published || !me) return false;
  const mine = assignmentOf(t, me);
  if (mine === NOT_GOING) return false;
  return !!mine || tripPeople(t, concerts, everyone).some((n) => normalize(n) === normalize(me));
}

// Dia real en què comença un esdeveniment: la data desada és la de la nit a
// la qual pertany, així que una hora de matinada cau l'endemà.
export function realDate(c: Pick<TripConcert, "date" | "time" | "exactTime">): string {
  const h = parseInt((c.exactTime || c.time || "").slice(0, 2), 10);
  return Number.isFinite(h) && h < 6 ? addDays(c.date, 1) : c.date;
}

// Quan s'ha de ser a un esdeveniment: la data i l'hora d'arribada del full de
// ruta (una arribada de matinada cau l'endemà de la data desada). Si el full no
// en té, 30 minuts abans del primer que hi ha programat (proves de so, concert...);
// "before" diu llavors de què.
export const ARRIVAL_MARGIN = 30;
export function defaultArrival(c: Pick<TripConcert, "date" | "arrival"> & Partial<Pick<TripConcert, "schedule" | "exactTime">>): { date: string; time: string; before?: TripPhase } {
  const day = (time: string) => (time < "06:00" ? addDays(c.date, 1) : c.date);
  if (c.arrival) return { date: day(c.arrival), time: c.arrival };
  const ok = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  // De matinada compta com a l'últim del dia, no com el primer.
  const key = (time: string) => (time < "06:00" ? "1" : "0") + time;
  const phases: TripPhase[] = (c.schedule || []).filter((p) => ok(p.start) && !p.noArrival);
  if (!phases.length && c.exactTime && ok(c.exactTime)) phases.push({ phase: "Concert", start: c.exactTime, end: "" });
  const first = phases.sort((a, b) => key(a.start).localeCompare(key(b.start)))[0];
  const at = first && shiftTime(day(first.start), first.start, -ARRIVAL_MARGIN);
  return at ? { ...at, before: first } : { date: c.date, time: "" };
}

// Hora d'arribada d'un viatge: la que s'hi ha posat o, si no n'hi ha cap, la
// del full de ruta de l'esdeveniment on va (sempre que s'hi arribi el mateix dia).
export function arrivalTime(t: Pick<Trip, "arriveTime" | "arriveDate" | "toConcertId">, concerts: TripConcert[]): string {
  if (t.arriveTime) return t.arriveTime;
  const c = findConcert(concerts, t.toConcertId), due = c ? defaultArrival(c) : null;
  return due && due.date === t.arriveDate ? due.time : "";
}

// Viatge d'anada que correspon a una tornada: el que porta a l'esdeveniment
// d'on se surt. Si n'hi ha més d'un, abans el de la mateixa ruta.
export function outboundOf(t: Pick<TripInput, "id" | "routeId" | "fromConcertId" | "toConcertId">, trips: Trip[]): Trip | null {
  if (!t.fromConcertId || t.toConcertId) return null;
  const all = trips.filter((o) => o.id !== t.id && o.toConcertId === t.fromConcertId && o.transports.length > 0);
  return all.find((o) => o.routeId === t.routeId) || all[0] || null;
}

// L'anada a l'inversa: els mateixos vehicles, amb les mateixes persones i
// places, de l'esdeveniment al lloc d'on havia sortit cadascun. No se'n copia res que a la
// tornada és diferent: les hores, els bitllets i el número de tren o de vol.
export function reverseTrip(out: Trip, back: TripInput, makeId: () => string): TripInput {
  const ids = new Map(out.transports.map((x) => [x.id, makeId()]));
  const transports = out.transports.map((x): TripTransport => {
    const own = isOwnVehicle(x.mode);
    return {
      ...blankTransport(ids.get(x.id)!, x.mode, back.arriveDate || back.date),
      name: own ? x.name : "", driver: x.driver, ...(x.external ? { external: true } : {}), notes: x.notes, seats: x.seats, seating: [...(x.seating || [])],
      // Si l'anada venia d'un altre esdeveniment, la tornada no hi ha de tornar.
      to: { ...((!out.fromConcertId && x.from) || (own ? back.to : EMPTY_PLACE)), custom: undefined },
      // Les parades, a l'inrevés: qui es recollia a l'anada es deixa a la tornada.
      ...(own && x.stops?.length ? { stops: [...x.stops].reverse().map((st) => ({ ...st, id: st.id + "r", people: [...st.people] })) } : {}),
    };
  });
  return {
    ...back, transports,
    // Se surt del lloc on va deixar l'anada, que pot no ser el de la fitxa.
    ...(out.to.custom ? { from: out.to } : {}),
    assignments: Object.fromEntries(Object.entries(out.assignments).map(([n, v]) => [n, ids.get(v) || v])),
  };
}

// Coses a revisar d'un viatge (es calculen sempre amb les dades actuals, per
// enxampar un bolo que ha canviat de lloc, de dia o d'estat). Qui no té
// transport surt a part (withoutTransport).
export function tripWarnings(t: Trip, concerts: TripConcert[], everyone: string[], allTrips: Trip[] = []): string[] {
  const out: string[] = [];
  const e = tripEnds(t, concerts);
  for (const c of [e.fromConcert, e.toConcert]) {
    if (c && c.status === "cancel·lat") out.push(`L'esdeveniment de ${concertShortName(c)} està cancel·lat.`);
  }
  const leaves = t.transports.length ? t.transports.map((x) => x.departDate) : [t.date];
  if (e.toConcert && leaves.some((d) => d > realDate(e.toConcert!))) out.push(`El viatge surt després de l'esdeveniment de ${e.toLabel}.`);
  if (e.fromConcert && leaves.some((d) => d < e.fromConcert!.date)) out.push(`El viatge surt abans de l'esdeveniment de ${e.fromLabel}.`);
  else if (e.fromConcert?.exactTime && t.transports.some((x) => x.departTime && `${x.departDate} ${x.departTime}` < `${realDate(e.fromConcert!)} ${e.fromConcert!.exactTime}`)) {
    out.push(`El viatge surt abans de ${e.fromConcert.hour === e.fromConcert.exactTime ? "l'hora de l'esdeveniment" : `«${mainPhaseName(e.fromConcert.kind)}»`} (${e.fromConcert.exactTime}). Si és de matinada, el dia és l'endemà.`);
  }
  if (e.toConcert) {
    const c = e.toConcert;
    const latest = [t.arriveTime, ...t.transports.map((x) => x.arriveTime)].filter(Boolean).sort().pop();
    const at = latest ? `${t.arriveDate} ${latest}` : "";
    const due = defaultArrival(c);
    if (at && c.hour && at > `${realDate({ ...c, exactTime: c.hour })} ${c.hour}`) out.push(`S'arriba més tard de l'hora de l'esdeveniment (${c.hour}).`);
    else if (at && c.arrival && at > `${due.date} ${due.time}`) out.push(`S'arriba més tard de l'hora d'arribada del full de ruta (${due.time}).`);
  }
  const arrive = arrivalTime(t, concerts);
  for (const x of t.transports) {
    const from = meetingPoint(t, x, concerts), label = modeMeta(x.mode).label + (x.name ? ` (${x.name})` : "");
    if (arrive && x.departTime && `${x.departDate} ${x.departTime}` > `${t.arriveDate} ${arrive}`) out.push(`${label}: surt després de l'hora d'arribada (${arrive}).`);
    const to = arrivalPoint(t, x, concerts);
    if (!from.name && !placeQuery(from)) out.push(`${label}: falta el punt de trobada.`);
    else if (isReturn(t) && !to.name && !placeQuery(to)) out.push(`${label}: falta el punt d'arribada.`);
    const issue = goalIssue(t, x, concerts);
    if (issue) out.push(issue === "spot" ? `${label}: destí per definir.` : `${label}: falta l'adreça del destí (${to.name}).`);
  }

  for (const x of t.transports) {
    // La plaça de qui condueix sempre és seva, encara que no se sàpiga qui és.
    const left = isOwnVehicle(x.mode) ? seatPlan(x, Object.keys(t.assignments).filter((n) => t.assignments[n] === x.id)).left.length : 0;
    if (left) out.push(`${modeMeta(x.mode).label}${x.name ? ` (${x.name})` : ""}: ${left === 1 ? "hi ha 1 persona" : `hi ha ${left} persones`} de més (${x.seats} places, amb qui condueix).`);
  }

  const people = tripPeople(t, concerts, everyone);
  const gone = Object.keys(t.assignments).filter((n) => t.assignments[n] !== NOT_GOING && !people.some((p) => normalize(p) === normalize(n)));
  if (gone.length) out.push(`Ja no ${gone.length === 1 ? "està convocat" : "estan convocats"}: ${gone.join(", ")}.`);

  // Anar a dormir, o cap al bolo següent, no és una altra tornada. Els cotxes que
  // proposa la gent poden tenir el seu viatge a part.
  const proposed = (o: Trip) => o.transports.length > 0 && o.transports.every((x) => x.proposedBy);
  const twin = !proposed(t) && allTrips.some((o) => o.id !== t.id && !proposed(o) && (
    (isReturn(t) && isReturn(o) && o.fromConcertId === t.fromConcertId) || (t.toConcertId && o.toConcertId === t.toConcertId)));
  if (twin) out.push("Hi ha més d'un viatge d'anada o de tornada per al mateix esdeveniment.");
  return out;
}

// Sense hora de sortida, dins del mateix dia: primer les anades, després els
// viatges entre esdeveniments i al final les tornades.
function departKey(t: Trip): string {
  return t.departTime || (!t.fromConcertId ? "10:00" : t.toConcertId ? "15:00" : "23:59");
}
export function compareTrips(a: Trip, b: Trip): number {
  return a.date.localeCompare(b.date) || departKey(a).localeCompare(departKey(b)) || a.id.localeCompare(b.id);
}

export function compareConcerts(a: TripConcert, b: TripConcert): number {
  return realDate(a).localeCompare(realDate(b)) || (a.exactTime || a.time || "").localeCompare(b.exactTime || b.time || "");
}

// ---- Rutes i gires ----

export const ROUTE_MAX_DAYS = 7;  // una ruta dura menys d'una setmana
const ROUTE_MAX_GAP_DAYS = 2;     // dins d'una gira, més dies sense bolo tallen la ruta

export type TripLevel = "viatge" | "ruta" | "gira";
export const LEVEL_LABELS: Record<TripLevel, string> = { viatge: "Viatge", ruta: "Ruta", gira: "Gira" };

export function levelFor(concerts: TripConcert[]): TripLevel {
  if (concerts.length <= 1) return "viatge";
  const s = [...concerts].sort(compareConcerts);
  return daysBetween(realDate(s[0]), realDate(s[s.length - 1])) < ROUTE_MAX_DAYS ? "ruta" : "gira";
}

// Reparteix els bolos en rutes. Si tots caben en menys d'una setmana n'hi ha
// prou amb una; si no, es talla quan hi ha més de dos dies entre bolos o quan
// la ruta arribaria a la setmana.
export function splitIntoRoutes(concerts: TripConcert[]): TripConcert[][] {
  const s = [...concerts].sort(compareConcerts);
  if (!s.length) return [];
  if (levelFor(s) !== "gira") return [s];
  const out: TripConcert[][] = [[s[0]]];
  for (const c of s.slice(1)) {
    const cur = out[out.length - 1];
    const gap = daysBetween(realDate(cur[cur.length - 1]), realDate(c));
    const span = daysBetween(realDate(cur[0]), realDate(c));
    if (gap > ROUTE_MAX_GAP_DAYS || span >= ROUTE_MAX_DAYS) out.push([c]);
    else cur.push(c);
  }
  return out;
}

export function routeName(concerts: TripConcert[]): string {
  const names: string[] = [];
  concerts.forEach((c) => { const n = concertShortName(c); if (!names.includes(n)) names.push(n); });
  return names.length > 3 ? `${names[0]} – ${names[names.length - 1]}` : names.join(" – ");
}

export type Leg = { date: string; from: TripConcert | null; to: TripConcert | null };

// Trams d'una ruta: base → bolo 1 → bolo 2 → … → base.
export function buildLegs(concerts: TripConcert[]): Leg[] {
  const s = [...concerts].sort(compareConcerts);
  if (!s.length) return [];
  const legs: Leg[] = [];
  let prev: TripConcert | null = null;
  // S'hi va el dia de la data (encara que es toqui de matinada); se'n torna
  // quan s'ha acabat de veritat.
  for (const c of s) {
    const leave: string = prev ? realDate(prev) : c.date;
    legs.push({ date: leave > c.date ? leave : c.date, from: prev, to: c });
    prev = c;
  }
  legs.push({ date: realDate(s[s.length - 1]), from: s[s.length - 1], to: null });
  return legs;
}

// Esdeveniments que toca un conjunt de viatges, per ordre.
export function concertsOfTrips(trips: Trip[], concerts: TripConcert[]): TripConcert[] {
  const ids = new Set<string>();
  trips.forEach((t) => { if (t.fromConcertId) ids.add(t.fromConcertId); if (t.toConcertId) ids.add(t.toConcertId); });
  return concerts.filter((c) => ids.has(c.id)).sort(compareConcerts);
}

// ---- Validació de l'entrada ----

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : "");
const isoDate = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const posInt = (v: unknown, max: number) => {
  const n = Math.round(Number(v));
  return v === null || v === "" || v === undefined || !Number.isFinite(n) || n < 0 || n > max ? null : n;
};

export function cleanPlace(p: unknown): TripPlace {
  const o = (p && typeof p === "object" ? p : {}) as Partial<TripPlace>;
  const ok = typeof o.lat === "number" && typeof o.lon === "number" && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180;
  return {
    name: str(o.name), address: str(o.address, 300), city: str(o.city),
    ...(ok ? { lat: o.lat, lon: o.lon } : {}), ...(o.custom === true ? { custom: true } : {}), ...(o.stay === true ? { stay: true } : {}),
    ...(GOALS.includes(o.goal as PlaceGoal) ? { goal: o.goal } : {}),
  };
}

export function cleanTransports(v: unknown, date: string): TripTransport[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: TripTransport[] = [];
  for (const x of v.slice(0, 30)) {
    const id = str(x?.id, 40);
    if (!id || id === ON_OWN || id === NOT_GOING || seen.has(id)) continue;
    seen.add(id);
    const own = isOwnVehicle(String(x.mode)), km = own ? posInt(x.km, 100000) : null;
    out.push({
      id, mode: modeMeta(str(x.mode)).mode, name: str(x.name), driver: own ? str(x.driver) : "",
      ...(own && x.external === true && str(x.driver) ? { external: true } : {}),
      ...(x.from ? { from: { ...cleanPlace(x.from), custom: undefined } } : {}),
      ...(x.to ? { to: { ...cleanPlace(x.to), custom: undefined } } : {}),
      ...(str(x.toSpot, 60) ? { toSpot: str(x.toSpot, 60) } : {}),
      departDate: isoDate(x.departDate) || date, departTime: hhmm(x.departTime), arriveTime: own ? "" : hhmm(x.arriveTime),
      seats: own ? posInt(x.seats, MAX_SEATS) || null : null,
      seating: own && Array.isArray(x.seating) ? x.seating.slice(0, MAX_SEATS).map((n: unknown) => str(n)) : [],
      km, minutes: km == null ? null : posInt(x.minutes, 100000),
      kmSource: km == null ? "" : x.kmSource === "ruta" ? "ruta" : "aprox", kmKey: km == null ? "" : str(x.kmKey, 1500),
      tickets: hasTickets(String(x.mode)) && Array.isArray(x.tickets)
        ? x.tickets.slice(0, 60).map((k: TripTicket) => ({ id: str(k?.id, 60), name: str(k?.name) })).filter((k: TripTicket) => k.id) : [],
      notes: str(x.notes, 1000),
      ...(own && Array.isArray(x.stops) && x.stops.length ? { stops: cleanStops(x.stops) } : {}),
      ...(km != null && Array.isArray(x.legs) && x.legs.length ? { legs: x.legs.slice(0, 21).map((n: unknown) => posInt(n, 100000) ?? 0) } : {}),
      ...(str(x.proposedBy) ? { proposedBy: str(x.proposedBy), ...(x.confirmed === true ? { confirmed: true } : {}) } : {}),
      ...(str(x.pair, 40) ? { pair: str(x.pair, 40) } : {}),
    });
  }
  return out;
}

function cleanStops(v: unknown[]): TripStop[] {
  return v.slice(0, 20).map((s) => {
    const o = (s && typeof s === "object" ? s : {}) as Partial<TripStop>;
    const kind: StopKind = o.kind === "pickup" ? "pickup" : "rest";
    return {
      id: str(o.id, 40) || "s" + Math.random().toString(36).slice(2, 10), kind, place: { ...cleanPlace(o.place), custom: undefined },
      minutes: kind === "rest" ? Math.min(posInt(o.minutes, 600) ?? REST_MINUTES, 600) : 0,
      people: kind === "pickup" && Array.isArray(o.people) ? o.people.slice(0, MAX_SEATS).map((n) => str(n)).filter(Boolean) : [],
    };
  });
}

// Descarta assignacions a transports que ja no existeixen.
export function cleanAssignments(v: unknown, transports: TripTransport[]): Record<string, string> {
  const valid = new Set([ON_OWN, NOT_GOING, ...transports.map((t) => t.id)]);
  const out: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [name, to] of Object.entries(v as Record<string, unknown>).slice(0, 300)) {
      const n = str(name);
      if (n && typeof to === "string" && valid.has(to)) out[n] = to;
    }
  }
  return out;
}

export function cleanTripFields(d: TripInput) {
  const arriveDate = isoDate(d.arriveDate) || isoDate(d.date);
  const back = isReturn(d);
  // En una tornada, cada vehicle té el seu punt d'arribada; a l'anada, d'on surt
  // i, si no va a l'actuació, on va (un lloc del full de ruta o una altra adreça).
  const transports = cleanTransports(d.transports, isoDate(d.date) || arriveDate).map(({ from, to, toSpot, ...x }): TripTransport =>
    (back ? { ...x, to: to || { ...cleanPlace(d.to), custom: undefined } }
      : { ...x, ...(from ? { from } : {}), ...(d.toConcertId && toSpot ? { toSpot } : d.toConcertId && to && (to.name || to.address) ? { to } : {}) }));
  // D'una tornada no se'n diu l'hora d'arribada: cada vehicle té la seva.
  const last = back ? transports.map((x) => x.departDate).sort().pop() : "";
  return {
    arriveDate: last || (back && isoDate(d.date)) || arriveDate, arriveTime: back ? "" : hhmm(d.arriveTime), from: cleanPlace(d.from), to: cleanPlace(d.to),
    transports, assignments: cleanAssignments(d.assignments, transports),
    notes: str(d.notes, 4000), published: !!d.published,
  };
}

// Resum del viatge a partir dels vehicles: la primera sortida, i el punt de
// trobada i els km del primer que en té.
export function tripSummary(transports: TripTransport[], arriveDate: string) {
  const first = [...transports].sort((a, b) => a.departDate.localeCompare(b.departDate) || (a.departTime || "99").localeCompare(b.departTime || "99"))[0];
  const road = transports.find((x) => x.km != null);
  return {
    date: first?.departDate || arriveDate, departTime: first?.departTime || "",
    to: transports.find((x) => x.to && isVerified(x.to))?.to || transports.find((x) => x.to)?.to || EMPTY_PLACE,
    from: transports.find((x) => x.from && isVerified(x.from))?.from || transports.find((x) => x.from)?.from || EMPTY_PLACE,
    km: road?.km ?? null, minutes: road?.minutes ?? null, kmSource: road?.kmSource || ("" as KmSource), kmKey: road?.kmKey || "",
  };
}
