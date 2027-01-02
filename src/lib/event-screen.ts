import type { IconName } from "@/components/Icon";
import type { PlaceIcon } from "@/components/PlaceDot";
import type { Band, Concert, Formation } from "./types";
import type { BackupRequest } from "./group-data";
import type { BandTrips, TripPlace } from "./trips";
import type { ExpensePayer } from "./finance";
import type { PayoutSummary } from "./payouts";
import type { RiderApproval } from "./material-types";
import { excludedNames } from "./callup";
import { bandRoster } from "./roster";
import { hotelRow, hotelThere } from "./hospitality";
import { dietesIndex, mealOf, shownMeals } from "./meals";
import { mapsHrefFor } from "./nav-app";
import { placeLabel, placeQuery } from "./trips";
import { MONTH_FULL, formatDateFull, isConcertOver, today } from "./format";
import {
  dayPending, formatPhoneDisplay, gigSpot, isPlaceItem, llocColor, llocIcon, llocItemMapsHref, llocKind, normalizeRouteSheet, venuePointOf, 
  type HospitalitatItem, type LlocColor, type RouteSheet,
} from "./route-sheet";
import { normalize } from "./text";
import { isTime } from "./wheel";
import { paths, slug } from "./paths";
import { liveSchedule } from "./event-hour";

// Els estats d'un esdeveniment, en l'ordre en què es trien.
export const EVENT_STATUSES = ["pendent", "reservat", "confirmat", "cancel·lat"] as const;

// La pantalla per consultar un esdeveniment (components/event). Aquí hi ha la
// lògica que no pinta res: quines pestanyes té cada tipus, els horaris com a
// moments del dia, els llocs per anar-hi i el que s'ensenya a Informació.

// El que la pantalla necessita, ja retallat al servidor segons qui mira
// (event-data.ts): res del que no pugui veure no arriba al navegador.
export type EventData = {
  concert: Concert; band: Band | null;
  navApp: string; today: string;
  me: string; // el seu nom al grup; buit si no en forma part
  who: string; // el seu compte: el que hi ha desat en un aparell només és per a qui ho va obrir
  can: { form: boolean; admin: boolean; events: boolean; finances: boolean; setlists: boolean; riders: boolean; members: boolean; contacts: boolean };
  formations: Formation[]; photos: Record<string, string>; linked: string[];
  unavail: Record<string, string>; // dies marcats com a no disponibles: només per a qui en porta el formulari
  requests: BackupRequest[];
  riders: { id: string; name: string; token: string }[]; riderAnswer: RiderApproval["status"] | "";
  setlist: { id: string; name: string; cover?: string; songs: string[]; token: string } | null; setlists: { id: string; name: string }[];
  shareLink: { id: string; code: string } | null;
  trips: BandTrips | null; // els viatges que pot veure, amb qui hi està convocat
  starts: TripPlace[]; // punts de sortida per triar: llocs d'assaig i els seus; mai la casa de ningú més
  money: PayoutSummary | null; mine: number | null; // tot el repartiment, o només la seva part
  expenses: EventExpense[]; cents: boolean; // les despeses, una per una (només amb el repartiment sencer), i si poden dur cèntims
  claims: ExpenseClaim[] | null; // «He pagat jo»: totes, o només les seves. null: encara no està disponible
};
export type EventExpense = { id: string; title: string; notes: string; amount: number; payer: ExpensePayer; third: string; removable: boolean };
export type ExpenseClaim = { id: string; member: string; title: string; amount: number; mine: boolean; status: "pendent" | "acceptada" | "rebutjada" | "treta" };

export type EventTab = "ubicacions" | "informacio" | "convocatoria" | "balanc";
export const EVENT_TABS: Record<EventTab, { label: string; icon: IconName }> = {
  informacio: { label: "Informació", icon: "info" },
  ubicacions: { label: "Ubicacions", icon: "pin" },
  convocatoria: { label: "Convocatòria", icon: "users" },
  balanc: { label: "Balanç", icon: "euro" },
};
// Els diners són dels bolos.
export function eventTabs(kind = "bolo"): EventTab[] {
  return kind === "bolo" ? ["informacio", "ubicacions", "convocatoria", "balanc"]
    : ["informacio", "ubicacions", "convocatoria"];
}

// Els mateixos noms i colors que KIND_META (lib/event-kind.ts), amb el fons una mica més fluix.
const kindOf = (label: string, chroma: number, hue: number) => ({ label, color: `oklch(var(--tag-l) ${chroma} ${hue})`, soft: `oklch(0.7 ${chroma} ${hue} / 0.16)` });
export const KINDS: Record<string, { label: string; color: string; soft: string }> = {
  bolo: kindOf("Bolo", 0.16, 290), assaig: kindOf("Assaig", 0.15, 155), reunio: kindOf("Reunió", 0.14, 70), altre: kindOf("Altre", 0.12, 230), premsa: kindOf("Premsa", 0.16, 10),
};
// Per comptar-los: «1 assaig», «3 assajos».
export const KIND_COUNT: Record<string, [string, string]> = {
  bolo: ["bolo", "bolos"], assaig: ["assaig", "assajos"], reunio: ["reunió", "reunions"], premsa: ["premsa", "premsa"], altre: ["altre", "altres"],
};
export const kindOfEvent = (c: { kind?: string }) => (c.kind && KINDS[c.kind] ? c.kind : "bolo");
export const kindLabel = (kind = "bolo") => KINDS[kind]?.label || "";

// El títol i el que va a sota. Sense títol, la població.
export const townOf = (city?: string) => (city || "").split(",")[0].trim();
export function eventTitle(c: Pick<Concert, "festaEntitat" | "city" | "venue"> & { kind?: string }): { title: string; where: string } {
  const own = (c.festaEntitat || "").trim(), town = townOf(c.city), venue = (c.venue || "").trim();
  const title = own || town || venue || kindLabel(c.kind) || "Esdeveniment";
  const where = [venue, town].filter((x, i, all) => x && normalize(x) !== normalize(title) && all.findIndex((y) => normalize(y) === normalize(x)) === i).join(", ");
  return { title, where };
}

// La capçalera: la població, en gran; el títol, a sota. Sense població, el títol puja; sense títol, el lloc.
export function eventHead(c: Parameters<typeof eventTitle>[0]): { town: string; title: string } {
  const { title, where } = eventTitle(c), town = townOf(c.city) || title, own = (c.festaEntitat || "").trim() || where || kindLabel(c.kind) || "";
  return { town, title: normalize(own) === normalize(town) ? "" : own };
}

// Al Calendari, igual però sense el lloc: si no té títol, a sota diu què és.
export function eventLines(c: Parameters<typeof eventTitle>[0]): { town: string; title: string } {
  const own = (c.festaEntitat || "").trim(), kind = kindLabel(kindOfEvent(c)), town = townOf(c.city) || eventTitle(c).title;
  return { town, title: [own, kind].find((x) => x && normalize(x) !== normalize(town)) || "" };
}

// El mateix nom en una sola línia: «Vic · Festa Major».
export const eventName = (c: Parameters<typeof eventTitle>[0]) => { const { town, title } = eventHead(c); return [town, title].filter(Boolean).join(" · "); };

/** La seva adreça: el títol, la població i el dia, sense repetir res («/esdeveniments/festa-major-vic-13-febrer-2027-mjx3k9p2»).
 *  Res més no hi ha de sortir mai: una adreça s'envia, i queda escrita a l'historial. «at»: una pestanya, o el formulari. */
export function eventPath(c: { id: string; festaEntitat?: string; city?: string; kind?: string; date?: string; dayPending?: boolean; routeSheet?: unknown }, at: EventTab | "editar" = "informacio"): string {
  const town = townOf(c.city), [y, m, d] = (c.dayPending ?? dayPending(c)) ? [] : (c.date || "").split("-"), month = MONTH_FULL[Number(m) - 1];
  let name = slug(c.festaEntitat || "") || (kindOfEvent(c) === "bolo" && town ? "" : slug(kindLabel(kindOfEvent(c))));
  const has = (x: string) => `-${name}-`.includes(`-${slug(x)}-`), add = (x: string) => { if (x && !has(x)) name += "-" + slug(x); };
  add(town);
  if (month) { const day = String(Number(d)); if (!has(day) || !has(month)) name += `-${day}-${month}`; add(y); }
  return paths.event(c.id, name, at === "informacio" ? "" : at);
}

// Qui no hi està convocat: als bolos, segons la formació i a qui s'ha tret; a la
// resta, també qui no és dels convidats, si se n'han triat.
export function outOfCallup(c: Pick<Concert, "kind" | "invited" | "convocatoriaExcluded" | "formationAssignments">, band: Band | null, slots?: Formation["slots"]): Record<string, boolean> {
  const out = excludedNames(band, c.convocatoriaExcluded, slots, c.formationAssignments);
  if ((c.kind || "bolo") !== "bolo" && c.invited?.length) bandRoster({ members: band?.members || [], crew: band?.crew || [] }).forEach((p) => { if (!c.invited!.some((n) => normalize(n) === normalize(p.name))) out[p.name] = true; });
  return out;
}

// Si algú del grup hi està convocat: «Hi vas?» surt quan això és cert.
export const isCalledTo = (c: Parameters<typeof outOfCallup>[0], band: Band | null, me: string, slots?: Formation["slots"]) => !!me && !outOfCallup(c, band, slots)[me];

// Els esdeveniments que venen on algú està convocat i encara no ha respost, del més proper al més llunyà.
export function waitingFor(concerts: Concert[], band: Band | null, me: string, formations: Formation[] = []): Concert[] {
  if (!me) return [];
  return concerts
    .filter((c) => c.status !== "cancel·lat" && !["yes", "no"].includes((c.attendance || {})[me]) && !isConcertOver(c.date, c.time) && isCalledTo(c, band, me, formations.find((f) => f.id === c.formationId)?.slots))
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

export const sheetOf = (c: Concert): RouteSheet => normalizeRouteSheet(c.routeSheet as RouteSheet | null, c);

// ---- Els horaris, com a moments del dia ----

// La data desada és la de la nit a la qual pertany: una hora de matinada cau
// l'endemà. En mil·lisegons, amb el rellotge de qui mira: només al navegador.
export function momentAt(date: string, time: string): number {
  const [y, m, d] = date.split("-").map(Number), [h, min] = time.split(":").map(Number);
  return new Date(y, m - 1, d + (h < 6 ? 1 : 0), h, min || 0).getTime();
}

export type Moment = { name: string; time: string; end: string; hl: boolean; notes: string; at: number; until: number; from?: TripPlace }; // from: d'on surt, si és un viatge

export function eventMoments(c: Concert): Moment[] {
  const kind = c.kind || "bolo", rs = kind === "bolo" || c.routeSheet ? sheetOf(c).schedule : [];
  const phases = liveSchedule(rs, c).filter((p) => isTime(p.start) && (p.phase || "").trim());
  return phases.map((p) => {
    const time = p.start.slice(0, 5), end = isTime(p.end) ? p.end.slice(0, 5) : "", at = momentAt(c.date, time);
    let until = end ? momentAt(c.date, end) : 0;
    if (until && until < at) until += 86400000;
    return { name: p.phase.trim(), time, end, hl: !!p.highlight, notes: (p.notes || "").trim(), at, until };
  }).sort((a, b) => a.at - b.at);
}

// La fase que hi ha ara i la que ve, mentre l'esdeveniment és en curs (now-playing.ts).
export function nowAndNext(gig: { phases: Moment[]; from: number; to: number } | null, now: number): { cur: number; next: number; live: boolean } {
  if (!gig || now < gig.from || now >= gig.to) return { cur: -1, next: -1, live: false };
  const list = gig.phases;
  let cur = -1;
  list.forEach((p, i) => { if (p.at <= now) cur = i; });
  // L'última fase s'acaba a la seva hora de fi, si en té.
  if (cur === list.length - 1 && cur >= 0 && list[cur].until && list[cur].until <= now) cur = list.length;
  return { cur, next: list.findIndex((p) => p.at > now), live: true };
}

// El que s'ensenya a dalt: la fase que s'està fent («on») i quant li queda o, abans de la
// primera i entre dues, la que ve i quant falta. Un viatge és una fase com les altres.
export type Coming = {
  phase: Moment; on: boolean;
  then?: Moment; // la que ve després de la que s'ensenya
  left: number; // el que falta, en mil·lisegons; 0 si no se sap quan s'acaba
  since: number; // el que fa que ha començat, si no se sap quan s'acaba
  toNext: boolean; // no se sap quan s'acaba, però sí quan comença la següent: es compta fins allà
  pct: number; // la part que ja ha passat, de 0 a 100
  soon: boolean; // falten 15 minuts o menys
};
export function comingUp(gig: { phases: Moment[]; from: number; to: number } | null, now: number): Coming | null {
  const { cur, next, live } = nowAndNext(gig, now), list = gig?.phases || [], n = list[next];
  if (!live || !gig) return null;
  // Si l'última que ha començat ja s'ha acabat, encara en pot durar una d'abans.
  const last = list[cur], at = last && (!last.until || last.until > now) ? last : list.filter((p) => p.at <= now && p.until > now).pop();
  if (!at && !n) return null;
  const phase = at || n!, end = at ? at.until || n?.at || 0 : n!.at;
  const start = at ? at.at : Math.max(gig.from, ...list.filter((p) => p.at <= now).map((p) => p.until || p.at));
  const left = end ? end - now : 0;
  return {
    phase, on: !!at, then: at ? n : list[next + 1], left, since: end ? 0 : now - phase.at, toNext: !!at && !at.until && !!n,
    pct: end > start ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : 0, soon: !!end && left <= 15 * 60000,
  };
}
// «Proves de so» → «proves de so», però «DJ» es queda com és.
const lowerFirst = (s: string) => (/^\p{Lu}\p{Lu}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** «Queden 40 min per acabar», en tres trossos: al mig, el temps, que va ressaltat. */
export function comingParts(c: Coming): [string, string, string] {
  if (!c.left) return c.since < 60000 ? ["Acaba de començar", "", ""] : ["Fa", untilText(c.since), "que ha començat"];
  const time = untilText(c.left);
  if (c.toNext) return ["D'aquí a", time + ",", lowerFirst(c.then!.name)];
  const one = /^1 (h|min)/.test(time), trip = !!c.phase.from;
  return c.on ? [one ? "Queda" : "Queden", time, trip ? "per arribar" : "per acabar"] : [one ? "Falta" : "Falten", time, trip ? "per sortir" : "per començar"];
}
export const comingLine = (c: Coming) => comingParts(c).filter(Boolean).join(" ");

export function untilText(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000)), h = Math.floor(min / 60), rest = min % 60;
  return h ? `${h} h${rest ? ` ${rest} min` : ""}` : `${rest} min`;
}

// ---- Els llocs ----

export type EventPlace = { id: string; icon?: PlaceIcon; color?: LlocColor; label: string; name: string; address: string; href: string; tel?: string };

const isLink = (v?: string) => /^https?:\/\//i.test((v || "").trim());
export function gigPlace(c: Concert, navApp?: string): EventPlace {
  const kind = c.kind || "bolo", town = townOf(c.city), venue = (c.venue || "").trim(), address = (c.address || "").trim();
  const query = [venue, address, c.city].filter(Boolean).join(", ");
  const full = [address, town && !normalize(address).includes(normalize(town)) ? town : ""].filter(Boolean).join(", ");
  const own = gigSpot(sheetOf(c).lloc);
  return {
    id: "actuacio", icon: own.icon, color: own.color, label: own.name || (kind === "bolo" ? "Actuació" : kindLabel(kind) || "Lloc"), name: venue || town, address: venue || address ? full : "",
    href: query ? mapsHrefFor(navApp, query, venuePointOf(c)) : "",
  };
}

export const hotelOf = (rs: RouteSheet): HospitalitatItem | undefined => {
  const h = hotelRow(rs);
  return hotelThere(h) ? h : undefined;
};
function hotelHref(h: HospitalitatItem, navApp?: string): string {
  const at = (h.location || "").trim();
  return !at ? "" : isLink(at) ? at : mapsHrefFor(navApp, at, h);
}

// Tots els llocs de l'esdeveniment amb un enllaç per anar-hi, amb l'app de
// mapes de cadascú: l'actuació, els del full de ruta, on es menja i on es dorm.
export function eventPlaces(c: Concert, navApp?: string): EventPlace[] {
  const rs = sheetOf(c), out: EventPlace[] = [], gig = gigPlace(c, navApp);
  if (gig.href) out.push(gig);
  rs.lloc.filter(isPlaceItem).forEach((it, i) => {
    const href = llocItemMapsHref(it, navApp), address = (it.address || "").trim() || (isLink(it.value) ? "" : (it.value || "").trim());
    if (href) out.push({ id: it.id || "lloc" + i, icon: llocIcon(it), color: llocColor(it), label: (it.label || "").trim() || "Lloc", name: "", address, href });
  });
  shownMeals(rs, navApp).forEach((m) => { if (m.href) out.push({ id: m.id, icon: "meal", label: m.name, name: isLink(m.value) ? "" : m.value, address: "", href: m.href }); });
  const hotel = hotelOf(rs), at = hotel && hotelHref(hotel, navApp);
  if (hotel && at) out.push({ id: "hotel", icon: "hotel", label: "Allotjament", name: (hotel.value || "").trim(), address: isLink(hotel.location) ? "" : (hotel.location || "").trim(), href: at });
  return out;
}

// On és cada fase: els àpats, al restaurant; arribar i muntar, a la descàrrega
// si n'hi ha; la resta, a l'actuació.
export function placeForPhase(name: string, places: EventPlace[]): EventPlace | undefined {
  const meal = mealOf(name), key = normalize(name).trim();
  if (meal) return places.find((p) => p.icon === "meal" && mealOf(p.label) === meal);
  const gig = places.find((p) => p.id === "actuacio");
  if (/^(arribada|descarrega|muntatge|desmuntatge|carrega)/.test(key)) return places.find((p) => llocKind(p.label) === "descarrega") || gig;
  if (/^(check|hotel|allotjament)/.test(key)) return places.find((p) => p.id === "hotel") || gig;
  return gig;
}

// On s'ha d'anar per al que s'ensenya a dalt: un viatge, al lloc d'on surt; la resta, on es fa.
export function placeOfPhase(p: Moment, places: EventPlace[], navApp?: string): { name: string; href: string } | undefined {
  if (p.from) return { name: placeLabel(p.from), href: placeQuery(p.from) ? mapsHrefFor(navApp, placeQuery(p.from), p.from) : "" };
  const at = placeForPhase(p.name, places);
  return at && { name: at.name || at.label, href: at.href };
}

// ---- Informació ----

export type PhoneLinks = { shown: string; tel: string; wa: string };
export function phoneLinks(phone?: string): PhoneLinks | null {
  const digits = (phone || "").replace(/[^\d+]/g, "");
  if (digits.replace("+", "").length < 6) return null;
  return { shown: formatPhoneDisplay(phone), tel: "tel:" + digits, wa: "https://wa.me/" + (digits.startsWith("+") ? digits.slice(1) : digits.startsWith("00") ? digits.slice(2) : "34" + digits) };
}

export type InfoRow = { label: string; value: string };
export type EventInfo = {
  announce: { ok: boolean; text: string; sub: string } | null;
  ticket: "gratuit" | "pagament" | "";
  tech: InfoRow[];
  counter: { status: "aprovat" | "no-rebut" | "esperant-canvis" | ""; notes: string; file: { url: string; name: string } | null } | null;
  meals: { id: string; name: string; time: string; value: string; href: string }[];
  care: InfoRow[]; // càtering, camerino...
  hotel: { name: string; address: string; href: string; phone: PhoneLinks | null; facts: InfoRow[] } | null;
  contacts: { name: string; role: string; phone: PhoneLinks | null }[];
  notes: string;
};

export function eventInfo(c: Concert, navApp?: string, day = today()): EventInfo {
  const rs = sheetOf(c), text = (v?: string) => (v || "").trim();
  // Un sí o un no també diu alguna cosa, encara que no hi hagi cap detall.
  const said = (it: { value: string; included?: boolean }) => text(it.value) || (it.included === true ? "Sí" : it.included === false ? "No" : "");
  const after = text(c.announceAfter), open = c.canAnnounce === "yes" || (c.canAnnounce === "no" && !!after && after <= day);
  const counterRow = rs.tecnic.find((t) => normalize(t.label).replace(/[\s-]/g, "") === "contrarider");
  const dietes = rs.hospitalitat[dietesIndex(rs.hospitalitat)], h = hotelOf(rs);
  return {
    announce: !c.canAnnounce ? null : {
      ok: open, text: open ? "Ja es pot anunciar" : after ? "Encara no es pot anunciar" : "No es pot anunciar",
      sub: after && c.canAnnounce === "no" ? `${open ? "Des" : "A partir"} del ${formatDateFull(after).toLowerCase()}` : "",
    },
    ticket: c.ticketType,
    tech: rs.tecnic.filter((t) => t !== counterRow).map((t) => ({ label: text(t.label), value: said(t) })).filter((t) => t.label && t.value),
    counter: counterRow && (counterRow.status || text(counterRow.value) || counterRow.counterFileUrl)
      ? { status: counterRow.status || "", notes: text(counterRow.value), file: counterRow.counterFileUrl ? { url: counterRow.counterFileUrl, name: counterRow.counterFileName || "Contrarider" } : null } : null,
    meals: shownMeals(rs, navApp),
    care: rs.hospitalitat.filter((x) => !["allotjament", "hotel"].includes(text(x.label).toLowerCase())).map((x) => ({ label: text(x.label), value: x === dietes ? text(x.value) : said(x) })).filter((x) => x.label && x.value),
    hotel: h ? {
      name: text(h.value) || "Allotjament", address: isLink(h.location) ? "" : text(h.location), href: hotelHref(h, navApp), phone: phoneLinks(h.phone),
      facts: [
        { label: "Entrada", value: text(h.checkIn) },
        { label: "Esmorzar", value: h.breakfastAvailable === false ? "No" : text(h.breakfastTime) || (h.breakfastAvailable ? "Sí" : "") },
        { label: "Sortida", value: text(h.checkOut) },
        { label: "Pàrquing", value: h.parkingAvailable === undefined ? "" : h.parkingAvailable ? text(h.parkingPlates) || "Sí" : "No" },
      ].filter((f) => f.value),
    } : null,
    contacts: rs.contacts.filter((x) => text(x.name)).map((x) => ({ name: text(x.name), role: [text(x.role), text(x.company)].filter(Boolean).join(", "), phone: phoneLinks(x.phone) })),
    notes: text(rs.llocNotes),
  };
}
