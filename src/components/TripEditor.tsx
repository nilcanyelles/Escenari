"use client";

import Icon from "@/components/Icon";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Dropdown from "@/components/Dropdown";
import AddVehicle from "@/components/AddVehicle";
import RoadInfo from "@/components/RoadInfo";
import { TripUnassigned } from "@/components/TripPeople";
import PassengerPicker from "@/components/PassengerPicker";
import TripSeats, { TripRiders } from "@/components/TripSeats";
import TripTickets from "@/components/TripTickets";
import PlaceInputs from "@/components/PlaceInputs";
import ConfirmDialog from "@/components/ConfirmDialog";
import { deleteTripAction, discardTicketsAction, saveTripAction } from "@/app/(app)/rutes/actions";
import { addDays, formatDateShort } from "@/lib/format";
import { normalize } from "@/lib/text";
import {
  ARRIVAL_MARGIN, arrivalPoint, arrivalTime, assignmentOf, blankTransport, compareConcerts, concertPlace, concertShortName, defaultArrival, defaultSeats, EMPTY_PLACE, findConcert, hasTickets, isOwnVehicle, isReturn, isUsablePlace, kmKeyFor, meetingPoint, modeMeta, NOT_GOING, ON_OWN, outboundOf, realDate, reverseTrip, seatPlan, shiftTime, timeWithMargin, TRANSPORT_MODES,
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

// Editor d'un viatge. Es desa tot de cop amb "Desa".
export default function TripEditor({ data, initial: saved, onClose, onSaved }: {
  data: BandTrips; initial: TripInput; onClose: () => void; onSaved: (trip: Trip | null) => void;
}) {
  // Sense hora pròpia, s'hi veu la del full de ruta, que és la que val.
  // En una tornada, cada vehicle porta sempre escrit el seu punt d'arribada.
  const [initial] = useState<TripInput>(() => ({
    ...saved, arriveTime: arrivalTime(saved, data.concerts),
    ...(isReturn(saved) ? { arriveDate: saved.date, transports: saved.transports.map((x) => ({ ...x, to: arrivalPoint(saved, x, data.concerts) })) } : {}),
  }));
  const [t, setT] = useState<TripInput>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"" | "delete" | "close">("");
  // Els km calculats sols no compten com a canvi de qui edita.
  const edits = (x: TripInput) => JSON.stringify({ ...x, transports: x.transports.map((v) => ({ ...v, km: 0, minutes: 0, kmSource: "", kmKey: "" })) });
  const dirty = edits(t) !== edits(initial);
  const set = (patch: Partial<TripInput>) => setT((p) => ({ ...p, ...patch }));

  const ends = tripEnds(t, data.concerts);
  const people = useMemo(() => {
    const base = tripPeople(t, data.concerts, data.people);
    return [...base, ...Object.keys(t.assignments).filter((n) => !base.some((p) => normalize(p) === normalize(n)))];
  }, [t, data]);

  const back = isReturn(t), gig = back ? ends.fromConcert : null;
  const goal = (x: TripTransport) => arrivalPoint(t, x, data.concerts);
  const point = (x: TripTransport) => meetingPoint(t, x, data.concerts);
  const pointReady = (x: TripTransport) => isUsablePlace(goal(x), ends.toConcert) && isUsablePlace(point(x), ends.fromConcert);
  // Minuts per carretera d'un vehicle, si ja s'han calculat per a aquest trajecte.
  const road = (x: TripTransport) => (isOwnVehicle(x.mode) && pointReady(x) && x.minutes != null && x.kmKey === kmKeyFor(point(x), goal(x)) ? x.minutes : null);
  // Els mateixos minuts amb el marge (per suggerir l'hora de sortida de l'anada).
  const travel = (x: TripTransport) => { const m = road(x); return m == null ? null : timeWithMargin(m); };
  // Anada: hora de sortida suggerida per ser a lloc a l'hora. Tornada: hora
  // estimada d'arribada, a partir de la de sortida.
  function timeHint(x: TripTransport): ReactNode {
    const min = travel(x);
    if (min == null) return null;
    if (back) {
      // Una hora de matinada sol ser la nit després del bolo, l'endemà.
      return gig && x.departTime && x.departTime < "06:00" && x.departDate === gig.date && realDate(gig) === gig.date && (
        <div className="trip-place-hint"><button type="button" className="trip-link" onClick={() => setTransport(x.id, { departDate: addDays(gig.date, 1) })}>És la matinada després del bolo? Posa el {formatDateShort(addDays(gig.date, 1))}</button></div>
      );
    }
    const at = shiftTime(t.arriveDate, t.arriveTime, -min);
    if (!at) return <div className="trip-place-hint">Posa l&apos;hora d&apos;arribada al destí i et suggerirem l&apos;hora de sortida.</div>;
    if (x.departTime === at.time && x.departDate === at.date) return <div className="trip-place-hint">És l&apos;hora suggerida per arribar a temps.</div>;
    return (
      <div className="trip-place-hint">Hora suggerida: <button type="button" className="trip-link" onClick={() => setTransport(x.id, { departDate: at.date, departTime: at.time })}>
        Posa {at.time}{at.date !== (x.departDate || t.arriveDate) && ` del ${formatDateShort(at.date)}`}</button></div>
    );
  }
  // Tornada: quan arribarà cada vehicle: l'hora de sortida més la durada
  // aproximada per carretera, sense cap marge.
  function estimate(x: TripTransport): ReactNode {
    const min = road(x), at = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min) : null;
    return at && <div className="trip-road-row"><span>Hora estimada d&apos;arribada</span><b>{at.time}{at.date !== x.departDate && ` (${formatDateShort(at.date)})`}</b></div>;
  }
  const calculating = t.transports.some((x) => isOwnVehicle(x.mode) && pointReady(x) && x.kmKey !== kmKeyFor(point(x), goal(x)));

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
    // Esc només ha de tancar l'editor.
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector(".cf-confirm-modal")) return;
      // Un desplegable obert es tanca ell mateix.
      if (document.activeElement?.closest(".cd-dropdown")?.querySelector(".cd-dropdown-menu")) return;
      e.stopImmediatePropagation();
      // Amb una llista de suggeriments oberta, Esc només tanca la llista.
      // Igual amb la llista de passatgers.
      const picker = document.querySelector<HTMLElement>(".trip-seat-picker-close");
      if (picker) { picker.click(); return; }
      if (document.querySelector(".trip-suggest-list")) { (document.activeElement as HTMLElement | null)?.blur(); return; }
      closeRef.current();
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  async function save() {
    setBusy(true); setError("");
    try {
      const r = await saveTripAction({ ...t, assignments: settled() });
      if (r.error) { setError(r.error); return; }
      discardUnused();
      onSaved(r.trip || null);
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
  // Qui no cap al seu vehicle compta com a sense assignar. No se l'esborra fins
  // que cal, perquè el número de places es pot estar corregint.
  const seatless = t.transports.flatMap((x) => (isOwnVehicle(x.mode) ? seatPlan(x, people.filter((n) => assignmentOf(t, n) === x.id)).left : []));
  const placeOf = (name: string) => (seatless.includes(name) ? "" : assignmentOf(t, name));
  const settled = () => Object.fromEntries(Object.entries(t.assignments).filter(([n]) => !seatless.some((p) => normalize(p) === normalize(n))));
  function addTransport(mode: TransportMode) {
    const x: TripTransport = {
      ...blankTransport(newTransportId(), mode, t.transports[0]?.departDate || t.arriveDate),
      // Comença sense lloc: el dels altres vehicles se suggereix en clicar.
      // Dins d'una ruta, se surt de l'esdeveniment d'abans.
      ...(back ? { to: EMPTY_PLACE, departTime: isOwnVehicle(mode) ? t.departTime : "" }
        : t.fromConcertId && isOwnVehicle(mode) ? {} : { from: EMPTY_PLACE }),
    };
    // Comença buit: qui hi va ho tria la persona que edita.
    set({ transports: [...t.transports, x], assignments: settled() });
    setAdded(x.id);
  }
  // Una tornada encara buida es pot omplir amb l'anada a l'inversa.
  const outbound = outboundOf(t, data.trips);
  const [copied, setCopied] = useState(false);
  const canCopy = !!outbound && !copied && !uploading && !Object.keys(t.assignments).length && !t.transports.some((x) => x.tickets?.length);
  function copyOutbound() {
    const r = reverseTrip(outbound!, t, newTransportId);
    setT({ ...r, transports: r.transports.map((x) => ({ ...x, departDate: t.date, departTime: isOwnVehicle(x.mode) ? t.departTime : "" })) });
    setCopied(true);
  }
  // El vehicle acabat d'afegir queda a la vista, des de dalt.
  const [added, setAdded] = useState("");
  useEffect(() => { if (added) document.getElementById("veh-card-" + added)?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [added]);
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
    const was = seats[index], at = name ? seats.indexOf(name) : -1;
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
  // Canvia tots els passatgers d'un vehicle de cop. Qui ja hi era no es mou de
  // seient; si no hi caben tots, hi van els primers.
  function setPassengers(x: TripTransport, names: string[]) {
    const riders = people.filter((n) => assignmentOf(t, n) === x.id);
    // Un tren o un avió no té places: només compta qui hi va.
    const own = isOwnVehicle(x.mode), was = own ? seatPlan(x, riders).seats : ["", ...riders];
    const seats = own ? was.map((n, i) => (i === 0 || names.includes(n) ? n : "")) : ["", ...names];
    for (const n of names.filter((p) => !seats.includes(p))) {
      const i = seats.findIndex((s, k) => k > 0 && !s);
      if (i > 0) seats[i] = n; else if (x.seats == null) seats.push(n);
    }
    const now = seats.slice(1).filter(Boolean);
    const moved = [...was.slice(1), ...now].filter(Boolean).map(normalize);
    const assignments = Object.fromEntries(Object.entries(settled()).filter(([n]) => !moved.includes(normalize(n))));
    now.forEach((n) => { assignments[n] = x.id; });
    set({
      assignments,
      transports: t.transports.map((v) => (v.id === x.id ? { ...v, seating: own ? seats : [] } : now.some((n) => normalize(n) === normalize(v.driver)) ? { ...v, driver: "" } : v)),
    });
  }
  // Primera plaça lliure d'un cotxe o furgoneta; la de qui condueix, l'última.
  const freeSeat = (x: TripTransport) => {
    const { seats } = seatPlan(x, people.filter((n) => assignmentOf(t, n) === x.id));
    const i = seats.findIndex((n, k) => k > 0 && !n);
    return i > 0 ? i : x.seats == null ? seats.length : seats[0] ? -1 : 0;
  };
  const transportName = (x: TripTransport) => {
    const same = t.transports.filter((y) => y.mode === x.mode);
    return modeMeta(x.mode).label + (x.name ? " · " + x.name : same.length > 1 ? " " + (same.indexOf(x) + 1) : "");
  };
  const transportLabel = (x: TripTransport) => <><Icon name={modeMeta(x.mode).icon} /> {transportName(x)}</>;
  const choices = t.transports.map((x) => {
    const free = isOwnVehicle(x.mode) ? freeSeat(x) : 0;
    return { id: x.id, label: transportLabel(x), full: free < 0, assign: (n: string) => (isOwnVehicle(x.mode) ? seat(x, free, n) : assign(n, x.id)) };
  });
  const whereIs = (name: string) => {
    const a = placeOf(name), x = t.transports.find((v) => v.id === a);
    return a === ON_OWN ? "pel seu compte" : a === NOT_GOING ? "no fa el viatge" : x ? transportName(x) : "";
  };

  // Dia i hora de sortida d'un vehicle, amb el suggeriment o l'avís que toqui.
  const when = (x: TripTransport) => {
    const own = isOwnVehicle(x.mode);
    return (
      <>
        <div className={"trip-grid " + (own ? "when" : "three")}>
          <div><label className="form-label" htmlFor={"d-" + x.id}>Dia</label><input id={"d-" + x.id} type="date" className="field-input form-field" value={x.departDate} max={back ? undefined : t.arriveDate || undefined} onChange={(e) => setTransport(x.id, { departDate: e.target.value })} /></div>
          <div><label className="form-label" htmlFor={"h-" + x.id}>Hora de sortida</label><input id={"h-" + x.id} type="time" className="field-input form-field" value={x.departTime} onChange={(e) => setTransport(x.id, { departTime: e.target.value })} /></div>
          {!own && <div><label className="form-label" htmlFor={"a-" + x.id}>Hora d&apos;arribada</label><input id={"a-" + x.id} type="time" className="field-input form-field" value={x.arriveTime} onChange={(e) => setTransport(x.id, { arriveTime: e.target.value })} /></div>}
        </div>
        {timeHint(x)}
      </>
    );
  };

  return createPortal(
    <div className="modal-overlay trip-overlay" onClick={(e) => e.stopPropagation()}>
      <div className="modal trip-modal" role="dialog" aria-modal="true" aria-label={t.id ? "Edita el viatge" : "Nou viatge"}>
        <div className="modal-head">
          <div className="modal-title">{t.id ? "Edita el viatge" : "Nou viatge"}</div>
          <button type="button" className="cf-head-close" aria-label="Tanca" onClick={tryClose}>✕</button>
        </div>

        {canCopy && (
          <div className="trip-copy">
            <div><b>Igual que l&apos;anada?</b><div className="t-dim">Els mateixos vehicles i persones, però al revés.</div></div>
            <button type="button" className="btn-outline trip-btn" onClick={copyOutbound}>Copia l&apos;anada a l&apos;inversa</button>
          </div>
        )}
        {copied && (
          <div className="trip-copy" role="status">
            <div><b>Copiada l&apos;anada a l&apos;inversa.</b><div className="t-dim">Cada vehicle torna al lloc d&apos;on havia sortit. Només hi falta l&apos;hora.</div></div>
          </div>
        )}

        {back ? (
          // Cada vehicle diu quan surt: a dalt només hi ha d'on surt tothom.
          <PlaceField label="Punt de partida" concertId={t.fromConcertId} place={t.from} data={data} date={t.date} linkEvents={false} gigOnly onChange={(_, from) => set({ from })}>{null}</PlaceField>
        ) : <PlaceField label="Destí" concertId={t.toConcertId} place={t.to} data={data} date={t.arriveDate} linkEvents={!!t.routeId} gigOnly lloc onChange={setDestination}>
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
        </PlaceField>}

        <div className="cd-subtitle trip-section">Vehicles</div>
        {t.transports.map((x) => {
          const m = modeMeta(x.mode);
          const riders = people.filter((n) => assignmentOf(t, n) === x.id);
          const listId = "veh-" + x.id, own = isOwnVehicle(x.mode);
          return (
            <div key={x.id} id={"veh-card-" + x.id} className="trip-edit-transport">
              <div className="trip-edit-transport-head">
                <Dropdown className="field-input compact-field" value={x.mode} onChange={(e) => {
                  const mode = e.target.value as TransportMode;
                  // Les dades que el nou transport no té no s'han de quedar amagades.
                  setTransport(x.id, { mode, ...(hasTickets(mode) ? {} : { tickets: [] }), ...(isOwnVehicle(mode) ? { arriveTime: "", seats: own && x.seats !== defaultSeats(x.mode) ? x.seats : defaultSeats(mode) } : { driver: "", seats: null, seating: [], km: null, minutes: null, kmSource: "", kmKey: "" }) });
                }}>
                  {TRANSPORT_MODES.map((o) => <option key={o.mode} value={o.mode}><Icon name={o.icon} /> {o.label}</option>)}
                </Dropdown>
                <input className="field-input compact-field" placeholder={m.nameHint} value={x.name} list={m.road ? listId : undefined} onChange={(e) => setTransport(x.id, { name: e.target.value })} />
                {m.road && <datalist id={listId}>{data.vehicles.map((v) => <option key={v} value={v} />)}</datalist>}
                <button type="button" className="cf-head-close" title="Treu aquest transport" aria-label={`Treu ${m.label}`} onClick={() => removeTransport(x.id)}>✕</button>
              </div>
              {back && <div className="trip-place">{when(x)}</div>}
              <PlaceField label={back ? "Punt d'arribada" : "Punt de trobada"} concertId={back ? null : t.fromConcertId} not={back ? t.fromConcertId : null} data={data} date={x.departDate || t.arriveDate} linkEvents={!!t.routeId}
                near={t.transports.filter((v) => v.id !== x.id).map((v) => (back ? v.to : v.from)).filter((p): p is TripPlace => !!p).map((p) => ({ ...p, custom: undefined }))}
                place={back ? goal(x) : x.from ? { ...x.from, custom: true } : ends.from}
                onChange={(id, p) => {
                  // Dins d'una ruta, triar un altre esdeveniment vol dir anar-hi tothom.
                  if (back) { if (id) setDestination(id, p); else setTransport(x.id, { to: { ...p, custom: undefined } }); return; }
                  // Un altre esdeveniment d'origen val per a tot el viatge.
                  if (id !== t.fromConcertId) set({ fromConcertId: id, transports: t.transports.map((v) => (v.id === x.id ? { ...v, from: undefined } : v)) });
                  else setTransport(x.id, { from: id && !p.custom ? undefined : { ...p, custom: undefined } });
                }}>
                {!back && when(x)}
              </PlaceField>
              {own && (
                <>
                  <RoadInfo from={point(x)} to={goal(x)} ready={pointReady(x)} value={x} onChange={(v) => setTransport(x.id, v)}>{estimate(x)}</RoadInfo>
                  <TripSeats vehicle={x} riders={riders} people={people} whereIs={whereIs}
                    onSeats={(n) => setTransport(x.id, { seats: n })} onDriver={(n) => seat(x, 0, n)} onPassengers={(l) => setPassengers(x, l)} />
                </>
              )}
              {!own && (
                <>
                  <div className="trip-car-people">
                    <PassengerPicker id={"p-" + x.id} passengers={riders} candidates={people} free={Infinity} where={(n) => (riders.includes(n) ? "" : whereIs(n))} onChange={(l) => setPassengers(x, l)} />
                  </div>
                  <TripRiders passengers={riders} />
                </>
              )}
              {hasTickets(x.mode) && (
                <TripTickets bandId={data.bandId} tickets={x.tickets || []} onBusy={(d) => setUploading((n) => n + d)}
                  onAdd={(k) => { uploadedRef.current.push(k.id); setTickets(x.id, (l) => [...l, k]); }}
                  onRemove={(id) => setTickets(x.id, (l) => l.filter((k) => k.id !== id))} />
              )}
            </div>
          );
        })}
        <AddVehicle key={t.transports.length} first={!t.transports.length} onAdd={addTransport} />

        {(t.transports.length > 0 || Object.keys(t.assignments).length > 0) && <TripUnassigned people={people} choices={choices} placeOf={placeOf} onAssign={assign} />}


        <div className="trip-section"><label className="form-label">Notes</label><textarea className="field-input form-field" rows={3} placeholder="Parades, material que s'ha de carregar, bitllets…" value={t.notes} onChange={(e) => set({ notes: e.target.value })} /></div>
        <div className="trip-credits">Adreces i rutes: ICGC · OSRM (FOSSGIS) · CartoCiudad CC-BY 4.0 scne.es · © OpenStreetMap</div>

        <button type="button" role="switch" aria-checked={t.published} className={"trip-publish-switch" + (t.published ? " on" : "")} onClick={() => set({ published: !t.published })}>
          <span className="trip-switch" aria-hidden="true" />
          <span><b>Publicat</b><span className="t-dim">{t.published ? "El veuen els membres que fan el viatge." : "Els membres encara no el veuen."}</span></span>
        </button>

        {error && <div className="trip-error" role="alert">{error}</div>}
        <div className="modal-actions">
          {t.id && <button type="button" className="btn-danger-outline" disabled={busy} onClick={() => setConfirm("delete")}>Elimina</button>}
          <span className="spacer"></span>
          <button type="button" className="btn-outline" disabled={busy} onClick={tryClose}>Cancel·la</button>
          <button type="button" className="btn-save" disabled={busy || uploading > 0 || calculating} onClick={save}>{busy ? "Desant…" : uploading ? "Pujant bitllets…" : calculating ? "Calculant km…" : "Desa"}</button>
        </div>
      </div>
      {confirm === "delete" && <ConfirmDialog message="Vols eliminar aquest viatge? No es pot desfer." busy={busy} onConfirm={remove} onCancel={() => setConfirm("")} />}
      {confirm === "close" && <ConfirmDialog message="Tens canvis sense desar. Vols sortir igualment?" confirmLabel="Surt sense desar" cancelLabel="Continua editant" onConfirm={close} onCancel={() => setConfirm("")} />}
    </div>,
    document.body
  );
}
