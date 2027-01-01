"use client";

import Icon from "@/components/Icon";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import RoadInfo from "@/components/RoadInfo";
import TripTickets from "@/components/TripTickets";
import WheelPicker from "@/components/WheelPicker";
import PlaceInputs from "@/components/PlaceInputs";
import { useDraftQuestion } from "@/lib/leave-question";
import SaveButton from "@/components/SaveButton";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import ConfirmDialog from "@/components/ConfirmDialog";
import PlaceDot, { type PlaceIcon } from "@/components/PlaceDot";
import EventHead, { EventPills } from "@/components/EventHead";
import { llocKind, type LlocColor } from "@/lib/route-sheet";
import { deleteTripAction, discardTicketsAction, saveTripAction } from "@/app/(app)/rutes/actions";
import { theEvent } from "@/lib/event-kind";
import { showSoon } from "@/components/Soon";
import { soonMode } from "@/lib/soon";
import { getOff, type CarItem, type Leg } from "@/lib/cars";
import { addDays, capitalize, formatDateFull, formatDateShort, formatConcertTime } from "@/lib/format";
import { normalize } from "@/lib/text";
import DeleteButton from "@/components/DeleteButton";
import Sheet from "@/components/Sheet";
import { compactNames } from "@/lib/names";
import { PhaseList } from "@/components/TripCard";
import {
  GIG_SPOT, goalIssue, hasOwnGoal, isVerified, arrivalPoint, arrivalTime, assignmentOf, blankTransport, transportLabel, compareConcerts, concertPlace, concertShortName, defaultArrival, defaultSeats, EMPTY_PLACE, findConcert, formatMinutes, goalName, goalOf, hasTickets, isOwnVehicle, MAX_SEATS, isReturn, isUsablePlace, meetingPoint, modeMeta, NOT_GOING, ON_OWN, outboundOf, placeDetail, placeLabel, realDate, REST_MINUTES, restMinutes, reverseTrip, routeKey, routeVia, seatPlan, tripChain, stopTimes, shiftTime, timeWithMargin, TRANSPORT_MODES,
  tripEnds, tripPeople, type BandTrips, type TransportMode, type Trip, type TripConcert, type TripInput, type StopKind, type TripPlace, type TripStop, type TripTicket, type TripTransport,
} from "@/lib/trips";

const newTransportId = () => "x" + crypto.randomUUID().replace(/-/g, "").slice(0, 20);

// Un viatge nou comença sense cap vehicle: s'hi afegeixen un per un. Els llocs
// també comencen buits: els d'altres viatges només se suggereixen en clicar.
export function newTripInput(data: BandTrips, patch: Partial<TripInput>): TripInput {
  const dest = findConcert(data.concerts, patch.toConcertId || null);
  const due = dest ? defaultArrival(dest) : null;
  return {
    id: null, bandId: data.bandId, routeId: null, date: patch.date || "", fromConcertId: null, toConcertId: null,
    from: EMPTY_PLACE, to: EMPTY_PLACE, departTime: "", arriveTime: due?.time || "", arriveDate: due?.date || patch.date || "",
    km: null, minutes: null, kmSource: "", kmKey: "", transports: [], assignments: {}, notes: "", published: false, ...patch,
  };
}

// Un lloc del full de ruta ja té l'adreça bona, encara que no s'hagi triat del cercador.
function isSpot(p: TripPlace, c: TripConcert | null): boolean {
  return !!c && !!p.address && (c.spots || []).some((s) => s.address === p.address);
}

// El lloc d'un bolo es diu «Actuació», com al mapa; el d'un altre esdeveniment, pel seu nom.
function gigPlace(c: TripConcert): TripPlace {
  const p = concertPlace(c);
  return c.gig?.name ? { ...p, name: c.gig.name } : c.kind === "bolo" ? { ...p, name: "Actuació" } : p;
}
// La icona de cada lloc del full de ruta, la mateixa que el seu pin al mapa.
function spotIcon(s: NonNullable<TripConcert["spots"]>[number], c: TripConcert): PlaceIcon {
  if (c.hotel && s.address === c.hotel.address) return "hotel";
  if (s.icon) return s.icon;
  const k = llocKind(s.name);
  return k === "parking" ? "parking" : k === "actuacio" ? "gig" : k === "descarrega" ? "load" : "dot";
}

// El destí o un punt de trobada: nom i ubicació (l'hora es canvia tocant-la). Lligat a un esdeveniment, en
// suggereix el lloc i es pot canviar a mà sense perdre l'enllaç.
function PlaceField({ label, concertId, not, place, data, date, linkEvents, gigOnly = false, lloc = false, near: here = [], children, onChange }: {
  label: string; concertId: string | null; not?: string | null; // esdeveniment que no s'ha de suggerir
  // El destí (o, en una tornada, la sortida) d'un bolo: només se'n suggereixen
  // els llocs del seu full de ruta. Ni cases, ni el local, ni altres bolos.
  gigOnly?: boolean;
  lloc?: boolean; // només els llocs de l'apartat «Lloc» (el destí d'anada: sense l'allotjament)
  near?: TripPlace[]; // els llocs dels altres vehicles d'aquest viatge, primer de la llista
  place: TripPlace; data: BandTrips; date: string; linkEvents: boolean; children: ReactNode;
  onChange: (concertId: string | null, place: TripPlace) => void;
}) {
  const concert = findConcert(data.concerts, concertId);
  const own = concert ? gigPlace(concert) : null;
  const shown = own && !place.custom ? own : place;
  // Només dins d'una ruta o gira se suggereixen els altres esdeveniments, per
  // enllaçar-los: el viatge d'un sol bolo no ve mai d'un altre bolo.
  const near = (d: string) => !date || Math.abs(Date.parse(d) - Date.parse(date)) <= 45 * 86400000;
  const onlyGig = gigOnly && !!concert;
  const events = !linkEvents || onlyGig ? [] : data.concerts.filter((c) => c.id !== concertId && c.id !== not && c.status !== "cancel·lat" && near(c.date)).sort(compareConcerts)
    .map((c) => ({
      key: c.id, label: `${formatDateShort(c.date)} · ${concertShortName(c)}`, sub: c.venue || undefined,
      pick: () => onChange(c.id, concertPlace(c)),
    }));
  // En clicar el títol, primer surten el lloc de l'esdeveniment i els altres
  // llocs del seu full de ruta (Pàrquing, Descàrrega, l'allotjament...).
  // Cadascun amb la icona del mapa. L'actuació del full de ruta és el mateix
  // lloc que el de l'esdeveniment: només hi surt un cop.
  const lead = !concert || !own ? [] : [
    { key: "own", label: own.name, sub: own.address || undefined, icon: <PlaceDot icon={concert.gig?.icon || "gig"} gig color={concert.gig?.color} />, pick: () => onChange(concertId, concertPlace(concert)) },
    ...(concert.spots || []).filter((s) => !(lloc && concert.hotel && s.address === concert.hotel.address) && llocKind(s.name) !== "actuacio").map((s, i) => ({
      key: "spot" + i, label: s.name, sub: s.address || undefined, icon: <PlaceDot icon={spotIcon(s, concert)} color={s.color} />,
      pick: () => onChange(concertId, { ...s, icon: undefined, color: undefined, custom: true } as TripPlace),
    })),
  ];
  return (
    <div className="trip-place">
      <div className="trip-place-label">{label}</div>
      <PlaceInputs place={shown} places={onlyGig ? [] : [...here.filter((p, i) => p.address && here.findIndex((q) => q.name === p.name && q.address === p.address) === i), ...data.places.filter((p) => !here.some((q) => q.name === p.name && q.address === p.address))]} lead={lead} extra={events} known={isUsablePlace(shown, concert) || isSpot(shown, concert)}
        hint={concert && !place.custom && <span>Lloc de l&apos;esdeveniment del {formatDateShort(concert.date)}</span>}
        onChange={(p) => onChange(concertId, { ...p, ...(concert ? { custom: true } : {}) })} />
      {children}
    </div>
  );
}

// "there": l'anada; "back": la tornada; "m1", "m2"...: els trams entremig
// (d'un bolo a un altre, a dormir, a sopar o a un altre lloc).
type Tab = string;
type Pair = Record<string, TripInput | null>;
type Panel =
  | { kind: "dest" } | { kind: "backtime" } | { kind: "leg" }
  | { kind: "place" | "car"; id: string }
  // Qui condueix i, a l'altra pestanya ("riders"), els passatgers; "next": pas 2 d'afegir-ne un.
  | { kind: "people"; id: string; next?: boolean; riders?: boolean }
  | { kind: "goal"; id: string; next?: boolean; other?: boolean } // on va un vehicle de l'anada; "next": l'últim pas; "other": una altra adreça
  | { kind: "schedule" } // els horaris del full de ruta, només per mirar
  | { kind: "stop"; id: string; stop?: string } // sense "stop": quina mena de parada
  | { kind: "person"; name: string }
  | { kind: "add"; step: 1 | 3; id?: string };
type Step = 1 | 2 | 3 | 4;

const Dots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const initials = (n: string) => n.trim().slice(0, 2).toUpperCase();

// El recorregut a l'hora d'afegir un tram: l'anada, els trams que ja hi ha, on
// anirà el nou (el «+», destacat) i la tornada.
function Way({ stops }: { stops: { key: string; name: string; icon: ReactNode; now?: boolean }[] }) {
  // Si no hi cap tot, a la vista queda on va el tram nou.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current, now = el?.querySelector<HTMLElement>(".now");
    if (el && now) el.scrollLeft = now.offsetLeft - (el.clientWidth - now.offsetWidth) / 2;
  }, []);
  return (
    <ol className="te-way" ref={list} tabIndex={stops.length > 4 ? 0 : undefined} aria-label="Recorregut">
      {stops.map((s) => (
        <li key={s.key} className={s.now ? "now" : undefined} aria-current={s.now ? "step" : undefined}>
          <span className="te-way-ic" aria-hidden="true">{s.icon}</span><span className="te-way-name">{s.name}</span>
        </li>
      ))}
    </ol>
  );
}

// En afegir un vehicle: els passos (transport, qui hi va, d'on surt i, a
// l'anada d'un bolo, on va), amb un tic als que ja estan fets.
// "go": per tornar a un pas d'abans (o anar a un de fet) tocant-lo.
function Steps({ at, done, mode, back, go }: { at: Step; done: boolean[]; mode?: TransportMode; back?: boolean; go?: (step: Step) => void }) {
  const steps = [{ icon: mode ? modeMeta(mode).icon : "car", label: "Transport" }, { icon: "user", label: "Qui hi va" }, { icon: "pin", label: back ? "On arriba" : "D'on surt" }, { icon: "map", label: "On va" }].slice(0, done.length);
  return (
    <ol className="te-progress" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }} aria-label={`Pas ${at} de ${steps.length}`}>
      {steps.map((st, i) => {
        // El tic, només als passos d'abans: tornant enrere, el pas actual i els
        // de després (d'on es ve) ja no en tenen.
        const n = (i + 1) as Step, can = !!go && n !== at && (n < at || done[i] || done[i - 1]), tick = done[i] && n < at;
        const inner = (
          <>
            <span className="te-progress-ic"><Icon name={st.icon as Parameters<typeof Icon>[0]["name"]} />{tick && <span className="te-progress-ok"><Icon name="check" /></span>}</span>
            <span className="te-progress-label">{st.label}</span>
          </>
        );
        return (
          <li key={i} className={(tick ? "done" : "") + (n === at ? " now" : "")} aria-current={n === at ? "step" : undefined}>
            {can ? <button type="button" className="te-progress-go" aria-label={`Torna al pas ${n}: ${st.label}`} onClick={() => go!(n)}>{inner}</button> : inner}
          </li>
        );
      })}
    </ol>
  );
}

// La cara d'una persona: la foto de perfil o, si no en té, les inicials.
function Face({ name, photo }: { name: string; photo?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return photo ? <img src={`/api/file/${photo}`} alt="" loading="lazy" /> : <>{initials(name)}</>;
}

function Chip({ name, you = "", note, photo, pressed, disabled, onClick }: {
  name: string; you?: string; note?: string; photo?: string; pressed?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={"te-chip" + (note ? " taken" : "")} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <i aria-hidden="true"><Face name={name} photo={photo} /></i><span>{name}{you}{note && <small>{note}</small>}</span>
    </button>
  );
}

// Editor d'un viatge, fet com la targeta que en surt: el destí a dalt, cada
// vehicle amb el seu recorregut i els seients, i a baix qui no té transport.
// Cada cosa s'edita tocant-la, en un panell. Si el viatge és d'un bolo, a dalt
// hi ha l'anada i la tornada, i es desen totes dues de cop.
// «Proposar un cotxe» (la pantalla d'un esdeveniment) és aquesta mateixa finestra amb
// un sol vehicle per sentit i només la gent que encara no va enlloc. El que és de tot
// el viatge (l'arribada, els comentaris, publicar, trams nous) no s'hi toca.
export type Propose = {
  me: string; edit: boolean; // proposar-ne un de nou o canviar el que ja hi és
  free: Record<Leg, string[]>; // qui hi pot anar, a cada sentit
  save: (items: CarItem[]) => Promise<{ error?: string }>;
};

export default function TripEditor({ data, initial: saved, propose, onClose, onSaved }: {
  data: BandTrips; initial: TripInput; propose?: Propose; onClose: () => void;
  onSaved: (trip: Trip | null, stay?: boolean) => void; // «stay»: s'ha desat i es continua editant
}) {
  // Sense hora pròpia, s'hi veu la del full de ruta, que és la que val.
  // En una tornada, cada vehicle porta sempre escrit el seu punt d'arribada.
  const prep = (s: TripInput): TripInput => ({
    ...s, arriveTime: arrivalTime(s, data.concerts),
    ...(isReturn(s) ? { arriveDate: s.date, transports: s.transports.map((x) => ({ ...x, to: arrivalPoint(s, x, data.concerts) })) } : {}),
  });
  // El viatge que s'obre i, si és d'un sol bolo, el de l'altra direcció (el
  // que ja hi ha o un de nou, que només es desa si s'hi posa algú o algun vehicle).
  // Si és d'un bolo, tots els trams seguits: l'anada, els entremig i la tornada.
  const [start] = useState(() => {
    const mine = isReturn(saved) ? "back" : "there";
    if (saved.routeId || (!saved.fromConcertId && !saved.toConcertId)) return { order: [mine], legs: { [mine]: prep(saved) } as Pair, tab: mine };
    const temp = saved.id || "_nou";
    const found = tripChain(saved.id ? data.trips : [...data.trips, { ...saved, id: temp } as Trip], temp).map((x) => (x.id === temp ? saved : x as TripInput));
    const list = found.length ? found : [saved]; // un viatge que no és a la llista: sol
    const order: string[] = [], legs: Pair = {};
    let tab = mine, n = 1;
    const first = list[0], last = list[list.length - 1];
    const firstGig = findConcert(data.concerts, first.fromConcertId);
    if (firstGig) { order.push("there"); legs.there = prep(newTripInput(data, { date: firstGig.date, toConcertId: firstGig.id })); }
    list.forEach((x, i) => {
      const k = !order.length ? "there" : i === list.length - 1 && isReturn(x) ? "back" : "m" + n++;
      order.push(k); legs[k] = prep(x);
      if (x === saved) tab = k;
    });
    if (!isReturn(last)) {
      const g = findConcert(data.concerts, last.toConcertId);
      const b = g ? { date: realDate(g), fromConcertId: g.id }
        : last.to?.stay && last.fromConcertId ? { date: last.arriveDate || last.date, fromConcertId: last.fromConcertId, from: { ...tripEnds(last, data.concerts).to, stay: undefined, custom: true } } : null;
      if (b) { order.push("back"); legs.back = prep(newTripInput(data, b)); }
    }
    return { order, legs, tab };
  });
  const [order, setOrder] = useState<string[]>(start.order);
  const [base, setBase] = useState<Pair>(start.legs);
  const [pair, setPair] = useState<Pair>(start.legs);
  const [tab, setTab] = useState<Tab>(start.tab);
  const multi = order.length > 1;
  const legNo = useRef(order.length + 1);
  // Trams desats que s'han tret: s'eliminen en desar.
  const [removed, setRemoved] = useState<string[]>([]);
  const t = pair[tab]!;
  const rawSetT = (v: TripInput | ((p: TripInput) => TripInput)) => setPair((p) => ({ ...p, [tab]: typeof v === "function" ? v(p[tab]!) : v }));

  // La tornada, de sortida, és l'anada al revés: els mateixos vehicles i la
  // mateixa gent, i només cal dir a quina hora es torna. Segueix l'anada mentre
  // no es toqui cap vehicle de la tornada; llavors ja es fa cotxe per cotxe.
  const mirrorIds = useRef<string[]>([]);
  const derivedFrom = useRef(""); // d'on surt la tornada, si ho ha posat l'anada
  const derive = (there: TripInput, b: TripInput, when: { date: string; time: string }): TripInput => {
    const ids = b.transports.map((x) => x.id);
    let i = 0;
    const r = reverseTrip({ ...there, id: there.id || "" } as Trip, b, () => { const k = i++; return ids[k] || (mirrorIds.current[k] ||= newTransportId()); });
    const old = new Map(b.transports.map((x) => [x.id, x]));
    // Se surt d'on van deixar els vehicles, si és el mateix lloc per a tots i no
    // és l'actuació. Si tornen a anar a l'actuació, la tornada també en surt.
    const goals = there.transports.map((x) => arrivalPoint(there, x, data.concerts));
    const away = there.transports.length > 0 && there.transports.every(hasOwnGoal) && goals.every((p) => isVerified(p) && p.address === goals[0].address) ? goals[0] : null;
    const from = away ? { ...away, custom: true } : derivedFrom.current && r.from.address === derivedFrom.current && !there.to.custom ? EMPTY_PLACE : r.from;
    if (away) derivedFrom.current = away.address;
    // Proposant un cotxe, qui ja té com tornar no s'hi posa.
    const kept = !propose ? r : Object.keys(r.assignments).filter((n) => !propose.free.tornada.some((p) => normalize(p) === normalize(n))).reduce(getOff, r);
    return {
      ...kept, from: propose ? b.from : from, transports: kept.transports.map((x) => {
        const o = old.get(x.id), own = isOwnVehicle(x.mode);
        // Els km ja calculats d'aquest mateix vehicle es guarden (es tornen a calcular si cal).
        return { ...x, departDate: when.date || b.date, departTime: own ? when.time : o?.departTime || "", arriveTime: own ? "" : o?.arriveTime || "",
          ...(o ? { km: o.km, minutes: o.minutes, kmSource: o.kmSource, kmKey: o.kmKey, legs: o.legs } : {}) };
      }),
    };
  };
  // El que fa que una tornada sigui l'anada al revés (sense els km).
  const shape = (v: TripInput) => JSON.stringify({
    a: Object.entries(v.assignments).sort(([x], [y]) => x.localeCompare(y)),
    x: v.transports.map((x) => [x.id, x.mode, isOwnVehicle(x.mode) ? x.name : "", x.driver, !!x.external, x.seats, x.seating, x.to?.address || "",
      (x.stops || []).map((st) => [st.kind, st.place.address, st.people, st.minutes]), isOwnVehicle(x.mode) ? x.departDate + x.departTime : ""]),
  });
  const [when, setWhen] = useState(() => {
    const o = base.back?.transports.find((x) => isOwnVehicle(x.mode));
    return { date: o?.departDate || base.back?.date || "", time: o?.departTime || "" };
  });
  const [mirror, setMirror] = useState(() => {
    const th = base.there, b = base.back;
    if (!th || !b || !th.transports.length) return false;
    if (!b.transports.length && !Object.keys(b.assignments).length) return !propose; // canviar un cotxe d'anada no n'ha de crear un de tornada
    return shape(derive(th, b, when)) === shape(b);
  });
  // Tocar qualsevol cosa de la tornada la deslliga de l'anada.
  const setT = (v: TripInput | ((p: TripInput) => TripInput)) => { if (tab === "back" && mirror) setMirror(false); rawSetT(v); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"" | "delete" | "close" | "mirror" | "leg">("");
  const [dropStop, setDropStop] = useState<{ id: string; stop: string } | null>(null); // parada per treure, pendent de confirmar
  const [panel, setPanelState] = useState<Panel | null>(propose && !propose.edit ? { kind: "add", step: 1 } : null);
  // El càlcul de l'hora de sortida, en una bombolla petita on s'ha tocat l'hora.
  // "arrive": l'hora d'arribada, que s'edita directament.
  const [tip, setTipState] = useState<{ id: string; left: number; top: number; bottom: number; up: boolean; edit: boolean; arrive?: boolean } | null>(null);
  const tipRef = useRef(tip);
  const setTip = (v: typeof tip) => { tipRef.current = v; setTipState(v); };
  // La bombolla sempre dins de la pantalla, també amb les rodes obertes.
  const tipBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = tipBox.current;
    if (!el) return;
    const r = el.getBoundingClientRect(), room = window.innerHeight - 8;
    if (r.bottom > room || r.top < 8) { el.style.bottom = "auto"; el.style.top = Math.max(8, room - r.height) + "px"; }
  }, [tip]);
  const panelRef = useRef<Panel | null>(panel);
  const setPanel = (p: Panel | null) => { panelRef.current = p; setPanelState(p); };
  // Els km calculats sols no compten com a canvi de qui edita.
  const edits = (x: TripInput) => JSON.stringify({ ...x, transports: x.transports.map((v) => ({ ...v, km: 0, minutes: 0, kmSource: "", kmKey: "", legs: undefined })) });
  const changed = (k: Tab) => !!pair[k] && (!base[k] || edits(pair[k]!) !== edits(base[k]!));
  const dirty = order.some(changed) || removed.length > 0;
  // Un viatge nou sense ningú ni cap vehicle no es desa.
  const worth = (v: TripInput | null) => !!v && (!!v.id || v.transports.length > 0 || Object.keys(v.assignments).length > 0);
  const set = (patch: Partial<TripInput>) => setT((p) => ({ ...p, ...patch }));
  // La tornada es refà cada cop que canvia l'anada o l'hora de tornada. La
  // primera vegada no compta com a canvi de qui edita.
  const firstMirror = useRef(true);
  const thereNow = pair.there ? edits(pair.there) : "";
  useEffect(() => {
    if (!mirror || !pair.there || !pair.back) return;
    const d = derive(pair.there, pair.back, when);
    const first = firstMirror.current;
    firstMirror.current = false;
    if (edits(d) === edits(pair.back)) return;
    setPair((p) => ({ ...p, back: d }));
    if (first) setBase((p) => ({ ...p, back: d }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mirror, thereNow, when.date, when.time]);

  const ends = tripEnds(t, data.concerts);
  const peopleOf = (v: TripInput) => {
    const b = propose ? propose.free[isReturn(v) ? "tornada" : "anada"] : tripPeople(v, data.concerts, data.people);
    // Qui ja no és convocat només hi surt si encara té plaça en un vehicle.
    return [...b, ...Object.keys(v.assignments).filter((n) => !b.some((p) => normalize(p) === normalize(n)) && v.transports.some((x) => x.id === v.assignments[n]))];
  };
  const people = peopleOf(t);
  const compact = compactNames([...people, ...t.transports.map((x) => x.driver)]); // «Maria P.»
  const you = (n: string) => (data.myName && normalize(n) === normalize(data.myName) ? " (tu)" : "");

  const back = isReturn(t), gig = back ? ends.fromConcert : null;
  // El que es diu abans d'eliminar el viatge: res més no es toca.
  const linked = ends.toConcert || ends.fromConcert;
  const onlyThisTrip = `Només s'esborra aquest viatge.${linked ? ` ${capitalize(theEvent(linked.kind))} i la resta de dades es queden com estan.` : ""} No es pot desfer.`;
  const goal = (x: TripTransport) => arrivalPoint(t, x, data.concerts);
  const point = (x: TripTransport) => meetingPoint(t, x, data.concerts);
  // Un lloc del full de ruta amb adreça val encara que s'hi hagi escrit a mà: es busca, com la del bolo.
  const pointReady = (x: TripTransport) => (x.toSpot && !back ? !!goal(x).address : isUsablePlace(goal(x), ends.toConcert)) && isUsablePlace(point(x), ends.fromConcert);
  // Minuts per carretera d'un vehicle, si ja s'han calculat per a aquest trajecte.
  // Amb parades, la ruta hi passa.
  const keyOf = (x: TripTransport) => routeKey(point(x), routeVia(x), goal(x));
  const road = (x: TripTransport) => (isOwnVehicle(x.mode) && pointReady(x) && x.minutes != null && x.kmKey === keyOf(x) ? x.minutes : null);
  // Els mateixos minuts amb el marge (per calcular l'hora de sortida de l'anada).
  const travel = (x: TripTransport) => { const m = road(x); return m == null ? null : timeWithMargin(m); };
  // Una parada compartida entre vehicles: l'original té l'id "<arrel>" i cada
  // còpia "<arrel>~<vehicle>". Totes tenen el mateix lloc i la mateixa estona.
  const rootOf = (sid: string) => sid.split("~")[0];
  const sharedWith = (sid: string) => t.transports.filter((y) => isOwnVehicle(y.mode) && (y.stops || []).some((v) => rootOf(v.id) === rootOf(sid)));
  // Minuts des de la sortida fins a arribar a una parada (null si no se sap).
  const offsetTo = (x: TripTransport, sid: string): number | null => {
    if (!x.legs?.length) return null;
    let min = 0, leg = 0;
    for (const v of x.stops || []) {
      if (!isVerified(v.place)) { if (v.id === sid) return null; continue; }
      if (x.legs[leg] == null) return null;
      min += x.legs[leg++];
      if (v.id === sid) return min;
      if (v.kind === "rest") min += v.minutes;
    }
    return null;
  };
  // Si dos o més vehicles fan la mateixa parada, hi han de coincidir: es fixa
  // l'hora de la parada perquè tots arribin a temps, i qui hi arribaria més
  // tard surt abans. Els minuts que s'avança aquest vehicle (0 si cap).
  const syncMinutes = (x: TripTransport): { extra: number; stop?: TripStop } => {
    if (back) return { extra: 0 };
    let best = { extra: 0 } as { extra: number; stop?: TripStop };
    for (const st of x.stops || []) {
      const group = sharedWith(st.id);
      if (group.length < 2) continue;
      // Respecte a l'hora d'arribada: quan arriba cadascú a la parada, sortint a l'hora recomanada.
      const at = group.map((y) => {
        const v = (y.stops || []).find((w) => rootOf(w.id) === rootOf(st.id))!, tr = travel(y), off = offsetTo(y, v.id);
        return tr == null || off == null ? null : { y, rel: -(tr + restMinutes(y)) + off };
      });
      if (at.some((a) => !a)) continue;
      const mine = at.find((a) => a!.y.id === x.id)!.rel, first = Math.min(...at.map((a) => a!.rel));
      if (mine - first > best.extra) best = { extra: mine - first, stop: st };
    }
    return best;
  };
  // Les parades per descansar també compten: se surt abans.
  const suggested = (x: TripTransport) => { const m = travel(x); return m == null ? null : shiftTime(t.arriveDate, t.arriveTime, -(m + restMinutes(x) + syncMinutes(x).extra)); };
  // Com d'ajustada és la sortida d'un vehicle de l'anada, comptant la carretera
  // i les parades però no el marge: "late" si s'arriba a l'hora de la
  // convocatòria o més tard; "just" si s'hi arriba menys de 10 minuts abans.
  const lateness = (x: TripTransport): { kind: "just" | "late"; eta: string; before: number } | null => {
    if (back || !isOwnVehicle(x.mode) || !x.departTime || !t.arriveTime) return null;
    const m = road(x), eta = m == null ? null : shiftTime(x.departDate, x.departTime, m + restMinutes(x));
    if (!eta) return null;
    const at = (d: string, h: string) => Date.parse(`${d}T${h}:00Z`) / 60000;
    const before = at(t.arriveDate, t.arriveTime) - at(eta.date, eta.time);
    return before <= 0 ? { kind: "late", eta: eta.time, before } : before < 10 ? { kind: "just", eta: eta.time, before } : null;
  };
  const lateNote = (x: TripTransport) => {
    const l = lateness(x);
    return l && (
      <div className={"te-late " + l.kind} role="status">
        <Icon name={l.kind === "late" ? "alert" : "clock"} />
        <span>{l.kind === "late"
          ? l.before === 0
            ? <>Arribada estimada <b>{l.eta}</b>, just a l&apos;hora de la convocatòria</>
            : <>Arribada estimada <b>{l.eta}</b>, més tard de la convocatòria ({t.arriveTime})</>
          : <>Sortiu amb el temps just. Sense caravana ni imprevistos, arribareu <b>{l.before === 1 ? "1 minut" : `${l.before} minuts`}</b> abans de la convocatòria.</>}</span>
      </div>
    );
  };
  const calculating = t.transports.some((x) => isOwnVehicle(x.mode) && pointReady(x) && x.kmKey !== keyOf(x));

  // A l'anada, l'hora de sortida es posa sola: la d'arribada menys la carretera
  // i el marge. Es torna a calcular si canvia el lloc, fins que algú la toca.
  const auto = useRef(new Set<string>());
  useEffect(() => {
    if (back) return;
    for (const x of t.transports) {
      if (!isOwnVehicle(x.mode) || (x.departTime && !auto.current.has(x.id))) continue;
      const at = suggested(x);
      if (!at || (at.time === x.departTime && at.date === x.departDate)) continue;
      auto.current.add(x.id);
      setTransport(x.id, { departDate: at.date, departTime: at.time });
    }
  });
  // Obre les rodes per canviar l'hora de sortida o, amb "arrive", la d'arribada.
  const editTime = (x: TripTransport, arrive = false) => setTip({ id: x.id, left: 0, top: 0, bottom: 0, up: false, edit: true, arrive });
  function setTime(x: TripTransport, patch: Partial<TripTransport>) { auto.current.delete(x.id); setTransport(x.id, patch); }

  // Canviar el dia d'arribada arrossega les sortides que eren el mateix dia.
  const moveDeparts = (was: string, now: string) => t.transports.map((x) => (!x.departDate || x.departDate === was || (now && x.departDate > now) ? { ...x, departDate: now } : x));
  // Si canvia l'hora d'arribada, les sortides dels cotxes es tornen a calcular.
  const follow = () => t.transports.forEach((x) => { if (isOwnVehicle(x.mode)) auto.current.add(x.id); });
  function setDestination(id: string | null, to: TripPlace) {
    const stay = !id && !!t.to?.stay;
    // Un altre lloc pot ser d'una altra mena; el mateix, amb un altre nom, no.
    const dest: TripPlace = stay ? { ...to, stay: true, goal: to.address && to.address === t.to.address && t.to.goal ? t.to.goal : goalOf(to, ends.fromConcert) } : to;
    const patch: Partial<TripInput> = { toConcertId: id, to: dest };
    // El tram que ve després surt d'on acaba aquest.
    const nk = order[order.indexOf(tab) + 1], next = pair[nk];
    if (stay && next && !next.toConcertId) setPair((p) => ({ ...p, [nk]: p[nk] && { ...p[nk]!, from: { ...dest, stay: undefined, custom: true } } }));
    follow();
    const c = findConcert(data.concerts, id);
    // Un altre esdeveniment porta la seva data i hora d'arribada.
    if (c && id !== t.toConcertId) {
      const due = defaultArrival(c);
      Object.assign(patch, { arriveDate: due.date, arriveTime: due.time, transports: moveDeparts(t.arriveDate, c.date) });
    }
    set(patch);
  }
  // Bitllets pujats en aquesta sessió de l'editor: els que no acabin desats a
  // cap viatge s'han d'esborrar del magatzem.
  const uploadedRef = useRef<string[]>([]);
  const [uploading, setUploading] = useState(0);
  function discardUnused() {
    if (uploadedRef.current.length) discardTicketsAction(data.bandId, uploadedRef.current).catch(() => { /* només és neteja */ });
  }
  const release = useDraftQuestion(dirty, () => tryClose());
  function close() { discardUnused(); void release().then(onClose); }
  function tryClose() { if (busy || uploading) return; if (dirty) setConfirm("close"); else close(); }
  const closeRef = useRef(tryClose);
  closeRef.current = tryClose;
  useEffect(() => {
    // Captura: l'editor pot ser a sobre de la finestra d'un esdeveniment, i
    // Esc només ha de tancar l'editor (o, abans, el panell obert).
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector(".cf-confirm-modal, .wheel-pop")) return;
      e.stopImmediatePropagation();
      // Amb una llista de suggeriments oberta, Esc només tanca la llista.
      if (document.querySelector(".trip-suggest-list")) { (document.activeElement as HTMLElement | null)?.blur(); return; }
      if (tipRef.current) { tipRef.current = null; setTipState(null); return; }
      if (panelRef.current) { panelRef.current = null; setPanelState(null); return; }
      closeRef.current();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Qui no hi cap continua al seu vehicle: s'avisa, però es pot desar igual.
  const placeOf = (name: string) => assignmentOf(t, name);

  // Es desen l'anada i la tornada que han canviat. "publish": totes dues
  // queden publicades (true) o en esborrany (false); si no, cadascuna com era.
  // «stay»: es desa i es continua editant; el que es canvia mentrestant queda pendent.
  async function save(publish?: boolean, stay = false) {
    setBusy(true); setError("");
    let last: Trip | null = null, any = false, empty = false; // «empty»: s'hi ha escrit, però encara no hi ha vehicle ni ningú
    try {
      if (propose) {
        const items = order.flatMap((k): CarItem[] => {
          const v = pair[k], x = v?.transports[0], names = (p?: TripInput | null) => Object.keys(p?.assignments || {}).filter((n) => p!.assignments[n] === x!.id);
          return v && x ? [{ leg: k === "back" ? "tornada" : "anada", car: x, riders: names(v), ...(base[k]?.transports.some((y) => y.id === x.id) ? { was: names(base[k]) } : {}) }] : [];
        });
        const r = items.length ? await propose.save(items) : { error: "Afegeix primer el vehicle." };
        if (r.error) setError(r.error); else { await release(); onSaved(null); }
        return;
      }
      for (const id of removed) { await deleteTripAction(id); any = true; }
      if (removed.length) setRemoved((l) => l.filter((id) => !removed.includes(id)));
      for (const k of order) {
        const v = pair[k];
        if (!v) continue;
        if (!worth(v)) { empty ||= changed(k); continue; }
        const pub = publish ?? v.published;
        if (v.id && !changed(k) && pub === v.published) continue;
        // La tornada es desa encara que no tingui hora: l'hora es pot posar més endavant.
        const r = await saveTripAction({ ...v, published: pub });
        if (r.error) { setError((multi ? tabName(k) + ": " : "") + r.error); setTab(k); return; }
        any = true;
        if (r.trip) {
          // Si l'altra falla, aquesta ja consta com a desada (i no es duplica).
          const p = prep(r.trip);
          setPair((x) => (!x[k] ? x : { ...x, [k]: x[k] === v || edits(x[k]!) === edits(v) ? p : { ...x[k]!, id: p.id, published: p.published } })); setBase((x) => ({ ...x, [k]: p }));
          const has = JSON.stringify(r.trip); // els bitllets que ja són al viatge desat no s'esborren mai
          uploadedRef.current = uploadedRef.current.filter((x) => !has.includes(x));
          last = r.trip;
        }
      }
      if (!any && empty) { setError("Afegeix-hi abans un vehicle o algú que hi vagi."); return; }
      if (!any && !dirty) { close(); return; }
      if (!stay) { discardUnused(); await release(); }
      onSaved(last, stay);
    } catch { setError("No s'ha pogut desar. Torna-ho a provar."); } finally { setBusy(false); }
  }
  async function remove() {
    if (!t.id) return;
    setBusy(true);
    try { await deleteTripAction(t.id); discardUnused(); await release(); onSaved(null); }
    catch { setError("No s'ha pogut eliminar. Torna-ho a provar."); setConfirm(""); }
    finally { setBusy(false); }
  }

  function setTransport(id: string, patch: Partial<TripTransport>) {
    // Sobre l'estat més recent: el càlcul dels km pot acabar mentre s'edita.
    setT((p) => ({ ...p, transports: p.transports.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  }
  // Sobre l'estat més recent: una pujada pot acabar mentre s'edita una altra cosa.
  function setTickets(id: string, change: (k: TripTicket[]) => TripTicket[]) {
    setT((p) => ({ ...p, transports: p.transports.map((x) => (x.id === id ? { ...x, tickets: change(x.tickets || []) } : x)) }));
  }
  // Canviar de transport: les dades que el nou no té no s'han de quedar amagades.
  function changeMode(x: TripTransport, mode: TransportMode) {
    if (mode === x.mode) return;
    const own = isOwnVehicle(x.mode);
    setTransport(x.id, { mode, ...(hasTickets(mode) ? {} : { tickets: [] }), ...(isOwnVehicle(mode) ? { arriveTime: "", seats: own && x.seats !== defaultSeats(x.mode) ? x.seats : defaultSeats(mode) } : { driver: "", external: undefined, seats: null, seating: [], km: null, minutes: null, kmSource: "", kmKey: "" }) });
  }
  // Els passos d'afegir un vehicle: s'hi pot anar endavant i enrere. A l'anada
  // d'un bolo n'hi ha un més: on va.
  const goStep = (id: string, n: Step) => setPanel(n === 2 ? { kind: "people", id, next: true } : n === 4 ? { kind: "goal", id, next: true } : { kind: "add", step: n, id });
  const stepsDone = (x: TripTransport | null) => [!!x, !!x && (ridersOf(x).length > 0 || !!x.driver), !!x && known(back ? goal(x) : point(x)), ...(!back && ends.toConcert ? [!!x && !goalIssue(t, x, data.concerts)] : [])];
  // Un vehicle nou que es tanca sense haver-hi posat res no es queda: les places
  // que porta de sèrie, o sortir d'on surt el viatge, no compten. "Fet" sí que el
  // deixa. Un que ja hi era no es treu mai per haver tancat el panell.
  const draft = useRef<{ id: string; mirror: boolean } | null>(null);
  const finish = () => { draft.current = null; setPanel(null); };
  useEffect(() => {
    const d = draft.current;
    if (panel || !d) return;
    draft.current = null;
    const x = byId(d.id);
    const only = !!x && !!propose && normalize(x.driver) === normalize(propose.me); // qui el proposa ja hi surt posat, conduint
    if (!x || x.name || (x.driver && !only) || x.external || x.notes || ridersOf(x).length > (only ? 1 : 0) || x.stops?.length || x.tickets?.length || x.seats !== defaultSeats(x.mode)
      || (x.toSpot && x.toSpot !== GIG_SPOT) || (x.to && known(x.to)) || (x.from && known(x.from))) return;
    rawSetT((p) => ({ ...p, transports: p.transports.filter((v) => v.id !== d.id), assignments: Object.fromEntries(Object.entries(p.assignments).filter(([, v]) => v !== d.id)) }));
    if (d.mirror) setMirror(true); // només s'havia deslligat per aquest vehicle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);
  function addTransport(mode: TransportMode): string {
    const x: TripTransport = {
      ...blankTransport(newTransportId(), mode, t.transports[0]?.departDate || t.arriveDate),
      // Comença sense lloc: el dels altres vehicles se suggereix en clicar.
      // Dins d'una ruta, se surt de l'esdeveniment d'abans.
      ...(back ? { to: EMPTY_PLACE, departTime: isOwnVehicle(mode) ? t.departTime : "" }
        : t.fromConcertId && isOwnVehicle(mode) ? {} : { from: EMPTY_PLACE }),
    };
    draft.current = { id: x.id, mirror: back && mirror };
    // Condueix qui el proposa, si no es diu una altra cosa.
    const drives = !!propose && isOwnVehicle(mode) && people.includes(propose.me);
    set({ transports: [...t.transports, drives ? { ...x, driver: propose!.me } : x], ...(drives ? { assignments: { ...t.assignments, [propose!.me]: x.id } } : {}) });
    setAdded(x.id);
    return x.id;
  }
  // Una tornada encara buida es pot omplir amb l'anada a l'inversa: la que hi
  // ha a la pestanya d'anada (encara que no s'hagi desat) o la que ja hi havia.
  const there = pair.there && pair.there.transports.length > 0 ? ({ ...pair.there, id: pair.there.id || "" } as Trip) : outboundOf(t, data.trips);
  const canCopy = back && !(pair.there && pair.back) && !!there && !uploading && !t.transports.length && !Object.keys(t.assignments).length;
  function copyOutbound() {
    const r = reverseTrip(there!, t, newTransportId);
    setT({ ...r, transports: r.transports.map((x) => ({ ...x, departDate: t.date, departTime: isOwnVehicle(x.mode) ? t.departTime : "" })) });
  }
  // El nom de cada pestanya: l'anada, la tornada i, els trams entremig, on van.
  function tabName(k: Tab): string {
    if (k === "there") return "Anada";
    if (k === "back") return "Tornada";
    const v = pair[k], e = v && tripEnds(v, data.concerts);
    return e?.toConcert ? concertShortName(e.toConcert) : (e && placeLabel(e.to)) || "Tram";
  }
  // I la seva icona, al dibuix del recorregut.
  function legIcon(k: Tab): ReactNode {
    if (k === "there") return <Icon name={modeMeta(pair.there?.transports[0]?.mode || "cotxe").icon} />;
    if (k === "back") return <Icon name="home" />;
    const e = pair[k] && tripEnds(pair[k]!, data.concerts);
    return e?.toConcert ? <PlaceDot icon="gig" /> : e?.to.goal === "hotel" ? <PlaceDot icon="hotel" /> : e && goalName(e.to) ? <Icon name="utensils" /> : <Icon name="pin" />;
  }
  // Un tram nou amb els mateixos vehicles i la mateixa gent que el d'abans.
  function legFrom(prev: TripInput, patch: Partial<TripInput>, from?: TripPlace): TripInput {
    const ids = new Map<string, string>();
    const transports = prev.transports.filter((x) => isOwnVehicle(x.mode)).map((x): TripTransport => {
      const id = newTransportId();
      ids.set(x.id, id);
      return {
        ...blankTransport(id, x.mode, patch.arriveDate || patch.date || ""), name: x.name, driver: x.driver, ...(x.external ? { external: true } : {}),
        seats: x.seats, seating: [...(x.seating || [])], ...(from ? { from: { ...from, stay: undefined, custom: undefined } } : {}),
      };
    });
    const assignments = Object.fromEntries(Object.entries(prev.assignments)
      .map(([n, v]) => [n, ids.get(v) || (v === ON_OWN || v === NOT_GOING ? v : "")]).filter(([, v]) => v));
    return prep(newTripInput(data, { ...patch, transports, assignments }));
  }
  // Afegeix un tram just abans de la tornada: a un altre bolo o a un lloc (a
  // sopar, a dormir...). La tornada passa a sortir d'on acaba el tram nou.
  function addLeg(to: { gig?: TripConcert; place?: TripPlace }) {
    const bi = order.indexOf("back"), prev = pair[order[bi - 1]], b = pair.back;
    if (bi < 1 || !prev || !b) return;
    const endGig = findConcert(data.concerts, prev.toConcertId);
    const day = endGig ? realDate(endGig) : prev.arriveDate || prev.date;
    // Un tram entre dos llocs (de sopar a dormir) continua sent d'aquest bolo.
    const patch: Partial<TripInput> = to.gig
      ? { date: to.gig.date, toConcertId: to.gig.id, fromConcertId: endGig?.id || null }
      : { date: day, arriveDate: day, arriveTime: "", fromConcertId: endGig?.id || prev.fromConcertId || b.fromConcertId, to: { goal: "altre", ...to.place!, stay: true },
          ...(endGig ? {} : { from: { ...tripEnds(prev, data.concerts).to, stay: undefined, custom: true } }) };
    const leg = legFrom(prev, patch, endGig || !to.gig ? undefined : tripEnds(prev, data.concerts).to);
    const k = "m" + legNo.current++;
    // Un tram a un altre lloc que es tanca sense dir quin no es queda: tot torna a ser com era.
    if (to.place && !to.place.address) legUndo.current = { k, pair, order, tab };
    const nb: TripInput = to.gig
      ? { ...b, fromConcertId: to.gig.id, from: EMPTY_PLACE, date: realDate(to.gig), arriveDate: realDate(to.gig) }
      : { ...b, fromConcertId: endGig?.id || prev.fromConcertId || b.fromConcertId, from: { ...to.place!, stay: undefined, custom: true } };
    if (to.gig) setWhen((w) => ({ ...w, date: "" }));
    setPair((p) => ({ ...p, [k]: leg, back: nb }));
    setOrder((o) => [...o.slice(0, bi), k, ...o.slice(bi)]);
    setTab(k);
    setPanel(to.place && !to.place.address ? { kind: "dest" } : null);
  }
  const legUndo = useRef<{ k: Tab; pair: Pair; order: Tab[]; tab: Tab } | null>(null);
  useEffect(() => {
    const u = legUndo.current;
    if (panel || !u) return;
    legUndo.current = null;
    const to = pair[u.k]?.to;
    if (!to || known(to)) return;
    setPair(u.pair); setOrder(u.order); setTab(u.tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);
  // Treu un tram entremig: el que venia després torna a sortir d'on sortia aquest.
  function removeLeg(k: Tab) {
    const i = order.indexOf(k), gone = pair[k], nk = order[i + 1], next = nk ? pair[nk] : null;
    if (i < 1 || !gone) return;
    let n: TripInput | null = null;
    if (next) {
      const ret = isReturn(next);
      // D'on sortia el tram tret: d'un lloc (el sopar, per exemple) o del bolo.
      const spot = !gone.fromConcertId || gone.from.custom ? gone.from : null;
      const fromGig = !spot ? gone.fromConcertId : next.toConcertId ? null : gone.fromConcertId || pair[order[i - 1]]?.fromConcertId || next.fromConcertId;
      const g = ret && fromGig !== next.fromConcertId ? findConcert(data.concerts, fromGig) : null;
      n = {
        ...next, fromConcertId: fromGig, ...(g ? { date: realDate(g), arriveDate: realDate(g) } : {}),
        from: !spot ? EMPTY_PLACE : next.toConcertId ? spot : { ...spot, custom: true },
        transports: next.transports.map((x) => (x.from && gone.to.address && x.from.address === gone.to.address ? { ...x, from: spot ? { ...spot, custom: undefined } : undefined } : x)),
      };
    }
    setPair((p) => { const c = { ...p }; delete c[k]; if (n) c[nk] = n; return c; });
    setOrder((o) => o.filter((x) => x !== k));
    if (gone.id) setRemoved((r) => [...r, gone.id!]);
    setTab(order[i - 1]);
  }
  // El vehicle acabat d'afegir queda a la vista.
  const [added, setAdded] = useState("");
  useEffect(() => { if (added) document.getElementById("veh-card-" + added)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [added]);
  function removeTransport(id: string) {
    set({
      transports: t.transports.filter((x) => x.id !== id),
      assignments: Object.fromEntries(Object.entries(t.assignments).filter(([, v]) => v !== id)),
    });
  }
  function assign(name: string, value: string) {
    const next = Object.fromEntries(Object.entries(t.assignments).filter(([n]) => normalize(n) !== normalize(name)));
    if (value) next[name] = value;
    // Qui deixa un vehicle també el deixa de conduir.
    const transports = t.transports.map((x) => (x.id !== value && normalize(x.driver) === normalize(name) ? { ...x, driver: "" } : x));
    set({ assignments: next, transports });
  }
  // Posa algú (o ningú, amb "") a una plaça d'un vehicle.
  function seat(x: TripTransport, index: number, name: string) {
    const seats = [...seatPlan(x, people.filter((n) => assignmentOf(t, n) === x.id)).seats];
    // Un conductor extern no és del grup: si se'l canvia, no va enlloc. Si
    // només es toca una altra plaça, es queda.
    const ext = !!x.external && index !== 0;
    if (x.external && index === 0) seats[0] = "";
    const was = seats[index] || "", at = name ? seats.indexOf(name) : -1;
    if (was === name && !(index === 0 && x.external)) return;
    seats[index] = name;
    // Si ja hi anava, canvien de plaça (encara que fos dels que no hi caben); si
    // no, qui hi havia es queda sense transport.
    if (at >= 0) seats[at] = was;
    const leaves = at < 0 && !(name && ridersOf(x).includes(name)) ? was : "";
    const assignments = Object.fromEntries(Object.entries(t.assignments).filter(([n]) => ![name, leaves].some((p) => p && normalize(p) === normalize(n))));
    if (name) assignments[name] = x.id;
    set({
      assignments,
      transports: t.transports.map((v) => (v.id === x.id ? { ...v, driver: ext ? v.driver : seats[0], seating: seats, external: ext || undefined }
        : name && normalize(v.driver) === normalize(name) ? { ...v, driver: "" } : v)),
    });
  }
  // «Tots»: de cop, tothom qui encara no té transport puja a aquest vehicle
  // (en un cotxe o furgoneta, fins que s'omple); o, amb on=false, en baixen.
  function rideAll(x: TripTransport, names: string[], on: boolean) {
    const same = (a: string, b: string) => normalize(a) === normalize(b);
    const base = t.assignments;
    if (!on) {
      set({
        assignments: Object.fromEntries(Object.entries(base).filter(([n]) => !names.some((p) => same(p, n)))),
        transports: t.transports.map((v) => (v.id === x.id ? { ...v, seating: (v.seating || []).map((n, k) => (k > 0 && names.some((p) => same(p, n)) ? "" : n)) } : v)),
      });
      return;
    }
    const mine = ridersOf(x);
    let add = names.filter((n) => !mine.some((m) => same(m, n)));
    let seating: string[] | null = null;
    if (isOwnVehicle(x.mode)) {
      const seats = [...seatPlan(x, mine).seats], fit: string[] = [];
      for (let k = 1; k < seats.length && fit.length < add.length; k++) {
        if (!seats[k]) { seats[k] = add[fit.length]; fit.push(seats[k]); }
      }
      if (x.seats == null) for (const n of add.slice(fit.length)) { seats.push(n); fit.push(n); }
      add = fit; seating = seats;
    }
    if (!add.length) return;
    const assignments = Object.fromEntries(Object.entries(base).filter(([n]) => !add.some((p) => same(p, n))));
    for (const n of add) assignments[n] = x.id;
    set({ assignments, transports: seating ? t.transports.map((v) => (v.id === x.id ? { ...v, seating: seating! } : v)) : t.transports });
  }
  // Primera plaça lliure d'un cotxe o furgoneta; la de qui condueix, l'última.
  const freeSeat = (x: TripTransport) => {
    const { seats } = seatPlan(x, people.filter((n) => assignmentOf(t, n) === x.id));
    const i = seats.findIndex((n, k) => k > 0 && !n);
    return i > 0 ? i : x.seats == null ? seats.length : seats[0] ? -1 : 0;
  };
  // Primera plaça lliure de passatger (-1 si és ple).
  const passengerSeat = (x: TripTransport) => {
    const { seats } = seatPlan(x, ridersOf(x));
    const i = seats.findIndex((n, k) => k > 0 && !n);
    return i > 0 ? i : x.seats == null ? Math.max(1, seats.length) : -1;
  };
  // Qui condueix és de fora del grup (un taxi, un runner): només se n'escriu el
  // nom. Qui conduïa passa a ser passatger.
  function setExternal(x: TripTransport, on: boolean) {
    setTransport(x.id, { external: on || undefined, driver: "", seating: (x.seating || []).map((n, i) => (i === 0 ? "" : n)) });
  }
  // Parades d'un vehicle.
  const newStopId = () => "s" + crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  // Les parades sumen la seva estona al viatge: la sortida es torna a calcular.
  function setStops(id: string, change: (l: TripStop[]) => TripStop[]) {
    auto.current.add(id);
    setT((p) => ({ ...p, transports: p.transports.map((x) => (x.id === id ? { ...x, stops: change(x.stops || []) } : x)) }));
  }
  // La mateixa parada (lloc i estona) als altres vehicles propis: es marca o
  // es desmarca. Marcada, hi ha una còpia a cada vehicle, amb id
  // "<parada>~<vehicle>", que segueix els canvis. Qui hi puja no es copia.
  function shareRow(x: TripTransport, st: TripStop): ReactNode {
    const others = t.transports.filter((y) => y.id !== x.id && isOwnVehicle(y.mode));
    if (!others.length) return null;
    const root = rootOf(st.id);
    const on = sharedWith(st.id).length > 1;
    const toggle = () => {
      for (const y of t.transports) if (isOwnVehicle(y.mode)) auto.current.add(y.id);
      setT((p) => ({ ...p, transports: p.transports.map((y) => {
        if (!isOwnVehicle(y.mode)) return y;
        const l = y.stops || [];
        if (on) return y.id === x.id && st.id !== root ? y : { ...y, stops: l.filter((v) => rootOf(v.id) !== root || v.id === st.id) };
        if (y.id === x.id) return y;
        return { ...y, stops: [...l, { id: `${root}~${y.id}`, place: st.place, minutes: st.minutes, kind: st.kind, people: [] }] };
      }) }));
    };
    return (
      <div className="te-share-row">
        <button type="button" className={"te-share" + (on ? " on" : "")} aria-pressed={on} onClick={toggle}>
          <PlaceDot icon="meet" /><span>Afegeix també als altres vehicles</span>{on && <Icon name="check" />}
        </button>
      </div>
    );
  }
  // Una parada nova que es tanca sense haver-hi posat res (ni lloc, ni gent, ni
  // una altra estona, ni compartir-la) no es queda: com si no s'hagués creat.
  const fresh = useRef(new Set<string>());
  const lastPanel = useRef(panel);
  useEffect(() => {
    const was = lastPanel.current;
    lastPanel.current = panel;
    if (was?.kind !== "stop" || !was.stop || (panel?.kind === "stop" && panel.stop === was.stop) || !fresh.current.has(was.stop)) return;
    fresh.current.delete(was.stop);
    const x = t.transports.find((y) => y.id === was.id), st = x?.stops?.find((v) => v.id === was.stop);
    if (x && st && !known(st.place) && !st.people.length && st.minutes === REST_MINUTES && sharedWith(st.id).length < 2) setStops(x.id, (l) => l.filter((v) => v.id !== st.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel]);
  // Una parada nova, directament. Amb 0 minuts és passar a recollir algú.
  function addStop(x: TripTransport) {
    const st: TripStop = { id: newStopId(), kind: "rest", place: EMPTY_PLACE, minutes: REST_MINUTES, people: [] };
    fresh.current.add(st.id);
    setStops(x.id, (l) => [...l, st]);
    setPanel({ kind: "stop", id: x.id, stop: st.id });
  }
  const setStop = (x: TripTransport, sid: string, patch: Partial<TripStop>) => {
    const full = { ...patch, ...(patch.minutes != null ? { kind: (patch.minutes > 0 ? "rest" : "pickup") as StopKind } : {}) };
    setStops(x.id, (l) => l.map((st) => (st.id === sid ? { ...st, ...full } : st)));
    // Una parada compartida: el lloc i l'estona, iguals a tots els vehicles (qui hi puja, no).
    const { people: _people, ...same } = full;
    void _people;
    const group = sharedWith(sid).filter((y) => y.id !== x.id);
    if (!group.length || !Object.keys(same).length) return;
    for (const y of group) auto.current.add(y.id);
    setT((p) => ({ ...p, transports: p.transports.map((y) => (group.some((g) => g.id === y.id) ? { ...y, stops: (y.stops || []).map((v) => (rootOf(v.id) === rootOf(sid) ? { ...v, ...same } : v)) } : y)) }));
  };
  const known = (p: TripPlace) => !!(p.name || p.address || p.city);
  // El lloc d'un bolo es diu «Actuació», com al mapa.
  const gigOf = (p: TripPlace) => [ends.toConcert, ends.fromConcert].find((c) => c && !p.custom && p.name === concertPlace(c).name && p.address === concertPlace(c).address) || null;
  // Un lloc del full de ruta (l'actuació, el pàrquing, la descàrrega...): de
  // títol, el bolo i el poble; a sota, quin lloc és.
  const sheetSpot = (p: TripPlace) => {
    const g = gigOf(p);
    if (g) return { c: g, name: gigPlace(g).name };
    const c = [ends.toConcert, ends.fromConcert].find((v) => v && isSpot(p, v));
    const s = c && ((c.spots || []).find((v) => v.address === p.address && v.name === p.name) || (c.spots || []).find((v) => v.address === p.address));
    return c && s ? { c, name: s.name || "Lloc" } : null;
  };
  // L'allotjament i els àpats es diuen pel que són, amb el nom i l'adreça a sota;
  // un altre lloc, com s'hi hagi posat.
  const named = (p: TripPlace): TripPlace => (p.goal || !p.address || gigOf(p) || ![ends.toConcert, ends.fromConcert].some((c) => c?.hotel?.address === p.address) ? p : { ...p, goal: "hotel" });
  const label = (p: TripPlace) => { const n = named(p), sp = n.goal ? null : sheetSpot(p); return sp ? concertPlace(sp.c).name : placeLabel(n); };
  const placeSub = (p: TripPlace, what: string) => { const n = named(p), sp = n.goal ? null : sheetSpot(p); return sp ? `${sp.name} del full de ruta` : (goalName(n) && placeDetail(n)) || what; };
  const photo = (n: string) => data.photos?.[n] || data.photos?.[Object.keys(data.photos || {}).find((k) => normalize(k) === normalize(n)) || ""] || undefined;

  // A un vehicle: a la primera plaça lliure, si en té.
  const sendTo = (name: string, x: TripTransport) => { const i = isOwnVehicle(x.mode) ? freeSeat(x) : -1; if (i >= 0) seat(x, i, name); else assign(name, x.id); };
  const transportName = (x: TripTransport) => transportLabel(t, x);
  const whereIs = (name: string) => {
    const a = placeOf(name), x = t.transports.find((v) => v.id === a);
    return a === ON_OWN ? "pel seu compte" : a === NOT_GOING ? "no fa el viatge" : x ? transportName(x) : "";
  };
  const ridersOf = (x: TripTransport) => people.filter((n) => assignmentOf(t, n) === x.id);
  const byId = (id: string) => t.transports.find((x) => x.id === id) || null;

  // El lloc de cada vehicle: d'on surt (anada) o on arriba (tornada).
  const vehiclePlace = (x: TripTransport) => (
    <PlaceField label={back ? "Punt d'arribada" : "Punt de trobada"} concertId={back ? null : t.fromConcertId} not={back ? t.fromConcertId : null} data={data} date={x.departDate || t.arriveDate} linkEvents={!!t.routeId}
      near={t.transports.filter((v) => v.id !== x.id).map((v) => (back ? v.to : v.from)).filter((p): p is TripPlace => !!p).map((p) => ({ ...p, custom: undefined }))}
      place={back ? goal(x) : x.from ? { ...x.from, custom: true } : ends.from}
      onChange={(id, p) => {
        // Dins d'una ruta, triar un altre esdeveniment vol dir anar-hi tothom.
        if (back) { if (id) setDestination(id, p); else setTransport(x.id, { to: { ...p, custom: undefined } }); return; }
        // Un altre esdeveniment d'origen val per a tot el viatge.
        if (id !== t.fromConcertId) set({ fromConcertId: id, transports: t.transports.map((v) => (v.id === x.id ? { ...v, from: undefined } : v)) });
        else setTransport(x.id, { from: id && !p.custom && !ends.from.custom ? undefined : { ...p, custom: undefined } });
      }}>{null}</PlaceField>
  );

  // Cada vehicle, com a la targeta: el recorregut (hores i llocs) i els seients.
  const card = (x: TripTransport) => {
    const m = modeMeta(x.mode), own = isOwnVehicle(x.mode), riders = ridersOf(x);
    const plan = own ? seatPlan(x, riders) : null;
    const from = point(x), to = goal(x), min = road(x), rest = restMinutes(x);
    const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min + rest) : null;
    const day = (d: string) => (d && d !== (back ? t.date : t.arriveDate) ? ` · ${formatDateShort(d)}` : "");
    const name = transportName(x), stops = own ? x.stops || [] : [], times = stopTimes(x);
    const timeBtn = (time: string, what: string) => (
      <button type="button" className={"te-time" + (lateness(x) ? " " + lateness(x)!.kind : "")} aria-label={`${what}: ${time || "per posar"}`} aria-expanded={isOwnVehicle(x.mode) ? tip?.id === x.id : undefined}
        onClick={(e) => {
          if (!isOwnVehicle(x.mode)) { editTime(x); return; }
          const r = e.currentTarget.getBoundingClientRect();
          setTip(tip?.id === x.id ? null : { id: x.id, left: r.left, top: r.bottom + 8, up: r.bottom + 300 > window.innerHeight, bottom: window.innerHeight - r.top + 8, edit: false });
        }}>{time || "--:--"}</button>
    );
    const placeBtn = (p: TripPlace, what: string, empty: string) => (
      <button type="button" className="te-place" onClick={() => setPanel({ kind: "place", id: x.id })}>
        <b className={known(p) ? "" : "te-missing"}>{known(p) ? label(p) : empty}</b><span>{known(p) ? placeSub(p, what) : what}{day(x.departDate)}</span>
      </button>
    );
    // El destí (o, a la tornada, d'on se surt): es canvia tocant-lo aquí mateix.
    // A l'anada d'un bolo, el de cada vehicle (vegeu goalPanel).
    const issue = goalIssue(t, x, data.concerts);
    const endBtn = (p: TripPlace, what: string) => (
      <button type="button" className="te-place" onClick={() => setPanel(!back && ends.toConcert ? { kind: "goal", id: x.id } : { kind: "dest" })}>
        <b className={known(p) ? "" : "te-missing"}>{known(p) ? label(p) : back ? "Tria d'on surten" : issue ? "Destí per definir" : "Tria el destí"}</b>
        <span className={issue ? "te-warn" : undefined}>{issue === "address" ? "Falta l'adreça" : issue ? "El lloc ja no és al full de ruta" : known(p) ? placeSub(p, what) : what}</span>
      </button>
    );
    // Les parades, entre la sortida i l'arribada.
    const stopRows = stops.map((st) => (
      <li key={st.id}>
        <span className="te-time static">{times[st.id] || ""}</span><span className="te-dot stop" />
        <button type="button" className="te-place" onClick={() => setPanel({ kind: "stop", id: x.id, stop: st.id })}>
          <b className={known(st.place) ? "" : "te-missing"}>{known(st.place) ? label(st.place) : "Tria on és la parada"}</b>
          <span>{[st.minutes > 0 ? `Parada · ${formatMinutes(st.minutes)}` : "Sense aturar-se", st.people.length ? `${back ? "baixa" : "puja"} ${st.people.join(", ")}` : ""].filter(Boolean).join(" · ")}</span>
        </button>
        <button type="button" className="te-stop-x" aria-label={`Treu la parada${known(st.place) ? " de " + label(st.place) : ""}`} onClick={() => setDropStop({ id: x.id, stop: st.id })}><Icon name="x" /></button>
      </li>
    ));
    const driverSeat = (i: number) => own && i === 0;
    const seatBtn = (n: string, i: number) => {
      if (!n) return (
        <button key={i} type="button" className="te-seat free" aria-label={driverSeat(i) ? "Tria qui condueix" : "Plaça lliure: tria qui hi va"} onClick={() => setPanel({ kind: "people", id: x.id, riders: own && !driverSeat(i) })}>
          <i aria-hidden="true">{driverSeat(i) ? <Icon name="wheel" /> : <Plus />}</i><small>{driverSeat(i) ? "Conductor" : "Lliure"}</small>
        </button>
      );
      const ext = driverSeat(i) && !!x.external, pic = ext ? undefined : photo(n);
      return (
        <button key={i} type="button" className={"te-seat" + (driverSeat(i) ? " drv" : "") + (pic ? " pic" : "")} title={driverSeat(i) ? (ext ? "Condueix (extern)" : "Condueix") : undefined}
          onClick={() => setPanel(ext ? { kind: "people", id: x.id } : { kind: "person", name: n })}>
          <i aria-hidden="true">{pic ? <Face name={n} photo={pic} /> : driverSeat(i) ? <Icon name="wheel" /> : initials(n)}{pic && driverSeat(i) && <span className="te-wheel"><Icon name="wheel" /></span>}</i>
          <small title={n}>{compact(n)}{!ext && you(n)}</small>
        </button>
      );
    };
    return (
      <article key={x.id} id={"veh-card-" + x.id} className="te-car">
        <div className="te-car-head">
          <span className="te-car-ic" aria-hidden="true"><Icon name={m.icon} /></span>
          <div className="te-car-name">{name}<span>{x.name ? m.label : ""}{x.name && plan && x.seats != null ? " · " : ""}{plan && x.seats != null ? `${plan.seats.filter(Boolean).length + plan.left.length} de ${x.seats} places` : ""}</span></div>
          <button type="button" className="te-round" aria-label={`Opcions de ${name}`} onClick={() => setPanel({ kind: "car", id: x.id })}><Dots /></button>
        </div>
        <ol className="te-steps">
          {back ? (
            <>
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot end" />{propose ? <span className="te-place"><b>{label(from)}</b><span>{placeSub(from, "Sortida cap a casa")}</span></span> : endBtn(from, "Sortida cap a casa")}</li>
              {stopRows}
              <li>{own ? <span className="te-time static">{x.arriveTime || eta?.time || "--:--"}</span>
                : <button type="button" className="te-time" aria-label={`Hora d'arribada: ${x.arriveTime || "per posar"}`} onClick={() => editTime(x, true)}>{x.arriveTime || "--:--"}</button>}<span className="te-dot" />{placeBtn(to, eta ? "Arribada aproximada" : "Punt d'arribada", "Tria on arriba")}</li>
            </>
          ) : (
            <>
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot" />{placeBtn(from, "Punt de trobada", "Tria el punt de trobada")}</li>
              {stopRows}
              <li>
                {propose && own ? <span className="te-time static">{t.arriveTime || "--:--"}</span>
                  : <button type="button" className="te-time" aria-label={`Hora d'arribada: ${x.arriveTime || t.arriveTime || "per posar"}`} onClick={() => editTime(x, true)}>{x.arriveTime || t.arriveTime || "--:--"}</button>}
                <span className="te-dot end" />{endBtn(to, ends.toConcert && t.arriveTime === defaultArrival(ends.toConcert).time ? "Arribada del full de ruta" : "Arribada")}
              </li>
            </>
          )}
        </ol>
        {lateNote(x)}
        {own && <button type="button" className="te-add-stop" onClick={() => addStop(x)}><Plus /> Afegeix una parada</button>}
        {own && (
          <div className="te-road">
            {!pointReady(x) ? "Els km i la durada surten sols quan hi ha les dues adreces."
              : x.kmKey !== keyOf(x) ? "Calculant la ruta…"
              : x.km == null ? "No s'ha pogut calcular la ruta."
              : `${x.kmSource === "aprox" ? "≈ " : ""}${x.km} km · ${x.minutes != null ? formatMinutes(x.minutes) : ""}${rest ? ` + ${formatMinutes(rest)} de parada` : ""}${x.departTime && !back && auto.current.has(x.id) ? " · hora calculada" : ""}`}
            {/* Calcula els km i la durada quan canvia un lloc o una parada. */}
            <div hidden><RoadInfo from={from} via={routeVia(x)} to={to} ready={pointReady(x)} value={x} onChange={(v) => rawSetT((p) => ({ ...p, transports: p.transports.map((y) => (y.id === x.id ? { ...y, ...v } : y)) }))} /></div>
          </div>
        )}
        {x.notes && <div className="te-note">{x.notes}</div>}
        {!!x.tickets?.length && <div className="te-note">{x.tickets.length === 1 ? "1 bitllet" : `${x.tickets.length} bitllets`}</div>}
        <div className="te-seats">
          {plan ? <>{[0, ...plan.seats.map((n, i) => i).filter((i) => i > 0 && plan.seats[i]), ...plan.seats.map((n, i) => i).filter((i) => i > 0 && !plan.seats[i])].map((i) => seatBtn(plan.seats[i], i))}{plan.left.map((n, k) => seatBtn(n, plan.seats.length + k))}{x.seats == null && seatBtn("", plan.seats.length)}</>
            : <>{riders.map((n, i) => seatBtn(n, i + 1))}{seatBtn("", riders.length + 1)}</>}
        </div>
        {plan && plan.left.length > 0 && <div className="trip-place-hint warn">Hi ha més gent que places. Sense plaça: {plan.left.join(", ")}.</div>}
      </article>
    );
  };

  // Qui encara no va enlloc, i a sota qui va pel seu compte o no fa el viatge.
  const loose = people.filter((n) => { const a = placeOf(n); return !a || a === ON_OWN || a === NOT_GOING; });
  // La tornada que ve just després d'un tram a sopar o a dormir surt d'allà.
  const fromStay = back && !!pair[order[order.indexOf(tab) - 1]]?.to?.stay;
  const destName = back
    ? (ends.fromConcert && !fromStay ? concertShortName(ends.fromConcert) : placeLabel(ends.from)) || "Tria d'on surten"
    : (ends.toConcert ? concertShortName(ends.toConcert) : placeLabel(ends.to)) || "Tria el destí";
  // Una tornada que surt d'un altre lloc no surt del bolo.
  const posterGig = back ? (fromStay ? null : ends.fromConcert) : ends.toConcert;
  const posterPlace = back ? ends.from : ends.to;
  // Els horaris que es poden consultar mentre s'edita: els del bolo on es va o d'on es torna.
  const scheduleGig = back ? ends.fromConcert : ends.toConcert || ends.fromConcert;

  // La bombolla de l'hora de sortida: el càlcul i un llapis per canviar-la.
  function timeTip(): ReactNode {
    const x = tip && byId(tip.id);
    if (!tip || !x) return null;
    const at = !back ? suggested(x) : null, min = road(x), rest = restMinutes(x), sync = syncMinutes(x);
    // Editant l'hora: una finestra al mig de la pantalla, amb les rodes.
    if (tip.edit) {
      const c = ends.toConcert, own = isOwnVehicle(x.mode), due = tip.arrive && own && c ? defaultArrival(c) : null;
      const reset = (time: string, icon: "clock" | "file", text: string, onClick: () => void) => (
        <button type="button" className="te-reset" onClick={onClick}><Icon name={icon} /><span>{text}</span><b>{time}</b></button>
      );
      // L'arribada d'un tren, un avió o un bus: només l'hora, i només la seva.
      if (tip.arrive && !own) return (
        <WheelPicker kind="time" title="Hora d'arribada" sub={transportName(x)} time={x.arriveTime} suggest={x.departTime || t.arriveTime}
          onDone={(_, h) => setTransport(x.id, { arriveTime: h })} onClear={x.arriveTime ? () => setTransport(x.id, { arriveTime: "" }) : undefined} onClose={() => setTip(null)} />
      );
      if (tip.arrive) return (
        <WheelPicker kind="datetime" title="Hora d'arribada" date={t.arriveDate} time={t.arriveTime} base={t.arriveDate}
          links={(d, h, put) => due?.time && (due.time !== h || due.date !== d) ? reset(due.time, "file", "Torna a l'hora del full de ruta", () => put(due.date, due.time)) : null}
          onDone={(d, h) => { if (d === t.arriveDate && h === t.arriveTime) return; follow(); set({ arriveDate: d, arriveTime: h, transports: moveDeparts(t.arriveDate, d) }); }} onClose={() => setTip(null)} />
      );
      return (
        <WheelPicker kind="datetime" title={back ? "Sortida" : "Hora de sortida"} date={x.departDate} time={x.departTime} base={back ? t.date : t.arriveDate}
          sub={own ? undefined : transportName(x)} fixDay={back ? nightDate : undefined} note={(d, h) => lateNote({ ...x, departDate: d, departTime: h })}
          links={(d, h, put) => at && (at.time !== h || at.date !== d) ? reset(at.time, "clock", "Torna a l'hora recomanada", () => put(at.date, at.time)) : null}
          onDone={(d, h) => {
            if (d === x.departDate && h === x.departTime) return;
            // Triar la recomanada la torna a deixar automàtica.
            if (at && d === at.date && h === at.time) { auto.current.add(x.id); setTransport(x.id, { departDate: d, departTime: h }); }
            else setTime(x, { departDate: d, departTime: h });
          }} onClose={() => setTip(null)} />
      );
    }
    const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min + rest) : null;
    const left = Math.max(8, Math.min(tip.left - 12, window.innerWidth - 308));
    const row = (k: string, v: ReactNode, strong = false) => <div className={strong ? "sum" : ""}><span>{k}</span><b>{v}</b></div>;
    return (
      <>
        <div className="te-tip-scrim" onClick={() => setTip(null)} />
        <div className="te-tip" ref={tipBox} role="dialog" aria-label="Hora de sortida" style={tip.up ? { left, bottom: tip.bottom } : { left, top: tip.top }}>
          <div className="te-tip-head">
            <span><small>{back ? "Sortida" : "Hora de sortida"}</small><b>{x.departTime || "--:--"}</b></span>
            <button type="button" className="te-round te-tip-edit" aria-label="Canvia l'hora" aria-pressed={tip.edit}
              onClick={() => { if (back && mirror) { setTip(null); setPanel({ kind: "backtime" }); } else setTip({ ...tip, edit: true }); }}><Icon name="pencil" /></button>
          </div>
          {lateNote(x)}
          {!back && (min == null
            ? <p className="te-tip-note">{pointReady(x) ? "Calculant la ruta…" : "Quan hi hagi el punt de trobada, es calcularà sola."}</p>
            : <>
                <div className="te-calc">
                  {row("Carretera", formatMinutes(min))}
                  {rest > 0 && row("Parades", formatMinutes(rest))}
                  {row("Marge", formatMinutes(timeWithMargin(min) - min))}
                  {sync.extra > 0 && row("Coincidir a la parada", formatMinutes(sync.extra))}
                </div>
                {at && (
                  <div className="te-tip-sum">
                    <span>Hora de sortida recomanada</span>
                    <b>{at.time}{at.date !== t.arriveDate ? ` (${formatDateShort(at.date)})` : ""}</b>
                    <small>Arribada {t.arriveTime} − {formatMinutes(timeWithMargin(min) + rest + sync.extra)}</small>
                  </div>
                )}
              </>)}
          {back && min != null && (
            <>
              <div className="te-calc">
                {row("Carretera", formatMinutes(min))}
                {rest > 0 && row("Parades", formatMinutes(rest))}
              </div>
              {eta && (
                <div className="te-tip-sum">
                  <span>Arribada aproximada</span>
                  <b>{eta.time}{eta.date !== x.departDate ? ` (${formatDateShort(eta.date)})` : ""}</b>
                  <small>Sortida {x.departTime} + {formatMinutes(min + rest)}</small>
                </div>
              )}
            </>
          )}
        </div>
      </>
    );
  }

  // Quantes places té un cotxe o una furgoneta, comptant qui condueix. Els
  // d'abans sense places dites no tenen límit fins que se n'hi posen.
  const seatsField = (x: TripTransport) => {
    const n = x.seats ?? defaultSeats(x.mode) ?? 1;
    return (
      <>
        <div className="te-label">Places, amb qui condueix</div>
        <div className="te-stepper">
          <button type="button" aria-label="Una plaça menys" disabled={x.seats === 1} onClick={() => setTransport(x.id, { seats: x.seats == null ? n : Math.max(1, n - 1) })}>−</button>
          <output aria-live="polite">{x.seats ?? "—"}</output>
          <button type="button" aria-label="Una plaça més" disabled={x.seats === MAX_SEATS} onClick={() => setTransport(x.id, { seats: x.seats == null ? n : Math.min(MAX_SEATS, n + 1) })}>+</button>
        </div>
      </>
    );
  };
  // On va un vehicle de l'anada: un dels llocs del full de ruta, que hi queda
  // vinculat (si allà en canvia l'adreça, aquí també), o una altra adreça, que
  // només es desa en aquest vehicle.
  function goalPanel(x: TripTransport, p: Extract<Panel, { kind: "goal" }>): ReactNode {
    const c = ends.toConcert;
    if (!c) return null;
    const at = concertPlace(c).address;
    const spots: { id: string; name: string; address: string; icon: PlaceIcon; color?: LlocColor }[] = [
      { id: GIG_SPOT, name: c.gig?.name || "Actuació", address: at, icon: c.gig?.icon || "gig", color: c.gig?.color },
      ...(c.lloc || []).map((s) => ({ id: s.id, name: s.name, address: s.address, color: s.color, icon: (s.icon || (s.parking ? "parking" : llocKind(s.name) === "descarrega" ? "load" : "dot")) as PlaceIcon })),
    ];
    // Els viatges d'abans porten l'adreça copiada: es marca el lloc que la té.
    const cur = x.toSpot ? x.toSpot : x.to ? "" : !t.to.custom ? GIG_SPOT : spots.find((s) => s.address && s.address === t.to.address)?.id || "";
    const other = !!p.other || (!x.toSpot && !cur), gone = goalIssue(t, x, data.concerts) === "spot";
    // Si canvia el lloc, l'hora de sortida es torna a calcular.
    const go = (patch: Partial<TripTransport>) => { if (isOwnVehicle(x.mode)) auto.current.add(x.id); setTransport(x.id, patch); };
    return (
      <Sheet title="On va?" tall={other} sub={p.next ? undefined : transportName(x)} step={p.next ? <Steps at={4} mode={x.mode} back={back} done={stepsDone(x)} go={(n) => goStep(x.id, n)} /> : undefined} onClose={() => setPanel(null)}>
        {gone && !p.other && <div className="te-late just" role="status"><Icon name="alert" /><span>El lloc on anava s&apos;ha tret del full de ruta. Tria&apos;n un altre.</span></div>}
        {spots.map((s) => (
          <button key={s.id} type="button" className="te-opt" aria-pressed={!other && cur === s.id} onClick={() => { go({ toSpot: s.id, to: undefined }); setPanel({ ...p, other: false }); }}>
            <span className="te-car-ic"><PlaceDot icon={s.icon} gig={s.id === GIG_SPOT} color={s.color} /></span>
            <span><b>{s.name}</b><small className={s.address ? undefined : "te-warn"}>{s.address || "Falta l'adreça"}</small></span>
          </button>
        ))}
        <button type="button" className="te-opt" aria-pressed={other} onClick={() => setPanel({ ...p, other: true })}>
          <span className="te-car-ic"><Icon name="pin" /></span><span><b>Altra adreça</b><small>Només per a aquest vehicle</small></span>
        </button>
        {other && (
          <PlaceInputs place={x.to || (t.to.custom && !x.toSpot && !cur ? t.to : EMPTY_PLACE)} places={data.places}
            onChange={(v) => go(known(v) ? { to: { ...v, custom: undefined }, toSpot: undefined } : { to: undefined, toSpot: x.toSpot || GIG_SPOT })} />
        )}
        <div className={"te-sheet-foot" + (p.next ? " te-foot-two" : "")}>
          {p.next && <button type="button" className="btn-outline" onClick={() => goStep(x.id, 3)}>Enrere</button>}
          <button type="button" className="btn-save" onClick={finish}>Fet</button>
        </div>
      </Sheet>
    );
  }

  // La tornada d'un bolo: una hora de matinada (abans de les 6) és la nit
  // després del bolo, així que el dia passa sol a l'endemà; i, si es torna a
  // una hora de vespre, torna al dia del bolo. Si es canvia el dia a mà, mana.
  const nightDate = (cur: string, d: string, h: string) => {
    if (!gig || realDate(gig) !== gig.date || !h || d !== cur) return d;
    const nx = addDays(gig.date, 1);
    if (d !== gig.date && d !== nx) return d;
    return h < "06:00" ? nx : gig.date;
  };
  // El contingut de cada panell.
  function sheet(): ReactNode {
    if (!panel) return null;
    const done = <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => setPanel(null)}>Fet</button></div>;
    const closeIt = () => setPanel(null);
    if (panel.kind === "backtime") {
      return (
        <WheelPicker kind="datetime" title="Hora de tornada" sub="La mateixa per a tots els cotxes i furgonetes." date={when.date || t.date} time={when.time} base={t.date}
          fixDay={nightDate} onDone={(date, time) => setWhen({ date, time })} onClose={() => setPanel(null)} />
      );
    }
    if (panel.kind === "leg") {
      const bi = order.indexOf("back"), prev = pair[order[bi - 1]];
      if (!prev) return null;
      const endGig = findConcert(data.concerts, prev.toConcertId);
      const day = endGig ? realDate(endGig) : prev.arriveDate || prev.date;
      const inChain = new Set(order.map((k) => pair[k]?.toConcertId).filter(Boolean));
      const week = (d: string) => d >= day && Date.parse(d) - Date.parse(day) <= 7 * 86400000;
      const gigs = data.concerts.filter((c) => c.status !== "cancel·lat" && !inChain.has(c.id) && week(c.date)).sort(compareConcerts);
      // L'allotjament i els restaurants del full de ruta, si tenen adreça i no és on ja s'és.
      const sheetGig = endGig || findConcert(data.concerts, prev.fromConcertId || pair.back?.fromConcertId || null), h = sheetGig?.hotel;
      const away = (p: TripPlace) => !!p.address && (!!endGig || p.address !== prev.to.address);
      const beds: TripPlace[] = h ? [{ name: h.name, address: h.address, city: "", goal: "hotel" as const, ...(h.lat != null && h.lon != null ? { lat: h.lat, lon: h.lon } : {}) }].filter(away) : [];
      const tables = (sheetGig?.meals || []).filter(away);
      const option = (p: TripPlace, i: number) => (
        <button key={p.goal! + i} type="button" className="te-opt" onClick={() => addLeg({ place: p })}>
          <span className="te-car-ic">{p.goal === "hotel" ? <PlaceDot icon="hotel" /> : <Icon name="utensils" />}</span>
          <span><b>{p.goal === "hotel" ? p.name || goalName(p) : [goalName(p), p.name].filter(Boolean).join(" · ")}</b>{p.address !== p.name && <small>{p.address}</small>}</span>
        </button>
      );
      return (
        <Sheet title="Afegeix un tram" onClose={closeIt}>
          <Way stops={[...order.slice(0, bi).map((k) => ({ key: k, name: tabName(k), icon: legIcon(k) })), { key: "+", name: "Tram nou", icon: <Plus />, now: true }, { key: "back", name: tabName("back"), icon: legIcon("back") }]} />
          <div className="te-label">A un altre esdeveniment</div>
          {gigs.map((c) => (
            <button key={c.id} type="button" className="te-opt" onClick={() => addLeg({ gig: c })}>
              <span className="te-car-ic"><PlaceDot icon="gig" /></span>
              <span><b>{concertShortName(c)}</b><small>{capitalize(formatDateShort(c.date))}{c.venue ? " · " + c.venue : ""}</small></span>
            </button>
          ))}
          {!gigs.length && <p className="te-sub">No hi ha cap altre esdeveniment fins a una setmana després.</p>}
          {beds.length > 0 && <><div className="te-label">A dormir</div>{beds.map(option)}</>}
          {tables.length > 0 && <><div className="te-label">A menjar</div>{tables.map(option)}</>}
          <button type="button" className="te-opt te-opt-other" onClick={() => addLeg({ place: EMPTY_PLACE })}>
            <span className="te-car-ic"><Icon name="pin" /></span><b>Un altre lloc</b>
          </button>
        </Sheet>
      );
    }
    if (panel.kind === "schedule") {
      const c = scheduleGig;
      return (
        <Sheet title="Horaris" sub={c ? `${concertShortName(c)} · ${formatDateShort(c.date)}` : undefined} onClose={closeIt}>
          {c?.schedule.length ? <PhaseList schedule={c.schedule} /> : <p className="te-empty">Encara no hi ha horaris</p>}
        </Sheet>
      );
    }
    if (panel.kind === "dest") return (
      <Sheet title={back ? "D'on surten" : "Destí"} tall onClose={closeIt}>
        {back ? (
          <PlaceField label="Punt de partida" concertId={t.fromConcertId} place={t.from} data={data} date={t.date} linkEvents={false} gigOnly onChange={(_, from) => set({ from })}>{null}</PlaceField>
        ) : (
          <PlaceField label="Destí" concertId={t.toConcertId} place={t.to} data={data} date={t.arriveDate} linkEvents={!!t.routeId} gigOnly lloc onChange={setDestination}>{null}</PlaceField>
        )}
        {done}
      </Sheet>
    );
    if (panel.kind === "add") {
      const x = panel.id ? byId(panel.id) : null;
      // Tornant al pas 1, el vehicle ja existeix: triar un altre transport el canvia.
      if (panel.step === 1) return (
        <Sheet title="Com hi aneu?" step={<Steps at={1} mode={x?.mode} back={back} done={stepsDone(x)} go={x ? (n) => goStep(x.id, n) : undefined} />} onClose={closeIt}>
          <div className="te-modes">
            {TRANSPORT_MODES.map((m) => (
              <button key={m.mode} type="button" className={"te-mode" + (soonMode(m.mode) && x?.mode !== m.mode ? " soon" : "")} aria-pressed={x ? m.mode === x.mode : undefined}
                onClick={() => {
                  if (soonMode(m.mode) && x?.mode !== m.mode) { showSoon(`Viatges en ${m.label.toLowerCase()}`); return; }
                  if (x) changeMode(x, m.mode);
                  const id = x ? x.id : addTransport(m.mode);
                  // En un cotxe o una furgoneta, aquí mateix es diu quantes places té.
                  if (isOwnVehicle(m.mode)) setPanel({ kind: "add", step: 1, id }); else goStep(id, 2);
                }}>
                <Icon name={m.icon} />{m.label}{soonMode(m.mode) && x?.mode !== m.mode && <small>Ben aviat</small>}
              </button>
            ))}
          </div>
          {x && isOwnVehicle(x.mode) && seatsField(x)}
          {x && <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => goStep(x.id, 2)}>Següent</button></div>}
        </Sheet>
      );
      if (!x) return null;
      return (
        <Sheet title={back ? "On arriba?" : "D'on surt?"} step={<Steps at={3} mode={x.mode} back={back} done={stepsDone(x)} go={(n) => goStep(x.id, n)} />} tall
          onClose={closeIt}>
          {vehiclePlace(x)}
          <div className="te-sheet-foot te-foot-two">
            <button type="button" className="btn-outline" onClick={() => setPanel({ kind: "people", id: x.id, next: true, riders: isOwnVehicle(x.mode) })}>Enrere</button>
            {!back && ends.toConcert ? <button type="button" className="btn-save" onClick={() => goStep(x.id, 4)}>Següent</button>
              : <button type="button" className="btn-save" onClick={finish}>Fet</button>}
          </div>
        </Sheet>
      );
    }
    if (panel.kind === "person") {
      const n = panel.name, a = placeOf(n), cur = t.transports.find((v) => v.id === a) || null;
      const others = t.transports.filter((v) => v !== cur);
      const now = cur ? `Ara va a ${transportName(cur)}.` : a === ON_OWN ? "Hi va pel seu compte." : a === NOT_GOING ? "No fa aquest viatge." : "Encara no té transport.";
      const pick = (f: () => void) => () => { f(); setPanel(null); };
      return (
        <Sheet title={n + you(n)} sub={now} onClose={closeIt}>
          {others.map((v) => {
            const full = isOwnVehicle(v.mode) && freeSeat(v) < 0;
            return (
              <button key={v.id} type="button" className="te-opt" onClick={pick(() => sendTo(n, v))}>
                <span className="te-car-ic"><Icon name={modeMeta(v.mode).icon} /></span>
                <span><b>{cur ? "Passa a " : "Va a "}{transportName(v)}</b><small>{full ? "Ple: no hi té plaça" : isOwnVehicle(v.mode) && v.seats != null ? `${seatPlan(v, ridersOf(v)).seats.filter(Boolean).length} de ${v.seats} places` : ""}</small></span>
              </button>
            );
          })}
          {cur && isOwnVehicle(cur.mode) && (cur.external || normalize(cur.driver) !== normalize(n)) && (
            <button type="button" className="te-opt" onClick={pick(() => seat(cur, 0, n))}><span className="te-car-ic"><Icon name="wheel" /></span><span><b>Que condueixi</b><small>{cur.driver ? (cur.external ? `En lloc de ${cur.driver}` : `${cur.driver} passa a una altra plaça`) : ""}</small></span></button>
          )}
          {!propose && a !== ON_OWN && <button type="button" className="te-opt" onClick={pick(() => assign(n, ON_OWN))}><span className="te-car-ic"><Icon name="user" /></span><span><b>Hi va pel seu compte</b></span></button>}
          {!propose && a !== NOT_GOING && <button type="button" className="te-opt" onClick={pick(() => assign(n, NOT_GOING))}><span className="te-car-ic"><Icon name="x" /></span><span><b>No fa aquest viatge</b></span></button>}
          {a && <button type="button" className="te-opt" onClick={pick(() => assign(n, ""))}><span className="te-car-ic"><Icon name="hand" /></span><span><b>Torna a «Sense transport»</b></span></button>}
        </Sheet>
      );
    }
    const x = byId(panel.id);
    if (!x) return null;
    const own = isOwnVehicle(x.mode), name = transportName(x);
    // Dues pestanyes: primer qui condueix i després els passatgers, i es pot anar
    // de l'una a l'altra. Primer surten qui ja hi va i qui encara no té transport;
    // a baix, qui va en un altre.
    if (panel.kind === "people") {
      const mine = ridersOf(x), plan = own ? seatPlan(x, mine) : null;
      const drv = plan && !x.external ? plan.seats[0] : "";
      const passengers = mine.filter((n) => !drv || normalize(n) !== normalize(drv));
      const free = !plan || x.seats == null ? Infinity : x.seats - 1 - passengers.length;
      const near = people.filter((n) => !placeOf(n) || placeOf(n) === x.id), far = people.filter((n) => placeOf(n) && placeOf(n) !== x.id);
      const note = (n: string) => (placeOf(n) && placeOf(n) !== x.id ? whereIs(n) : undefined);
      const riders = !own || !!panel.riders;
      const show = (r: boolean) => setPanel({ ...panel, riders: r });
      const togglePassenger = (n: string) => {
        if (passengers.includes(n)) { assign(n, ""); return; }
        const i = own ? passengerSeat(x) : -1;
        if (i > 0) seat(x, i, n); else assign(n, x.id); // ple: hi va igualment, i s'avisa
      };
      const next = () => (!riders ? show(true) : panel.next ? setPanel({ kind: "add", step: 3, id: x.id }) : closeIt());
      const prev = () => (own && riders ? show(false) : goStep(x.id, 1));
      const drivers = (
        <>
          <div className="te-chips">
            {[...near, ...far].map((n) => (
              <Chip key={n} name={n} you={you(n)} photo={photo(n)} note={n !== drv && passengers.includes(n) ? "Passatger" : note(n)} pressed={n === drv} onClick={() => seat(x, 0, n === drv ? "" : n)} />
            ))}
            <button type="button" className="te-chip ext" aria-pressed={!!x.external} onClick={() => setExternal(x, !x.external)}>
              <i aria-hidden="true"><Icon name="wheel" /></i><span>Conductor extern<small>Taxi, runner…</small></span>
            </button>
          </div>
          {x.external && (
            <>
              <label className="form-label" htmlFor={"ext-" + x.id}>Nom del conductor extern</label>
              <input id={"ext-" + x.id} className="field-input form-field te-ext" autoFocus value={x.driver} onChange={(e) => setTransport(x.id, { driver: e.target.value })} />
            </>
          )}
        </>
      );
      return (
        <Sheet title="Qui hi va?" step={panel.next ? <Steps at={2} mode={x.mode} back={back} done={stepsDone(x)} go={(n) => goStep(x.id, n)} /> : undefined} sub={panel.next ? undefined : name} onClose={closeIt}>
          {own && (
            <div className="te-tabs te-who" role="tablist" aria-label="Qui hi va">
              <button type="button" role="tab" aria-selected={!riders} onClick={() => show(false)}>Qui condueix{(drv || (x.external && x.driver)) && <Icon name="check" />}</button>
              <button type="button" role="tab" aria-selected={riders} onClick={() => show(true)}>Passatgers{passengers.length ? ` · ${passengers.length}` : ""}</button>
            </div>
          )}
          {!riders ? drivers : (
            <>
              {free < 0 ? (
                <div className="te-late just" role="status"><Icon name="alert" /><span>Hi ha més gent que places: {passengers.length === 1 ? "1 passatger" : `${passengers.length} passatgers`} i qui condueix, i {x.seats === 1 ? "1 plaça" : `${x.seats} places`}. Es pot desar igualment.</span></div>
              ) : Number.isFinite(free) && <div className="te-label first">{free === 1 ? "1 plaça lliure" : free ? `${free} places lliures` : "Ple"}</div>}
              <div className="te-chips">
                {(() => {
                  // «Tots»: qui encara no té transport, de cop. Si ja hi són tots, en baixen.
                  const group = near.filter((n) => n !== drv), loose = group.filter((n) => !passengers.includes(n));
                  if (group.length < 2) return null;
                  // Tothom ja hi va, o el vehicle ja és ple: queda marcat i, tocant-lo, en baixen.
                  const all = loose.length === 0 || free <= 0;
                  const riding = group.filter((n) => passengers.includes(n));
                  return (
                    <button type="button" className="te-chip te-chip-all" aria-pressed={all} disabled={all && !riding.length}
                      onClick={() => rideAll(x, all ? riding : loose, !all)}>
                      <i aria-hidden="true"><Icon name="user" /></i>
                      <span>Tots<small>{all ? (loose.length ? "Ple · toca per treure'ls" : "Toca per treure'ls") : Number.isFinite(free) && free < loose.length ? `Hi caben ${free} de ${loose.length}` : "Qui encara no té transport"}</small></span>
                    </button>
                  );
                })()}
                {[...near, ...far].filter((n) => n !== drv).map((n) => (
                  <Chip key={n} name={n} you={you(n)} photo={photo(n)} note={note(n)} pressed={passengers.includes(n)} onClick={() => togglePassenger(n)} />
                ))}
              </div>
            </>
          )}
          <div className={"te-sheet-foot" + (panel.next ? " te-foot-two" : "")}>
            {panel.next && <button type="button" className="btn-outline" onClick={prev}>Enrere</button>}
            <button type="button" className="btn-save" onClick={panel.next ? next : closeIt}>{panel.next ? "Següent" : "Fet"}</button>
          </div>
        </Sheet>
      );
    }
    if (panel.kind === "goal") return goalPanel(x, panel);
    if (panel.kind === "stop") {
      const st = (x.stops || []).find((v) => v.id === panel.stop);
      if (!st) return null;
      const riders = ridersOf(x).filter((n) => x.external || !x.driver || normalize(n) !== normalize(x.driver));
      const cands = [...riders, ...people.filter((n) => !placeOf(n))];
      const toggle = (n: string) => {
        const on = st.people.includes(n);
        // Qui encara no té transport, en recollir-lo, ja va en aquest vehicle.
        if (!on && placeOf(n) !== x.id) { const i = own ? passengerSeat(x) : 0; if (i > 0) seat(x, i, n); else assign(n, x.id); }
        setStop(x, st.id, { people: on ? st.people.filter((p) => p !== n) : [...st.people, n] });
      };
      return (
        <Sheet title="Parada" sub={name} tall onClose={closeIt}>
          <div className="te-label first">On és</div>
          <PlaceInputs place={st.place} places={data.places} onChange={(p) => setStop(x, st.id, { place: { ...p, custom: undefined } })} />
          <div className="te-label">Quanta estona</div>
          {/* L'estona, sempre en una línia i d'amplada fixa: els botons no es mouen mai. */}
          <div className="te-stepper te-stepper-fixed">
            <button type="button" aria-label="5 minuts menys" disabled={st.minutes <= 0} onClick={() => setStop(x, st.id, { minutes: Math.max(0, st.minutes - 5) })}>−</button>
            {(() => { const txt = st.minutes > 0 ? formatMinutes(st.minutes) : "Sense aturar-se"; return <output aria-live="polite" className={txt.length > 10 ? "long" : txt.length > 6 ? "mid" : ""}>{txt}</output>; })()}
            <button type="button" aria-label="5 minuts més" onClick={() => setStop(x, st.id, { minutes: Math.min(240, st.minutes + 5) })}>+</button>
          </div>
          <p className="te-sub">{st.minutes > 0 ? `${back ? "S'arriba" : "Se surt"} ${formatMinutes(st.minutes)} ${back ? "més tard" : "abans"}.` : "Per recollir o deixar algú: no s'afegeix temps."}</p>
          <div className="te-label">{back ? "Qui hi baixa" : "Qui hi puja"} <span className="t-dim">(si cal)</span></div>
          {cands.length ? <div className="te-chips">{cands.map((n) => <Chip key={n} name={n} you={you(n)} photo={photo(n)} pressed={st.people.includes(n)} onClick={() => toggle(n)} />)}</div>
            : <p className="te-sub">No hi ha ningú més en aquest vehicle.</p>}
          {shareRow(x, st)}
          {done}
        </Sheet>
      );
    }
    if (panel.kind === "place") return <Sheet title={back ? "Punt d'arribada" : "Punt de trobada"} sub={name} tall onClose={closeIt}>{vehiclePlace(x)}{done}</Sheet>;
    // Les opcions del vehicle: nom, tipus, places, notes, bitllets o treure'l.
    const meta = modeMeta(x.mode), listId = "veh-" + x.id;
    return (
      <Sheet title={name} sub={meta.label} onClose={closeIt}>
        <label className="form-label" htmlFor={"n-" + x.id}>Nom</label>
        <input id={"n-" + x.id} className="field-input form-field" placeholder={meta.nameHint} value={x.name} list={meta.road ? listId : undefined} onChange={(e) => setTransport(x.id, { name: e.target.value, ...(own && data.vehicleSeats?.[e.target.value] ? { seats: data.vehicleSeats[e.target.value] } : {}) })} />
        {meta.road && <datalist id={listId}>{data.vehicles.map((v) => <option key={v} value={v} />)}</datalist>}
        <div className="te-label">Tipus</div>
        <div className="te-modes small">
          {TRANSPORT_MODES.map((m) => (
            <button key={m.mode} type="button" className={"te-mode" + (soonMode(m.mode) && m.mode !== x.mode ? " soon" : "")} aria-pressed={m.mode === x.mode} onClick={() => {
              if (soonMode(m.mode) && m.mode !== x.mode) showSoon(`Viatges en ${m.label.toLowerCase()}`); else changeMode(x, m.mode);
            }}><Icon name={m.icon} />{m.label}{soonMode(m.mode) && m.mode !== x.mode && <small>Ben aviat</small>}</button>
          ))}
        </div>
        {own && seatsField(x)}
        <label className="form-label" htmlFor={"o-" + x.id}>Notes del vehicle</label>
        <textarea id={"o-" + x.id} className="field-input form-field" rows={2} value={x.notes} onChange={(e) => setTransport(x.id, { notes: e.target.value })} />
        {hasTickets(x.mode) && !propose && (
          <TripTickets bandId={data.bandId} tickets={x.tickets || []} onBusy={(d) => setUploading((n) => n + d)}
            onAdd={(k) => { uploadedRef.current.push(k.id); setTickets(x.id, (l) => [...l, k]); }}
            onRemove={(id) => setTickets(x.id, (l) => l.filter((k) => k.id !== id))} />
        )}
        {!base[tab]?.transports.some((v) => v.id === x.id && propose) && <>
          <DeleteButton onClick={() => { removeTransport(x.id); setPanel(null); }}>Eliminar vehicle</DeleteButton>
          <p className="te-sub te-delete-note">La gent torna a «Sense transport».</p>
        </>}
        {done}
      </Sheet>
    );
  }

  const pub = t.published, title = propose ? (propose.edit ? "Canvia el cotxe" : "Proposa un cotxe") : multi ? "Viatges del bolo" : t.id ? "Edita el viatge" : "Nou viatge";
  // Amb molts trams, la pestanya triada sempre es veu sencera.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tabs.current, on = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && on) el.scrollTo({ left: on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2 });
  }, [tab, order.length]);
  const hours = scheduleGig && (
    <button type="button" className="te-hours" aria-haspopup="dialog" aria-label="Veure horaris" onClick={() => setPanel({ kind: "schedule" })}><Icon name="clock" /><span><span className="te-hours-see">Veure </span>horaris</span></button>
  );
  return createPortal(
    <div className="modal-overlay trip-overlay" onClick={(e) => e.stopPropagation()}>
      <div className="modal trip-modal te" role="dialog" aria-modal="true" aria-label={title} onScroll={() => { if (tipRef.current) setTip(null); }}>
        <div className="te-top">
          {propose && <span className="te-round-gap" aria-hidden="true" />}
          <h2 className={propose ? "" : "side"}>{title}</h2>
          {!propose && <SaveButton dirty={dirty || order.some((k) => !!pair[k] && !pair[k]!.id && worth(pair[k]!))} saving={busy} failed={!!error} fresh={!order.some((k) => pair[k]?.id)} wait={uploading > 0 || calculating} help="viatge-desa" onSave={() => void save(undefined, true)} />}
          <button type="button" className="te-round" aria-label="Tanca" onClick={tryClose}><Icon name="x" /></button>
        </div>

        {/* La mateixa capçalera que la fitxa del bolo. */}
        <div className="te-poster">
          {posterGig ? (
            <EventHead city={posterGig.city} venue={posterGig.venue} kind={posterGig.kind} bandName={data.bandName} date={posterGig.date}
              sub={[posterGig.title, posterGig.hour || (posterGig.time ? formatConcertTime(posterGig.time) : "")].filter(Boolean).join(" · ")}>
              <EventPills kind={posterGig.kind} status={posterGig.status} />{hours}
            </EventHead>
          ) : (
            <EventHead city={destName} bandName={data.bandName} date={back ? t.date : t.arriveDate} sub={[back ? "Sortida" : "", goalName(posterPlace) && placeDetail(posterPlace)].filter(Boolean).join(" · ") || "Destí"}>{hours}</EventHead>
          )}
        </div>

        {multi && (
          <div className="te-tabs" role="tablist" ref={tabs}>
            {order.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={busy || uploading > 0} onClick={() => { setTab(k); setPanel(null); setTip(null); setError(""); }}>
                <span className="te-tab-name">{tabName(k)}</span>
                {pair[k]?.published && <span className="te-pub" title="Publicat"><Icon name="check" /></span>}
              </button>
            ))}
            {order.includes("back") && !propose && (
              <button type="button" className="te-tab-add" aria-label="Afegeix un tram" title="Afegeix un tram" disabled={busy || uploading > 0} onClick={() => setPanel({ kind: "leg" })}><Plus /></button>
            )}
          </div>
        )}

        {back && pair.there && pair.back && pair.there.transports.length > 0 && (
          <>
            <button type="button" role="switch" aria-checked={mirror} className="te-mirror te-mirror-sw"
              onClick={() => { if (mirror) setMirror(false); else if ((t.transports.length || Object.keys(t.assignments).length) && shape(derive(pair.there!, t, when)) !== shape(t)) setConfirm("mirror"); else setMirror(true); }}>
              <span className="te-car-ic"><Icon name="road" /></span>
              <span><b>Igual que l&apos;anada, al revés</b>
                <small>{mirror ? "Els mateixos vehicles i la mateixa gent. Si en canvies un, la tornada ja es fa cotxe per cotxe." : "Cada vehicle de la tornada es fa a part."}</small></span>
              <span className="te-switch" aria-hidden="true" />
            </button>
            {mirror && (
              <button type="button" className="te-backtime" onClick={() => setPanel({ kind: "backtime" })}>
                <span className="te-backtime-label">Hora de tornada</span>
                <b>{when.time || "--:--"}</b>
                {when.time && <span className="te-backtime-sub">{capitalize(formatDateFull(when.date || t.date))}</span>}
              </button>
            )}
          </>
        )}
        {canCopy && (
          <button type="button" className="te-mirror" onClick={copyOutbound}>
            <span className="te-car-ic"><Icon name="road" /></span>
            <span><b>Igual que l&apos;anada, al revés</b><small>Els mateixos vehicles i la mateixa gent. Només caldrà posar l&apos;hora.</small></span>
          </button>
        )}

        <div className="te-sec"><h4>Vehicles</h4>{t.transports.length > 0 && <span>{t.transports.length}</span>}</div>
        {t.transports.length > 0 && <div className="te-cars">{t.transports.map(card)}</div>}
        {(!propose || !t.transports.length) && <button type="button" className="te-add" onClick={() => setPanel({ kind: "add", step: 1 })}><Plus /> Afegeix un vehicle</button>}

        {(loose.length > 0 || people.length === 0) && <div className="te-sec"><h4>Sense transport</h4>{loose.length > 0 && <span>{loose.length}</span>}</div>}
        {people.length === 0 ? <div className="te-empty">No hi ha ningú convocat a aquest viatge.</div>
          : loose.length ? (
            <div className="te-loose">
              {loose.map((n) => {
                const a = placeOf(n), pic = photo(n);
                return (
                  <button key={n} type="button" className={"te-seat" + (pic ? " pic" : "") + (a ? " set" : "")} onClick={() => setPanel({ kind: "person", name: n })}>
                    <i aria-hidden="true">{pic ? <Face name={n} photo={pic} /> : initials(n)}</i>
                    <small title={n}><span className="cd-wide-only">{n}</span><span className="cd-narrow-only">{compact(n)}</span>{you(n)}</small>
                    {a && <em>{a === ON_OWN ? "Pel seu compte" : "No fa el viatge"}</em>}
                  </button>
                );
              })}
            </div>
          ) : null}

        {!propose && <><div className="te-sec"><h4><label htmlFor="te-notes">Comentaris</label></h4></div>
        <textarea id="te-notes" className="field-input form-field te-notes" rows={3} placeholder="Material que s'ha de carregar, on es queda la furgoneta…" value={t.notes} onChange={(e) => set({ notes: e.target.value })} />
        </>}
        {!propose && (t.id || tab.startsWith("m")) && (
          <DeleteButton disabled={busy} onClick={() => setConfirm(tab.startsWith("m") ? "leg" : "delete")}>{tab.startsWith("m") ? "Eliminar tram" : `Eliminar viatge ${back ? "de tornada" : "d'anada"}`}</DeleteButton>
        )}

        <div className="trip-credits">Adreces i rutes: ICGC · OSRM (FOSSGIS) · CartoCiudad CC-BY 4.0 scne.es · © OpenStreetMap</div>
        {error && propose && <div className="trip-error" role="alert">{error}</div>}

        {propose && (
          <div className="te-bar">
            <div className="te-bar-btns one">
              <button type="button" className="btn-save" disabled={busy || calculating || !order.some((k) => pair[k]?.transports.length)} onClick={() => save()}>{busy ? "Desant…" : calculating ? "Calculant km…" : propose.edit ? "Desa" : "Proposa"}</button>
            </div>
            <div className="te-state">{propose.edit ? "Els canvis els veu tothom qui hi està convocat." : "El veurà de seguida tothom qui hi està convocat."}</div>
          </div>
        )}
        {!propose && <div className="te-bar">
          {error && <div className="trip-error" role="alert">{error}</div>}
          <div className="te-bar-btns one">
            <button type="button" className={pub ? "btn-outline" : "btn-save"} disabled={busy || uploading > 0 || calculating} onClick={() => save(!pub)}>
              {uploading ? "Pujant bitllets…" : calculating ? "Calculant km…" : pub ? "Despublica" : "Publica"}
            </button>
          </div>
          <div className="te-state">{pub ? "Publicat: el veuen els que fan el viatge." : "Encara no està publicat: els músics no el veuen."}</div>
        </div>}
      </div>
      {timeTip()}
      {sheet()}
      {confirm === "delete" && <ConfirmDialog title={`Eliminar el viatge ${back ? "de tornada" : "d'anada"}`} message={onlyThisTrip} confirmLabel={`Eliminar el viatge ${back ? "de tornada" : "d'anada"}`} busy={busy} onConfirm={remove} onCancel={() => setConfirm("")} />}
      {confirm === "mirror" && <ConfirmDialog title="Igual que l'anada?" message="Es refarà la tornada a partir de l'anada i es perdran els canvis que hi hagis fet." confirmLabel="Refés la tornada" danger={false}
        onConfirm={() => { setConfirm(""); setMirror(true); }} onCancel={() => setConfirm("")} />}
      {dropStop && <ConfirmDialog title="Eliminar la parada" message="Només es treu la parada. El vehicle i qui hi va es queden com estan." confirmLabel="Eliminar la parada" cancelLabel="No, torna enrere"
        onConfirm={() => {
          // L'original d'una parada compartida se n'endú les còpies.
          const sid = dropStop.stop, all = !sid.includes("~");
          for (const y of sharedWith(sid)) auto.current.add(y.id);
          setT((p) => ({ ...p, transports: p.transports.map((y) => ({ ...y, ...(y.stops ? { stops: y.stops.filter((v) => (all ? rootOf(v.id) !== sid : v.id !== sid)) } : {}) })) }));
          setDropStop(null);
        }} onCancel={() => setDropStop(null)} />}
      {confirm === "close" && !propose && <SaveChangesDialog busy={busy} onSave={() => { setConfirm(""); void save(); }} onDiscard={close} onStay={() => setConfirm("")} />}
      {confirm === "close" && propose && <ConfirmDialog message="Els canvis no es desaran." confirmLabel="Surt sense desar" cancelLabel="Cancel·la" onConfirm={close} onCancel={() => setConfirm("")} />}
      {confirm === "leg" && <ConfirmDialog title="Eliminar el tram" message={(pair[tab]?.id ? "S'eliminarà quan desis. " : "") + "Els altres trams del viatge es queden com estan."} confirmLabel="Eliminar el tram" onConfirm={() => { setConfirm(""); removeLeg(tab); }} onCancel={() => setConfirm("")} />}
    </div>,
    document.body
  );
}
