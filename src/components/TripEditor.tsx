"use client";

import Icon from "@/components/Icon";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import RoadInfo from "@/components/RoadInfo";
import TripTickets from "@/components/TripTickets";
import PlaceInputs from "@/components/PlaceInputs";
import ConfirmDialog from "@/components/ConfirmDialog";
import { deleteTripAction, discardTicketsAction, saveTripAction } from "@/app/(app)/rutes/actions";
import { addDays, capitalize, formatDateFull, formatDateShort } from "@/lib/format";
import { normalize } from "@/lib/text";
import {
  ARRIVAL_MARGIN, arrivalPoint, arrivalTime, assignmentOf, blankTransport, compareConcerts, concertPlace, concertShortName, defaultArrival, defaultSeats, EMPTY_PLACE, findConcert, formatMinutes, hasTickets, isOwnVehicle, MAX_SEATS, isReturn, isUsablePlace, kmKeyFor, meetingPoint, modeMeta, NOT_GOING, ON_OWN, outboundOf, placeLabel, realDate, reverseTrip, seatPlan, shiftTime, timeWithMargin, TRANSPORT_MODES,
  tripEnds, tripPeople, type BandTrips, type TransportMode, type Trip, type TripConcert, type TripInput, type TripPlace, type TripTicket, type TripTransport,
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

// El destí o un punt de trobada: lloc, dia i hora. Lligat a un esdeveniment, en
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
  const own = concert ? concertPlace(concert) : null;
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
  const lead = !concert ? [] : [
    ...(place.custom && own ? [{ key: "own", label: own.name, sub: own.address || undefined, pick: () => onChange(concertId, own) }] : []),
    ...(concert.spots || []).filter((s) => !(lloc && concert.hotel && s.address === concert.hotel.address)).map((s, i) => ({
      key: "spot" + i, label: s.name, sub: s.address || undefined,
      pick: () => onChange(concertId, { ...s, custom: true }),
    })),
  ];
  return (
    <div className="trip-place">
      <div className="trip-place-label">{label}</div>
      <PlaceInputs place={shown} places={onlyGig ? [] : [...here.filter((p, i) => p.address && here.findIndex((q) => q.name === p.name && q.address === p.address) === i), ...data.places.filter((p) => !here.some((q) => q.name === p.name && q.address === p.address))]} lead={lead} extra={events} known={isUsablePlace(shown, concert) || isSpot(shown, concert)}
        hint={concert && (place.custom
          ? <button type="button" className="trip-link" onClick={() => onChange(concertId, concertPlace(concert))}>Torna al lloc de l&apos;esdeveniment</button>
          : <span>Lloc de l&apos;esdeveniment del {formatDateShort(concert.date)}</span>)}
        onChange={(p) => onChange(concertId, { ...p, ...(concert ? { custom: true } : {}) })} />
      {children}
    </div>
  );
}

type Tab = "there" | "back";
type Pair = Record<Tab, TripInput | null>;
type Panel =
  | { kind: "dest" } | { kind: "menu" }
  | { kind: "time" | "place" | "car"; id: string }
  | { kind: "seat"; id: string; index: number }
  | { kind: "person"; name: string }
  | { kind: "add"; step: 1 | 2 | 3; id?: string };

const Dots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const initials = (n: string) => n.trim().slice(0, 2).toUpperCase();

// Un panell que puja des de baix (al mòbil) amb una sola cosa per fer.
function Sheet({ title, sub, step, tall, onClose, children }: {
  title: string; sub?: ReactNode; step?: string; tall?: boolean; onClose: () => void; children: ReactNode;
}) {
  return (
    <div className="te-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={"te-sheet" + (tall ? " tall" : "")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="te-grab" aria-hidden="true" />
        <div className="te-sheet-head">
          <div>{step && <div className="te-stepno">{step}</div>}<h3>{title}</h3>{sub && <p className="te-sub">{sub}</p>}</div>
          <button type="button" className="cf-head-close" aria-label="Tanca" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Chip({ name, note, onClick }: { name: string; note?: string; onClick: () => void }) {
  return (
    <button type="button" className={"te-chip" + (note ? " taken" : "")} onClick={onClick}>
      <i aria-hidden="true">{initials(name)}</i><span>{name}{note && <small>{note}</small>}</span>
    </button>
  );
}

// Editor d'un viatge, fet com la targeta que en surt: el destí a dalt, cada
// vehicle amb el seu recorregut i els seients, i a baix qui no té transport.
// Cada cosa s'edita tocant-la, en un panell. Si el viatge és d'un bolo, a dalt
// hi ha l'anada i la tornada, i es desen totes dues de cop.
export default function TripEditor({ data, initial: saved, onClose, onSaved }: {
  data: BandTrips; initial: TripInput; onClose: () => void; onSaved: (trip: Trip | null) => void;
}) {
  // Sense hora pròpia, s'hi veu la del full de ruta, que és la que val.
  // En una tornada, cada vehicle porta sempre escrit el seu punt d'arribada.
  const prep = (s: TripInput): TripInput => ({
    ...s, arriveTime: arrivalTime(s, data.concerts),
    ...(isReturn(s) ? { arriveDate: s.date, transports: s.transports.map((x) => ({ ...x, to: arrivalPoint(s, x, data.concerts) })) } : {}),
  });
  // El viatge que s'obre i, si és d'un sol bolo, el de l'altra direcció (el
  // que ja hi ha o un de nou, que només es desa si s'hi posa algú o algun vehicle).
  const [base, setBase] = useState<Pair>(() => {
    const me = prep(saved), isBack = isReturn(saved);
    const c = findConcert(data.concerts, saved.routeId ? null : isBack ? saved.fromConcertId : saved.toConcertId);
    let other: TripInput | null = null;
    if (c) {
      const found = data.trips.find((o) => o.id !== saved.id && !o.routeId && (isBack ? o.toConcertId === c.id : o.fromConcertId === c.id && !o.toConcertId));
      other = prep(found || newTripInput(data, isBack ? { date: c.date, toConcertId: c.id } : { date: realDate(c), fromConcertId: c.id }));
    }
    return isBack ? { there: other, back: me } : { there: me, back: other };
  });
  const [pair, setPair] = useState<Pair>(base);
  const [tab, setTab] = useState<Tab>(isReturn(saved) ? "back" : "there");
  const t = pair[tab]!;
  const setT = (v: TripInput | ((p: TripInput) => TripInput)) => setPair((p) => ({ ...p, [tab]: typeof v === "function" ? v(p[tab]!) : v }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"" | "delete" | "close">("");
  const [panel, setPanelState] = useState<Panel | null>(null);
  const panelRef = useRef<Panel | null>(null);
  const setPanel = (p: Panel | null) => { panelRef.current = p; setPanelState(p); };
  // Els km calculats sols no compten com a canvi de qui edita.
  const edits = (x: TripInput) => JSON.stringify({ ...x, transports: x.transports.map((v) => ({ ...v, km: 0, minutes: 0, kmSource: "", kmKey: "" })) });
  const changed = (k: Tab) => !!pair[k] && !!base[k] && edits(pair[k]!) !== edits(base[k]!);
  const dirty = changed("there") || changed("back");
  // Un viatge nou sense ningú ni cap vehicle no es desa.
  const worth = (v: TripInput | null) => !!v && (!!v.id || v.transports.length > 0 || Object.keys(v.assignments).length > 0);
  const set = (patch: Partial<TripInput>) => setT((p) => ({ ...p, ...patch }));

  const ends = tripEnds(t, data.concerts);
  const peopleOf = (v: TripInput) => {
    const b = tripPeople(v, data.concerts, data.people);
    return [...b, ...Object.keys(v.assignments).filter((n) => !b.some((p) => normalize(p) === normalize(n)))];
  };
  const people = peopleOf(t);

  const back = isReturn(t), gig = back ? ends.fromConcert : null;
  const goal = (x: TripTransport) => arrivalPoint(t, x, data.concerts);
  const point = (x: TripTransport) => meetingPoint(t, x, data.concerts);
  const pointReady = (x: TripTransport) => isUsablePlace(goal(x), ends.toConcert) && isUsablePlace(point(x), ends.fromConcert);
  // Minuts per carretera d'un vehicle, si ja s'han calculat per a aquest trajecte.
  const road = (x: TripTransport) => (isOwnVehicle(x.mode) && pointReady(x) && x.minutes != null && x.kmKey === kmKeyFor(point(x), goal(x)) ? x.minutes : null);
  // Els mateixos minuts amb el marge (per calcular l'hora de sortida de l'anada).
  const travel = (x: TripTransport) => { const m = road(x); return m == null ? null : timeWithMargin(m); };
  const suggested = (x: TripTransport) => { const m = travel(x); return m == null ? null : shiftTime(t.arriveDate, t.arriveTime, -m); };
  const calculating = t.transports.some((x) => isOwnVehicle(x.mode) && pointReady(x) && x.kmKey !== kmKeyFor(point(x), goal(x)));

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
  function setTime(x: TripTransport, patch: Partial<TripTransport>) { auto.current.delete(x.id); setTransport(x.id, patch); }

  // Canviar el dia d'arribada arrossega les sortides que eren el mateix dia.
  const moveDeparts = (was: string, now: string) => t.transports.map((x) => (!x.departDate || x.departDate === was || (now && x.departDate > now) ? { ...x, departDate: now } : x));
  function setDestination(id: string | null, to: TripPlace) {
    const patch: Partial<TripInput> = { toConcertId: id, to };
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
  function close() { discardUnused(); onClose(); }
  function tryClose() { if (busy || uploading) return; if (dirty) setConfirm("close"); else close(); }
  const closeRef = useRef(tryClose);
  closeRef.current = tryClose;
  useEffect(() => {
    // Captura: l'editor pot ser a sobre de la finestra d'un esdeveniment, i
    // Esc només ha de tancar l'editor (o, abans, el panell obert).
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector(".cf-confirm-modal")) return;
      e.stopImmediatePropagation();
      // Amb una llista de suggeriments oberta, Esc només tanca la llista.
      if (document.querySelector(".trip-suggest-list")) { (document.activeElement as HTMLElement | null)?.blur(); return; }
      if (panelRef.current) { panelRef.current = null; setPanelState(null); return; }
      closeRef.current();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // Qui no cap al seu vehicle compta com a sense assignar. No se l'esborra fins
  // que cal, perquè el número de places es pot estar corregint.
  const seatlessOf = (v: TripInput, ppl: string[]) => v.transports.flatMap((x) => (isOwnVehicle(x.mode) ? seatPlan(x, ppl.filter((n) => assignmentOf(v, n) === x.id)).left : []));
  const settledOf = (v: TripInput) => {
    const s = seatlessOf(v, peopleOf(v));
    return Object.fromEntries(Object.entries(v.assignments).filter(([n]) => !s.some((p) => normalize(p) === normalize(n))));
  };
  const seatless = seatlessOf(t, people);
  const placeOf = (name: string) => (seatless.includes(name) ? "" : assignmentOf(t, name));
  const settled = () => settledOf(t);

  // Es desen l'anada i la tornada que han canviat. "publish": totes dues
  // queden publicades (true) o en esborrany (false); si no, cadascuna com era.
  async function save(publish?: boolean) {
    setBusy(true); setError("");
    const both = !!pair.there && !!pair.back;
    let last: Trip | null = null, any = false;
    try {
      for (const k of ["there", "back"] as Tab[]) {
        const v = pair[k];
        if (!v || !worth(v)) continue;
        const pub = publish ?? v.published;
        if (v.id && !changed(k) && pub === v.published) continue;
        const r = await saveTripAction({ ...v, published: pub, assignments: settledOf(v) });
        if (r.error) { setError((both ? (k === "back" ? "Tornada: " : "Anada: ") : "") + r.error); setTab(k); return; }
        any = true;
        if (r.trip) {
          // Si l'altra falla, aquesta ja consta com a desada (i no es duplica).
          const p = prep(r.trip);
          setPair((x) => ({ ...x, [k]: p })); setBase((x) => ({ ...x, [k]: p }));
          last = r.trip;
        }
      }
      if (!any && !dirty) { close(); return; }
      discardUnused();
      onSaved(last);
    } catch { setError("No s'ha pogut desar. Torna-ho a provar."); } finally { setBusy(false); }
  }
  async function remove() {
    if (!t.id) return;
    setBusy(true);
    try { await deleteTripAction(t.id); discardUnused(); onSaved(null); }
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
  function addTransport(mode: TransportMode): string {
    const x: TripTransport = {
      ...blankTransport(newTransportId(), mode, t.transports[0]?.departDate || t.arriveDate),
      // Comença sense lloc: el dels altres vehicles se suggereix en clicar.
      // Dins d'una ruta, se surt de l'esdeveniment d'abans.
      ...(back ? { to: EMPTY_PLACE, departTime: isOwnVehicle(mode) ? t.departTime : "" }
        : t.fromConcertId && isOwnVehicle(mode) ? {} : { from: EMPTY_PLACE }),
    };
    set({ transports: [...t.transports, x], assignments: settled() });
    setAdded(x.id);
    return x.id;
  }
  // Una tornada encara buida es pot omplir amb l'anada a l'inversa: la que hi
  // ha a la pestanya d'anada (encara que no s'hagi desat) o la que ja hi havia.
  const there = pair.there && pair.there.transports.length > 0 ? ({ ...pair.there, id: pair.there.id || "" } as Trip) : outboundOf(t, data.trips);
  const canCopy = back && !!there && !uploading && !t.transports.length && !Object.keys(t.assignments).length;
  function copyOutbound() {
    const r = reverseTrip(there!, t, newTransportId);
    setT({ ...r, transports: r.transports.map((x) => ({ ...x, departDate: t.date, departTime: isOwnVehicle(x.mode) ? t.departTime : "" })) });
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
    const was = seats[index] || "", at = name ? seats.indexOf(name) : -1;
    if (was === name) return;
    seats[index] = name;
    // Si ja hi anava, canvien de plaça; si no, qui hi havia es queda sense transport.
    if (at >= 0) seats[at] = was;
    const leaves = at < 0 ? was : "";
    const assignments = Object.fromEntries(Object.entries(settled()).filter(([n]) => ![name, leaves].some((p) => p && normalize(p) === normalize(n))));
    if (name) assignments[name] = x.id;
    set({
      assignments,
      transports: t.transports.map((v) => (v.id === x.id ? { ...v, driver: seats[0], seating: seats }
        : name && normalize(v.driver) === normalize(name) ? { ...v, driver: "" } : v)),
    });
  }
  // Primera plaça lliure d'un cotxe o furgoneta; la de qui condueix, l'última.
  const freeSeat = (x: TripTransport) => {
    const { seats } = seatPlan(x, people.filter((n) => assignmentOf(t, n) === x.id));
    const i = seats.findIndex((n, k) => k > 0 && !n);
    return i > 0 ? i : x.seats == null ? seats.length : seats[0] ? -1 : 0;
  };
  // A un vehicle: a la primera plaça lliure, si en té.
  const sendTo = (name: string, x: TripTransport) => (isOwnVehicle(x.mode) ? seat(x, freeSeat(x), name) : assign(name, x.id));
  const transportName = (x: TripTransport) => {
    const same = t.transports.filter((y) => y.mode === x.mode);
    return x.name || modeMeta(x.mode).label + (same.length > 1 ? " " + (same.indexOf(x) + 1) : "");
  };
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
        else setTransport(x.id, { from: id && !p.custom ? undefined : { ...p, custom: undefined } });
      }}>{null}</PlaceField>
  );

  // Cada vehicle, com a la targeta: el recorregut (hores i llocs) i els seients.
  const card = (x: TripTransport) => {
    const m = modeMeta(x.mode), own = isOwnVehicle(x.mode), riders = ridersOf(x);
    const plan = own ? seatPlan(x, riders) : null;
    const from = point(x), to = goal(x), min = road(x);
    const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min) : null;
    const day = (d: string) => (d && d !== (back ? t.date : t.arriveDate) ? ` · ${formatDateShort(d)}` : "");
    const name = transportName(x);
    const timeBtn = (time: string, label: string) => (
      <button type="button" className="te-time" aria-label={`${label}: ${time || "per posar"}`} onClick={() => setPanel({ kind: "time", id: x.id })}>{time || "--:--"}</button>
    );
    const placeBtn = (p: TripPlace, what: string, empty: string) => (
      <button type="button" className="te-place" onClick={() => setPanel({ kind: "place", id: x.id })}>
        <b className={placeLabel(p) ? "" : "te-missing"}>{placeLabel(p) || empty}</b><span>{what}{day(x.departDate)}</span>
      </button>
    );
    const fixed = (p: TripPlace, what: string) => <span className="te-place"><b>{placeLabel(p)}</b><span>{what}</span></span>;
    const seatBtn = (n: string, i: number) => n
      ? <button key={i} type="button" className={"te-seat" + (own && i === 0 ? " drv" : "")} onClick={() => setPanel({ kind: "person", name: n })} title={own && i === 0 ? "Condueix" : undefined}>
          <i aria-hidden="true">{own && i === 0 ? <Icon name="wheel" /> : initials(n)}</i><small>{n}</small>
        </button>
      : <button key={i} type="button" className="te-seat free" aria-label={own && i === 0 ? "Tria qui condueix" : "Plaça lliure: tria qui hi va"} onClick={() => setPanel({ kind: "seat", id: x.id, index: i })}>
          <i aria-hidden="true">{own && i === 0 ? <Icon name="wheel" /> : <Plus />}</i><small>{own && i === 0 ? "Conductor" : "Lliure"}</small>
        </button>;
    return (
      <article key={x.id} id={"veh-card-" + x.id} className="te-car">
        <div className="te-car-head">
          <span className="te-car-ic" aria-hidden="true"><Icon name={m.icon} /></span>
          <div className="te-car-name">{name}<span>{x.name ? m.label : ""}{x.name && plan && x.seats != null ? " · " : ""}{plan && x.seats != null ? `${plan.seats.filter(Boolean).length} de ${x.seats} places` : ""}</span></div>
          <button type="button" className="te-round" aria-label={`Opcions de ${name}`} onClick={() => setPanel({ kind: "car", id: x.id })}><Dots /></button>
        </div>
        <ol className="te-steps">
          {back ? (
            <>
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot end" />{fixed(from, "Sortida cap a casa")}</li>
              <li><span className="te-time static">{x.arriveTime || eta?.time || "--:--"}</span><span className="te-dot" />{placeBtn(to, eta ? "Arribada aproximada" : "Punt d'arribada", "Tria on arriba")}</li>
            </>
          ) : (
            <>
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot" />{placeBtn(from, "Punt de trobada", "Tria el punt de trobada")}</li>
              <li><span className="te-time static">{x.arriveTime || t.arriveTime || "--:--"}</span><span className="te-dot end" />{fixed(to, ends.toConcert ? "Arribada del full de ruta" : "Arribada")}</li>
            </>
          )}
        </ol>
        {own && (
          <div className="te-road">
            {!pointReady(x) ? "Els km i la durada surten sols quan hi ha les dues adreces."
              : x.kmKey !== kmKeyFor(from, to) ? "Calculant la ruta…"
              : x.km == null ? "No s'ha pogut calcular la ruta."
              : `${x.kmSource === "aprox" ? "≈ " : ""}${x.km} km · ${x.minutes != null ? formatMinutes(x.minutes) : ""}${x.departTime && !back && auto.current.has(x.id) ? " · hora calculada" : ""}`}
            {/* Calcula els km i la durada quan canvia un lloc. */}
            <div hidden><RoadInfo from={from} to={to} ready={pointReady(x)} value={x} onChange={(v) => setTransport(x.id, v)} /></div>
          </div>
        )}
        {x.notes && <div className="te-note">{x.notes}</div>}
        {!!x.tickets?.length && <div className="te-note">{x.tickets.length === 1 ? "1 bitllet" : `${x.tickets.length} bitllets`}</div>}
        <div className="te-seats">
          {plan ? <>{plan.seats.map(seatBtn)}{x.seats == null && seatBtn("", plan.seats.length)}</>
            : <>{riders.map((n, i) => seatBtn(n, i + 1))}{seatBtn("", riders.length + 1)}</>}
        </div>
        {plan && plan.left.length > 0 && <div className="trip-place-hint warn">Sense plaça: {plan.left.join(", ")}.</div>}
      </article>
    );
  };

  // Qui encara no va enlloc, i a sota qui va pel seu compte o no fa el viatge.
  const pending = people.filter((n) => !placeOf(n));
  const groups = [[ON_OWN, "Pel seu compte"], [NOT_GOING, "No fan aquest viatge"]].map(([id, label]) => ({ id, label, names: people.filter((n) => placeOf(n) === id) }));
  const destName = back
    ? (ends.fromConcert ? concertShortName(ends.fromConcert) : placeLabel(ends.from)) || "Tria d'on surten"
    : (ends.toConcert ? concertShortName(ends.toConcert) : placeLabel(ends.to)) || "Tria el destí";
  const destTitle = back ? ends.fromConcert?.title : ends.toConcert?.title;

  // El contingut de cada panell.
  function sheet(): ReactNode {
    if (!panel) return null;
    const done = <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => setPanel(null)}>Fet</button></div>;
    const closeIt = () => setPanel(null);
    if (panel.kind === "dest") return (
      <Sheet title={back ? "D'on surten" : "Destí"} tall onClose={closeIt}>
        {back ? (
          <PlaceField label="Punt de partida" concertId={t.fromConcertId} place={t.from} data={data} date={t.date} linkEvents={false} gigOnly onChange={(_, from) => set({ from })}>{null}</PlaceField>
        ) : (
          <PlaceField label="Destí" concertId={t.toConcertId} place={t.to} data={data} date={t.arriveDate} linkEvents={!!t.routeId} gigOnly lloc onChange={setDestination}>
            <div className="trip-grid when">
              <div><label className="form-label" htmlFor="trip-d2">Dia</label><input id="trip-d2" type="date" className="field-input form-field" value={t.arriveDate}
                onChange={(e) => set({ arriveDate: e.target.value, transports: moveDeparts(t.arriveDate, e.target.value) })} /></div>
              <div><label className="form-label" htmlFor="trip-h2">Hora d&apos;arribada</label><input id="trip-h2" type="time" className="field-input form-field" value={t.arriveTime} onChange={(e) => set({ arriveTime: e.target.value })} /></div>
            </div>
            {ends.toConcert && (
              <div className="trip-place-hint">
                {(() => {
                  // Sense hora d'arribada al full de ruta, se'n proposa una: 30
                  // minuts abans del primer que hi ha programat.
                  const due = defaultArrival(ends.toConcert), c = ends.toConcert;
                  const why = due.before ? `${ARRIVAL_MARGIN} minuts abans de «${due.before.phase}» (${due.before.start})` : "";
                  if (!due.time) return "El full de ruta encara no té hora d'arribada.";
                  if (t.arriveTime === due.time && t.arriveDate === due.date) return c.arrival ? "Hora d'arribada del full de ruta." : `El full de ruta no té hora d'arribada: ${why}.`;
                  return <button type="button" className="trip-link" onClick={() => set({ arriveDate: due.date, arriveTime: due.time, transports: moveDeparts(t.arriveDate, due.date) })}>
                    {c.arrival ? `Posa la del full de ruta (${c.arrival})` : `Posa ${due.time}, ${why}`}
                  </button>;
                })()}
              </div>
            )}
          </PlaceField>
        )}
        {done}
      </Sheet>
    );
    if (panel.kind === "menu") return (
      <Sheet title={t.id ? "Aquest viatge" : "Viatge nou"} onClose={closeIt}>
        <label className="form-label" htmlFor="te-notes">Notes del viatge</label>
        <textarea id="te-notes" className="field-input form-field" rows={3} placeholder="Material que s'ha de carregar, on es queda…" value={t.notes} onChange={(e) => set({ notes: e.target.value })} />
        {t.id && <button type="button" className="te-opt danger" onClick={() => { setPanel(null); setConfirm("delete"); }}><span className="te-car-ic"><Icon name="x" /></span><span><b>Elimina el viatge {back ? "de tornada" : "d'anada"}</b><small>No es pot desfer</small></span></button>}
        {done}
      </Sheet>
    );
    if (panel.kind === "add") {
      const x = panel.id ? byId(panel.id) : null;
      if (panel.step === 1) return (
        <Sheet title="Com hi aneu?" step="Pas 1 de 3" sub="Tria el tipus de transport." onClose={closeIt}>
          <div className="te-modes">
            {TRANSPORT_MODES.map((m) => (
              <button key={m.mode} type="button" className="te-mode" onClick={() => { const id = addTransport(m.mode); setPanel({ kind: "add", step: isOwnVehicle(m.mode) ? 2 : 3, id }); }}>
                <Icon name={m.icon} />{m.label}
              </button>
            ))}
          </div>
        </Sheet>
      );
      if (!x) return null;
      if (panel.step === 2) {
        const free = people.filter((n) => !placeOf(n));
        return (
          <Sheet title="Qui condueix?" step="Pas 2 de 3" sub={free.length ? "La gent que encara no té transport." : "Tothom ja té transport: també pots triar-ho més tard."} onClose={closeIt}>
            <div className="te-chips">{free.map((n) => <Chip key={n} name={n} onClick={() => { seat(x, 0, n); setPanel({ kind: "add", step: 3, id: x.id }); }} />)}</div>
            <div className="te-sheet-foot"><button type="button" className="btn-outline" onClick={() => setPanel({ kind: "add", step: 3, id: x.id })}>Encara no se sap</button></div>
          </Sheet>
        );
      }
      return (
        <Sheet title={back ? "On arriba?" : "D'on surt?"} step="Pas 3 de 3" tall
          sub={back ? "On deixa la gent en tornar." : isOwnVehicle(x.mode) ? `El punt de trobada. L'hora de sortida es calcula sola per arribar a les ${t.arriveTime || "--:--"}.` : "On queda la gent per agafar-lo."} onClose={closeIt}>
          {vehiclePlace(x)}
          {done}
        </Sheet>
      );
    }
    if (panel.kind === "person") {
      const n = panel.name, a = placeOf(n), cur = t.transports.find((v) => v.id === a) || null;
      const others = t.transports.filter((v) => v !== cur);
      const now = cur ? `Ara va a ${transportName(cur)}.` : a === ON_OWN ? "Hi va pel seu compte." : a === NOT_GOING ? "No fa aquest viatge." : "Encara no té transport.";
      const pick = (f: () => void) => () => { f(); setPanel(null); };
      return (
        <Sheet title={n} sub={now} onClose={closeIt}>
          {others.map((v) => {
            const full = isOwnVehicle(v.mode) && freeSeat(v) < 0;
            return (
              <button key={v.id} type="button" className="te-opt" disabled={full} onClick={pick(() => sendTo(n, v))}>
                <span className="te-car-ic"><Icon name={modeMeta(v.mode).icon} /></span>
                <span><b>{cur ? "Passa a " : "Va a "}{transportName(v)}</b><small>{full ? "Ple" : isOwnVehicle(v.mode) && v.seats != null ? `${seatPlan(v, ridersOf(v)).seats.filter(Boolean).length} de ${v.seats} places` : ""}</small></span>
              </button>
            );
          })}
          {cur && isOwnVehicle(cur.mode) && normalize(cur.driver) !== normalize(n) && (
            <button type="button" className="te-opt" onClick={pick(() => seat(cur, 0, n))}><span className="te-car-ic"><Icon name="wheel" /></span><span><b>Que condueixi</b><small>{cur.driver ? `${cur.driver} passa a una altra plaça` : ""}</small></span></button>
          )}
          {a !== ON_OWN && <button type="button" className="te-opt" onClick={pick(() => assign(n, ON_OWN))}><span className="te-car-ic"><Icon name="user" /></span><span><b>Hi va pel seu compte</b></span></button>}
          {a !== NOT_GOING && <button type="button" className="te-opt" onClick={pick(() => assign(n, NOT_GOING))}><span className="te-car-ic"><Icon name="x" /></span><span><b>No fa aquest viatge</b></span></button>}
          {a && <button type="button" className="te-opt" onClick={pick(() => assign(n, ""))}><span className="te-car-ic"><Icon name="hand" /></span><span><b>Torna a «Sense transport»</b></span></button>}
        </Sheet>
      );
    }
    const x = byId(panel.id);
    if (!x) return null;
    const own = isOwnVehicle(x.mode), name = transportName(x);
    if (panel.kind === "seat") {
      const driverSeat = own && panel.index === 0, mine = ridersOf(x);
      const free = people.filter((n) => !placeOf(n) && !mine.includes(n));
      const elsewhere = people.filter((n) => placeOf(n) && !mine.includes(n));
      const pick = (n: string) => { if (own) seat(x, panel.index, n); else assign(n, x.id); setPanel(null); };
      return (
        <Sheet title={driverSeat ? "Qui condueix?" : "Qui hi va?"} sub={name} onClose={closeIt}>
          {free.length > 0 ? <div className="te-chips">{free.map((n) => <Chip key={n} name={n} onClick={() => pick(n)} />)}</div>
            : <p className="te-sub">Tothom ja té transport.</p>}
          {elsewhere.length > 0 && <>
            <div className="te-label">Ja tenen transport</div>
            <div className="te-chips">{elsewhere.map((n) => <Chip key={n} name={n} note={whereIs(n)} onClick={() => pick(n)} />)}</div>
          </>}
        </Sheet>
      );
    }
    if (panel.kind === "place") return <Sheet title={back ? "Punt d'arribada" : "Punt de trobada"} sub={name} tall onClose={closeIt}>{vehiclePlace(x)}{done}</Sheet>;
    if (panel.kind === "time") {
      const at = !back && own ? suggested(x) : null, min = road(x);
      const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min) : null;
      return (
        <Sheet title={back ? "Hora de tornada" : "Hora de sortida"} sub={`${name}${placeLabel(point(x)) ? " · des de " + placeLabel(point(x)) : ""}`} onClose={closeIt}>
          <div className="te-big">{x.departTime || "--:--"}</div>
          {at && min != null && (
            <div className="te-calc">
              <div><span>Arribada al destí</span><b>{t.arriveTime}</b></div>
              <div><span>Carretera</span><b>{formatMinutes(min)}</b></div>
              <div><span>Marge</span><b>{formatMinutes(timeWithMargin(min) - min)}</b></div>
              <div><span>Sortida calculada</span><b>{at.time}{at.date !== t.arriveDate ? ` (${formatDateShort(at.date)})` : ""}</b></div>
            </div>
          )}
          {!back && own && min == null && <p className="te-sub">Quan hi hagi el punt de trobada, l&apos;hora es calcularà sola.</p>}
          {eta && <div className="te-calc"><div><span>Arribada aproximada</span><b>{eta.time}{eta.date !== x.departDate ? ` (${formatDateShort(eta.date)})` : ""}</b></div></div>}
          <div className={"trip-grid " + (own ? "when" : "three")}>
            <div><label className="form-label" htmlFor={"d-" + x.id}>Dia</label><input id={"d-" + x.id} type="date" className="field-input form-field" value={x.departDate} max={back ? undefined : t.arriveDate || undefined} onChange={(e) => setTime(x, { departDate: e.target.value })} /></div>
            <div><label className="form-label" htmlFor={"h-" + x.id}>Hora de sortida</label><input id={"h-" + x.id} type="time" className="field-input form-field" value={x.departTime} onChange={(e) => setTime(x, { departTime: e.target.value })} /></div>
            {!own && <div><label className="form-label" htmlFor={"a-" + x.id}>Hora d&apos;arribada</label><input id={"a-" + x.id} type="time" className="field-input form-field" value={x.arriveTime} onChange={(e) => setTransport(x.id, { arriveTime: e.target.value })} /></div>}
          </div>
          {/* Una hora de matinada sol ser la nit després del bolo, l'endemà. */}
          {back && gig && x.departTime && x.departTime < "06:00" && x.departDate === gig.date && realDate(gig) === gig.date && (
            <div className="trip-place-hint"><button type="button" className="trip-link" onClick={() => setTransport(x.id, { departDate: addDays(gig.date, 1) })}>És la matinada després del bolo? Posa el {formatDateShort(addDays(gig.date, 1))}</button></div>
          )}
          <div className="te-sheet-foot two">
            {at && (at.time !== x.departTime || at.date !== x.departDate)
              ? <button type="button" className="btn-outline" onClick={() => { auto.current.add(x.id); setTransport(x.id, { departDate: at.date, departTime: at.time }); }}>Torna a la calculada</button>
              : <span />}
            <button type="button" className="btn-save" onClick={() => setPanel(null)}>Fet</button>
          </div>
        </Sheet>
      );
    }
    // Les opcions del vehicle: nom, tipus, places, notes, bitllets o treure'l.
    const meta = modeMeta(x.mode), listId = "veh-" + x.id;
    return (
      <Sheet title={name} sub={meta.label} onClose={closeIt}>
        <label className="form-label" htmlFor={"n-" + x.id}>Nom</label>
        <input id={"n-" + x.id} className="field-input form-field" placeholder={meta.nameHint} value={x.name} list={meta.road ? listId : undefined} onChange={(e) => setTransport(x.id, { name: e.target.value })} />
        {meta.road && <datalist id={listId}>{data.vehicles.map((v) => <option key={v} value={v} />)}</datalist>}
        <div className="te-label">Tipus</div>
        <div className="te-modes small">
          {TRANSPORT_MODES.map((m) => (
            <button key={m.mode} type="button" className="te-mode" aria-pressed={m.mode === x.mode} onClick={() => {
              const mode = m.mode;
              if (mode === x.mode) return;
              // Les dades que el nou transport no té no s'han de quedar amagades.
              setTransport(x.id, { mode, ...(hasTickets(mode) ? {} : { tickets: [] }), ...(isOwnVehicle(mode) ? { arriveTime: "", seats: own && x.seats !== defaultSeats(x.mode) ? x.seats : defaultSeats(mode) } : { driver: "", seats: null, seating: [], km: null, minutes: null, kmSource: "", kmKey: "" }) });
            }}><Icon name={m.icon} />{m.label}</button>
          ))}
        </div>
        {own && (
          <>
            <div className="te-label">Places, amb qui condueix</div>
            <div className="te-stepper">
              <button type="button" aria-label="Una plaça menys" onClick={() => setTransport(x.id, { seats: Math.max(1, (x.seats ?? 1) - 1) })}>−</button>
              <output aria-live="polite">{x.seats ?? "—"}</output>
              <button type="button" aria-label="Una plaça més" onClick={() => setTransport(x.id, { seats: Math.min(MAX_SEATS, (x.seats ?? 0) + 1) })}>+</button>
            </div>
          </>
        )}
        <label className="form-label" htmlFor={"o-" + x.id}>Notes del vehicle</label>
        <textarea id={"o-" + x.id} className="field-input form-field" rows={2} value={x.notes} onChange={(e) => setTransport(x.id, { notes: e.target.value })} />
        {hasTickets(x.mode) && (
          <TripTickets bandId={data.bandId} tickets={x.tickets || []} onBusy={(d) => setUploading((n) => n + d)}
            onAdd={(k) => { uploadedRef.current.push(k.id); setTickets(x.id, (l) => [...l, k]); }}
            onRemove={(id) => setTickets(x.id, (l) => l.filter((k) => k.id !== id))} />
        )}
        <button type="button" className="te-opt danger" onClick={() => { removeTransport(x.id); setPanel(null); }}>
          <span className="te-car-ic"><Icon name="x" /></span><span><b>Treu aquest vehicle</b><small>La gent torna a «Sense transport»</small></span>
        </button>
        {done}
      </Sheet>
    );
  }

  const pub = t.published;
  return createPortal(
    <div className="modal-overlay trip-overlay" onClick={(e) => e.stopPropagation()}>
      <div className="modal trip-modal te" role="dialog" aria-modal="true" aria-label={t.id ? "Edita el viatge" : "Nou viatge"}>
        <div className="te-top">
          <button type="button" className="te-round" aria-label="Tanca" onClick={tryClose}><Icon name="x" /></button>
          <h2>{pair.there && pair.back ? "Viatges del bolo" : t.id ? "Edita el viatge" : "Nou viatge"}</h2>
          <button type="button" className="te-round" aria-label="Notes i més opcions" onClick={() => setPanel({ kind: "menu" })}><Dots /></button>
        </div>

        <button type="button" className="te-dest" onClick={() => setPanel({ kind: "dest" })}>
          <small>{back ? "Sortida de" : "Destí"}</small>
          <b>{destName}</b>
          {destTitle && destTitle !== destName && <span className="te-dest-sub">{destTitle}</span>}
          <span className="te-dest-row">
            <span><Icon name="calendar" />{capitalize(formatDateFull(back ? t.date : t.arriveDate))}</span>
            {!back && <span><Icon name="clock" />Arribada {t.arriveTime || "--:--"}</span>}
          </span>
        </button>

        {pair.there && pair.back && (
          <div className="te-tabs" role="tablist">
            {(["there", "back"] as Tab[]).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={busy || uploading > 0} onClick={() => { setTab(k); setPanel(null); setError(""); }}>
                {k === "there" ? "Anada" : "Tornada"}
                {pair[k]!.published && <span className="te-pub" title="Publicat"><Icon name="check" /></span>}
              </button>
            ))}
          </div>
        )}

        {canCopy && (
          <button type="button" className="te-mirror" onClick={copyOutbound}>
            <span className="te-car-ic"><Icon name="road" /></span>
            <span><b>Igual que l&apos;anada, al revés</b><small>Els mateixos vehicles i la mateixa gent. Només caldrà posar l&apos;hora.</small></span>
          </button>
        )}

        <div className="te-sec"><h4>Vehicles</h4>{t.transports.length > 0 && <span>{t.transports.length}</span>}</div>
        {t.transports.map(card)}
        <button type="button" className="te-add" onClick={() => setPanel({ kind: "add", step: 1 })}><Plus /> Afegeix un vehicle</button>

        <div className="te-sec"><h4>Sense transport</h4>{people.length > 0 && <span>{pending.length} de {people.length}</span>}</div>
        {people.length === 0 ? <div className="te-empty">No hi ha ningú convocat a aquest viatge.</div>
          : pending.length ? <div className="te-chips">{pending.map((n) => <Chip key={n} name={n} onClick={() => setPanel({ kind: "person", name: n })} />)}</div>
          : <div className="te-empty">Tothom té transport.</div>}
        {groups.filter((g) => g.names.length > 0).map((g) => (
          <div key={g.id} className="te-group">
            <div className="te-label">{g.label}</div>
            <div className="te-chips">{g.names.map((n) => <Chip key={n} name={n} onClick={() => setPanel({ kind: "person", name: n })} />)}</div>
          </div>
        ))}
        {t.notes && <button type="button" className="te-notes" onClick={() => setPanel({ kind: "menu" })}>{t.notes}</button>}

        <div className="trip-credits">Adreces i rutes: ICGC · OSRM (FOSSGIS) · CartoCiudad CC-BY 4.0 scne.es · © OpenStreetMap</div>
        {error && <div className="trip-error" role="alert">{error}</div>}

        <div className="te-bar">
          <div className="te-bar-btns">
            <button type="button" className="btn-outline" disabled={busy || uploading > 0 || calculating} onClick={() => save(pub ? false : undefined)}>{pub ? "Despublica" : "Desa esborrany"}</button>
            <button type="button" className="btn-save" disabled={busy || uploading > 0 || calculating} onClick={() => save(pub ? undefined : true)}>
              {busy ? "Desant…" : uploading ? "Pujant bitllets…" : calculating ? "Calculant km…" : pub ? "Desa" : "Publica"}
            </button>
          </div>
          <div className="te-state">{pub ? "Publicat: el veuen els que fan el viatge." : "Encara no està publicat: els músics no el veuen."}</div>
        </div>
      </div>
      {sheet()}
      {confirm === "delete" && <ConfirmDialog message={`Vols eliminar el viatge ${back ? "de tornada" : "d'anada"}? No es pot desfer.`} busy={busy} onConfirm={remove} onCancel={() => setConfirm("")} />}
      {confirm === "close" && <ConfirmDialog message="Tens canvis sense desar. Vols sortir igualment?" confirmLabel="Surt sense desar" cancelLabel="Continua editant" onConfirm={close} onCancel={() => setConfirm("")} />}
    </div>,
    document.body
  );
}
