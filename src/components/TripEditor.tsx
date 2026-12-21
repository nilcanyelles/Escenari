"use client";

import Icon from "@/components/Icon";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import RoadInfo from "@/components/RoadInfo";
import TripTickets from "@/components/TripTickets";
import PlaceInputs from "@/components/PlaceInputs";
import ConfirmDialog from "@/components/ConfirmDialog";
import PlaceDot, { type PlaceIcon } from "@/components/PlaceDot";
import { PosterDate } from "@/components/DayPartIcon";
import { llocKind } from "@/lib/route-sheet";
import { deleteTripAction, discardTicketsAction, saveTripAction } from "@/app/(app)/rutes/actions";
import { addDays, capitalize, formatDateFull, formatDateShort } from "@/lib/format";
import { normalize } from "@/lib/text";
import {
  ARRIVAL_MARGIN, shortName, isVerified, arrivalPoint, arrivalTime, assignmentOf, blankTransport, compareConcerts, concertPlace, concertShortName, defaultArrival, defaultSeats, EMPTY_PLACE, findConcert, formatMinutes, hasTickets, isOwnVehicle, MAX_SEATS, isReturn, isUsablePlace, meetingPoint, modeMeta, NOT_GOING, ON_OWN, outboundOf, placeLabel, realDate, REST_MINUTES, restMinutes, reverseTrip, routeKey, routeVia, seatPlan, tripChain, stopTimes, shiftTime, timeWithMargin, TRANSPORT_MODES,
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
  return c.kind === "bolo" ? { ...p, name: "Actuació" } : p;
}
// La icona de cada lloc del full de ruta, la mateixa que el seu pin al mapa.
function spotIcon(s: TripPlace, c: TripConcert): PlaceIcon {
  if (c.hotel && s.address === c.hotel.address) return "hotel";
  const k = llocKind(s.name);
  return k === "parking" ? "parking" : k === "actuacio" ? "gig" : "dot";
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
    { key: "own", label: own.name, sub: own.address || undefined, icon: <PlaceDot icon="gig" />, pick: () => onChange(concertId, concertPlace(concert)) },
    ...(concert.spots || []).filter((s) => !(lloc && concert.hotel && s.address === concert.hotel.address) && spotIcon(s, concert) !== "gig").map((s, i) => ({
      key: "spot" + i, label: s.name, sub: s.address || undefined, icon: <PlaceDot icon={spotIcon(s, concert)} />,
      pick: () => onChange(concertId, { ...s, custom: true }),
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
// (d'un bolo a un altre, o a dormir a un allotjament).
type Tab = string;
type Pair = Record<string, TripInput | null>;
type Panel =
  | { kind: "dest" } | { kind: "backtime" } | { kind: "leg" }
  | { kind: "time" | "place" | "car"; id: string }
  | { kind: "people"; id: string; next?: boolean } // qui condueix i qui hi va; "next": pas 2 d'afegir-ne un
  | { kind: "stop"; id: string; stop?: string } // sense "stop": quina mena de parada
  | { kind: "person"; name: string }
  | { kind: "add"; step: 1 | 2 | 3; id?: string };

const Dots = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;
const Plus = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>;
const initials = (n: string) => n.trim().slice(0, 2).toUpperCase();

// Un panell que puja des de baix (al mòbil) amb una sola cosa per fer.
// Una roda per lliscar (com la del rellotge del mòbil). Amb el teclat, fletxes.
const ROW = 36;
// "loop": roda infinita (les hores i els minuts): després del 23 torna el 00.
// El número del mig es marca mentre es llisca; en deixar-la, queda triat.
function Wheel({ label, items, value, onChange, loop = false }: { label: string; items: { v: string; label: string }[]; value: string; onChange: (v: string) => void; loop?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const n = items.length, reps = loop ? 7 : 1, mid = loop ? 3 * n : 0;
  const idx = Math.max(0, items.findIndex((i) => i.v === value));
  const wrap = (r: number) => ((r % n) + n) % n;
  const [live, setLive] = useState(mid + idx);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cur = Math.round(el.scrollTop / ROW);
    if (wrap(cur) !== idx || (loop && (cur < n || cur >= (reps - 1) * n))) { el.scrollTop = (mid + idx) * ROW; setLive(mid + idx); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  const settle = (el: HTMLDivElement) => {
    const r = Math.max(0, Math.min(n * reps - 1, Math.round(el.scrollTop / ROW))), i = wrap(r);
    // Lluny del mig, torna discretament a la còpia del mig: la roda no s'acaba mai.
    if (loop && (r < 2 * n || r >= (reps - 2) * n)) { el.scrollTop = (mid + i) * ROW; setLive(mid + i); }
    if (items[i].v !== value) onChange(items[i].v);
  };
  const go = (r: number) => { const el = ref.current; if (!el) return; const to = loop ? r : Math.max(0, Math.min(n - 1, r)); el.scrollTo({ top: to * ROW, behavior: "smooth" }); };
  return (
    <div className="te-roll-col" ref={ref} role="listbox" aria-label={label} tabIndex={0} aria-activedescendant={undefined}
      onScroll={(e) => { const el = e.currentTarget; setLive(Math.round(el.scrollTop / ROW)); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => settle(el), 130); }}
      onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); go(live + (e.key === "ArrowDown" ? 1 : -1)); } }}>
      <div className="te-roll-pad" aria-hidden="true" />
      {Array.from({ length: n * reps }, (_, r) => (
        <div key={r} role="option" aria-selected={r === live} className={"te-roll-item" + (r === live ? " on" : "")} onClick={() => go(r)}>{items[r % n].label}</div>
      ))}
      <div className="te-roll-pad" aria-hidden="true" />
    </div>
  );
}
const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => ({ v: two(i), label: two(i) }));
const MINUTES = Array.from({ length: 60 }, (_, i) => ({ v: two(i), label: two(i) }));
// «Ds 13 mar»: curt, perquè hi càpiga a la roda.
const dayLabel = (d: string) => {
  const parts = new Intl.DateTimeFormat("ca", { weekday: "short", day: "numeric", month: "short" }).formatToParts(new Date(d + "T12:00:00"));
  const get = (t: string) => (parts.find((p) => p.type === t)?.value || "").replace(/\./g, "").replace(/^de /, "").trim();
  return capitalize(`${get("weekday")} ${get("day")} ${get("month").slice(0, 3)}`);
};
// Dia, hora i minuts, tot lliscant.
function TimeWheel({ date, time, base, noDay = false, onChange }: { date: string; time: string; base: string; noDay?: boolean; onChange: (date: string, time: string) => void }) {
  const [days] = useState(() => Array.from({ length: 9 }, (_, i) => addDays(date || base, i - 4)));
  const d = date || base, [h, m] = (time || "12:00").split(":");
  return (
    <div className={"te-roll" + (noDay ? " two" : "")}>
      {!noDay && <Wheel label="Dia" items={days.map((v) => ({ v, label: dayLabel(v) }))} value={d} onChange={(v) => onChange(v, `${h}:${m}`)} />}
      <Wheel loop label="Hora" items={HOURS} value={h} onChange={(v) => onChange(d, `${v}:${m}`)} />
      <Wheel loop label="Minuts" items={MINUTES} value={m} onChange={(v) => onChange(d, `${h}:${v}`)} />
    </div>
  );
}

// En afegir un vehicle: els tres passos (transport, qui hi va, d'on surt), amb
// un tic als que ja estan fets.
// "go": per tornar a un pas d'abans (o anar a un de fet) tocant-lo.
function Steps({ at, done, mode, go }: { at: 1 | 2 | 3; done: boolean[]; mode?: TransportMode; go?: (step: 1 | 2 | 3) => void }) {
  const steps = [{ icon: mode ? modeMeta(mode).icon : "car", label: "Transport" }, { icon: "user", label: "Qui hi va" }, { icon: "pin", label: "D'on surt" }];
  return (
    <ol className="te-progress" aria-label={`Pas ${at} de 3`}>
      {steps.map((st, i) => {
        // El tic, només als passos d'abans: tornant enrere, el pas actual i els
        // de després (d'on es ve) ja no en tenen.
        const n = (i + 1) as 1 | 2 | 3, can = !!go && n !== at && (n < at || done[i] || done[i - 1]), tick = done[i] && n < at;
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

// Com una persiana: arrossegant-la cap avall (des de dalt de tot del seu
// contingut) es tanca. Si no s'arrossega prou, torna al seu lloc. Les rodes,
// els camps i els botons de més i menys no l'arrosseguen.
function useDragToClose(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let y0 = -1, t0 = 0, dy = 0;
    const reset = (animate: boolean) => {
      el.style.transition = animate ? "transform 0.18s ease-out" : "";
      el.style.transform = "";
      y0 = -1; dy = 0;
    };
    const start = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (e.touches.length !== 1 || el.scrollTop > 0 || target.closest("input, textarea, select, .te-roll-col, .te-stepper")) { y0 = -1; return; }
      y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0;
      el.style.transition = "";
    };
    const move = (e: TouchEvent) => {
      if (y0 < 0) return;
      const d = e.touches[0].clientY - y0;
      if (d <= 0 || el.scrollTop > 0) { if (dy) { el.style.transform = ""; dy = 0; } return; }
      e.preventDefault(); // no fa scroll: arrossega la persiana
      dy = d;
      el.style.transform = `translateY(${d}px)`;
    };
    const end = () => {
      if (y0 < 0) return;
      const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
      if (dy > Math.min(140, el.offsetHeight * 0.3) || fast) {
        el.style.transition = "transform 0.16s ease-in";
        el.style.transform = `translateY(${el.offsetHeight}px)`;
        window.setTimeout(() => close.current(), 150);
        y0 = -1;
      } else reset(true);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", () => reset(true));
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
    };
  }, []);
  return ref;
}

function Sheet({ title, sub, step, tall, onClose, children }: {
  title: string; sub?: ReactNode; step?: ReactNode; tall?: boolean; onClose: () => void; children: ReactNode;
}) {
  const drag = useDragToClose(onClose);
  return (
    <div className="te-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={drag} className={"te-sheet" + (tall ? " tall" : "")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="te-grab" aria-hidden="true" />
        {step}
        <div className="te-sheet-head">
          <div><h3>{title}</h3>{sub && <p className="te-sub">{sub}</p>}</div>
          <button type="button" className="cf-head-close" aria-label="Tanca" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// La cara d'una persona: la foto de perfil o, si no en té, les inicials.
function Face({ name, photo }: { name: string; photo?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return photo ? <img src={`/api/file/${photo}`} alt="" loading="lazy" /> : <>{initials(name)}</>;
}

function Chip({ name, note, photo, pressed, disabled, onClick }: {
  name: string; note?: string; photo?: string; pressed?: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={"te-chip" + (note ? " taken" : "")} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <i aria-hidden="true"><Face name={name} photo={photo} /></i><span>{name}{note && <small>{note}</small>}</span>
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
        : last.to?.stay && last.fromConcertId ? { date: last.arriveDate || last.date, fromConcertId: last.fromConcertId, from: { ...last.to, stay: undefined, custom: true } } : null;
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
  const derive = (there: TripInput, b: TripInput, when: { date: string; time: string }): TripInput => {
    const ids = b.transports.map((x) => x.id);
    let i = 0;
    const r = reverseTrip({ ...there, id: there.id || "" } as Trip, b, () => { const k = i++; return ids[k] || (mirrorIds.current[k] ||= newTransportId()); });
    const old = new Map(b.transports.map((x) => [x.id, x]));
    return {
      ...r, transports: r.transports.map((x) => {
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
    if (!b.transports.length && !Object.keys(b.assignments).length) return true;
    return shape(derive(th, b, when)) === shape(b);
  });
  // Tocar qualsevol cosa de la tornada la deslliga de l'anada.
  const setT = (v: TripInput | ((p: TripInput) => TripInput)) => { if (tab === "back" && mirror) setMirror(false); rawSetT(v); };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"" | "delete" | "close" | "mirror" | "leg">("");
  const [dropStop, setDropStop] = useState<{ id: string; stop: string } | null>(null); // parada per treure, pendent de confirmar
  const [panel, setPanelState] = useState<Panel | null>(null);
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
  const panelRef = useRef<Panel | null>(null);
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
    const b = tripPeople(v, data.concerts, data.people);
    // Qui ja no és convocat només hi surt si encara té plaça en un vehicle.
    return [...b, ...Object.keys(v.assignments).filter((n) => !b.some((p) => normalize(p) === normalize(n)) && v.transports.some((x) => x.id === v.assignments[n]))];
  };
  const people = peopleOf(t);

  const back = isReturn(t), gig = back ? ends.fromConcert : null;
  const goal = (x: TripTransport) => arrivalPoint(t, x, data.concerts);
  const point = (x: TripTransport) => meetingPoint(t, x, data.concerts);
  const pointReady = (x: TripTransport) => isUsablePlace(goal(x), ends.toConcert) && isUsablePlace(point(x), ends.fromConcert);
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
  function setTime(x: TripTransport, patch: Partial<TripTransport>) { auto.current.delete(x.id); setTransport(x.id, patch); }

  // Canviar el dia d'arribada arrossega les sortides que eren el mateix dia.
  const moveDeparts = (was: string, now: string) => t.transports.map((x) => (!x.departDate || x.departDate === was || (now && x.departDate > now) ? { ...x, departDate: now } : x));
  // Si canvia l'hora d'arribada, les sortides dels cotxes es tornen a calcular.
  const follow = () => t.transports.forEach((x) => { if (isOwnVehicle(x.mode)) auto.current.add(x.id); });
  function setDestination(id: string | null, to: TripPlace) {
    const stay = !id && !!t.to?.stay;
    const patch: Partial<TripInput> = { toConcertId: id, to: stay ? { ...to, stay: true } : to };
    // La tornada surt de l'allotjament on acaba l'últim tram.
    if (stay && order[order.indexOf("back") - 1] === tab) setPair((p) => ({ ...p, back: p.back && { ...p.back, from: { ...to, stay: undefined, custom: true } } }));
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
      if (tipRef.current) { tipRef.current = null; setTipState(null); return; }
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
    let last: Trip | null = null, any = false;
    try {
      for (const id of removed) { await deleteTripAction(id); any = true; }
      if (removed.length) setRemoved([]);
      for (const k of order) {
        const v = pair[k];
        if (!v || !worth(v)) continue;
        const pub = publish ?? v.published;
        if (v.id && !changed(k) && pub === v.published) continue;
        // La tornada es desa encara que no tingui hora: l'hora es pot posar més endavant.
        const r = await saveTripAction({ ...v, published: pub, assignments: settledOf(v) });
        if (r.error) { setError((multi ? tabName(k) + ": " : "") + r.error); setTab(k); return; }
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
  // Canviar de transport: les dades que el nou no té no s'han de quedar amagades.
  function changeMode(x: TripTransport, mode: TransportMode) {
    if (mode === x.mode) return;
    const own = isOwnVehicle(x.mode);
    setTransport(x.id, { mode, ...(hasTickets(mode) ? {} : { tickets: [] }), ...(isOwnVehicle(mode) ? { arriveTime: "", seats: own && x.seats !== defaultSeats(x.mode) ? x.seats : defaultSeats(mode) } : { driver: "", external: undefined, seats: null, seating: [], km: null, minutes: null, kmSource: "", kmKey: "" }) });
  }
  // Els tres passos d'afegir un vehicle: s'hi pot anar endavant i enrere.
  const goStep = (id: string, n: 1 | 2 | 3) => setPanel(n === 2 ? { kind: "people", id, next: true } : { kind: "add", step: n, id });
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
  const canCopy = back && !(pair.there && pair.back) && !!there && !uploading && !t.transports.length && !Object.keys(t.assignments).length;
  function copyOutbound() {
    const r = reverseTrip(there!, t, newTransportId);
    setT({ ...r, transports: r.transports.map((x) => ({ ...x, departDate: t.date, departTime: isOwnVehicle(x.mode) ? t.departTime : "" })) });
  }
  // El nom de cada pestanya: l'anada, la tornada i, els trams entremig, on van.
  function tabName(k: Tab): string {
    if (k === "there") return "Anada";
    if (k === "back") return "Tornada";
    const v = pair[k], c = v && findConcert(data.concerts, v.toConcertId);
    return c ? concertShortName(c) : (v && placeLabel(v.to)) || "Tram";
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
  // Afegeix un tram just abans de la tornada: a un altre bolo o a dormir a un
  // lloc. La tornada passa a sortir d'on acaba el tram nou.
  function addLeg(to: { gig?: TripConcert; place?: TripPlace }) {
    const bi = order.indexOf("back"), prev = pair[order[bi - 1]], b = pair.back;
    if (bi < 1 || !prev || !b) return;
    const endGig = findConcert(data.concerts, prev.toConcertId);
    const day = endGig ? realDate(endGig) : prev.arriveDate || prev.date;
    const patch: Partial<TripInput> = to.gig
      ? { date: to.gig.date, toConcertId: to.gig.id, fromConcertId: endGig?.id || null }
      : { date: day, arriveDate: day, arriveTime: "", fromConcertId: endGig?.id || null, to: { ...to.place!, stay: true } };
    const leg = legFrom(prev, patch, endGig ? undefined : prev.to);
    const k = "m" + legNo.current++;
    const nb: TripInput = to.gig
      ? { ...b, fromConcertId: to.gig.id, from: EMPTY_PLACE, date: realDate(to.gig), arriveDate: realDate(to.gig) }
      : { ...b, fromConcertId: endGig?.id || prev.fromConcertId || b.fromConcertId, from: { ...to.place!, stay: undefined, custom: true } };
    if (to.gig) setWhen((w) => ({ ...w, date: "" }));
    setPair((p) => ({ ...p, [k]: leg, back: nb }));
    setOrder((o) => [...o.slice(0, bi), k, ...o.slice(bi)]);
    setTab(k);
    setPanel(to.place && !to.place.address ? { kind: "dest" } : null);
  }
  // Treu un tram entremig: el que venia després torna a sortir d'on sortia aquest.
  function removeLeg(k: Tab) {
    const i = order.indexOf(k), gone = pair[k], nk = order[i + 1], next = nk ? pair[nk] : null;
    if (i < 1 || !gone) return;
    let n: TripInput | null = null;
    if (next) {
      const ret = isReturn(next);
      const fromGig = gone.fromConcertId || (ret ? pair[order[i - 1]]?.fromConcertId || next.fromConcertId : null);
      const g = ret && fromGig !== next.fromConcertId ? findConcert(data.concerts, fromGig) : null;
      n = {
        ...next, fromConcertId: fromGig, ...(g ? { date: realDate(g), arriveDate: realDate(g) } : {}),
        from: gone.fromConcertId ? EMPTY_PLACE : ret ? { ...gone.from, custom: true } : gone.from,
        transports: next.transports.map((x) => (x.from && gone.to.address && x.from.address === gone.to.address ? { ...x, from: gone.fromConcertId ? undefined : { ...gone.from } } : x)),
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
    // Si ja hi anava, canvien de plaça; si no, qui hi havia es queda sense transport.
    if (at >= 0) seats[at] = was;
    const leaves = at < 0 ? was : "";
    const assignments = Object.fromEntries(Object.entries(settled()).filter(([n]) => ![name, leaves].some((p) => p && normalize(p) === normalize(n))));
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
    const base = settled();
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
  // Qui condueix és de fora del grup (un taxi, un xofer): només se n'escriu el nom.
  function setExternal(x: TripTransport, on: boolean) {
    // Qui condueia passa a ser passatger, si hi cap; si no, es queda sense transport.
    const was = on && !x.external ? x.driver : "", fits = passengerSeat(x) > 0;
    set({
      transports: t.transports.map((v) => (v.id === x.id ? { ...v, external: on || undefined, driver: "", seating: (v.seating || []).map((n, i) => (i === 0 ? "" : n)) } : v)),
      ...(was && !fits ? { assignments: Object.fromEntries(Object.entries(t.assignments).filter(([n]) => normalize(n) !== normalize(was))) } : {}),
    });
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
    const s = c && (c.spots || []).find((v) => v.address === p.address);
    return c && s ? { c, name: (c.hotel && s.address === c.hotel.address ? "Allotjament" : s.name) || "Lloc" } : null;
  };
  const label = (p: TripPlace) => { const sp = sheetSpot(p); return sp ? concertPlace(sp.c).name : placeLabel(p); };
  const placeSub = (p: TripPlace, what: string) => { const sp = sheetSpot(p); return sp ? `${sp.name} del full de ruta` : what; };
  const photo = (n: string) => data.photos?.[n] || data.photos?.[Object.keys(data.photos || {}).find((k) => normalize(k) === normalize(n)) || ""] || undefined;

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
    const from = point(x), to = goal(x), min = road(x), rest = restMinutes(x);
    const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min + rest) : null;
    const day = (d: string) => (d && d !== (back ? t.date : t.arriveDate) ? ` · ${formatDateShort(d)}` : "");
    const name = transportName(x), stops = own ? x.stops || [] : [], times = stopTimes(x);
    const timeBtn = (time: string, what: string) => (
      <button type="button" className={"te-time" + (lateness(x) ? " " + lateness(x)!.kind : "")} aria-label={`${what}: ${time || "per posar"}`} aria-expanded={isOwnVehicle(x.mode) ? tip?.id === x.id : undefined}
        onClick={(e) => {
          if (!isOwnVehicle(x.mode)) { setPanel({ kind: "time", id: x.id }); return; }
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
    const endBtn = (p: TripPlace, what: string) => (
      <button type="button" className="te-place" onClick={() => setPanel({ kind: "dest" })}>
        <b className={known(p) ? "" : "te-missing"}>{known(p) ? label(p) : back ? "Tria d'on surten" : "Tria el destí"}</b><span>{known(p) ? placeSub(p, what) : what}</span>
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
        <button key={i} type="button" className="te-seat free" aria-label={driverSeat(i) ? "Tria qui condueix" : "Plaça lliure: tria qui hi va"} onClick={() => setPanel({ kind: "people", id: x.id })}>
          <i aria-hidden="true">{driverSeat(i) ? <Icon name="wheel" /> : <Plus />}</i><small>{driverSeat(i) ? "Conductor" : "Lliure"}</small>
        </button>
      );
      const ext = driverSeat(i) && !!x.external, pic = ext ? undefined : photo(n);
      return (
        <button key={i} type="button" className={"te-seat" + (driverSeat(i) ? " drv" : "") + (pic ? " pic" : "")} title={driverSeat(i) ? (ext ? "Condueix (extern)" : "Condueix") : undefined}
          onClick={() => setPanel(ext ? { kind: "people", id: x.id } : { kind: "person", name: n })}>
          <i aria-hidden="true">{pic ? <Face name={n} photo={pic} /> : driverSeat(i) ? <Icon name="wheel" /> : initials(n)}{pic && driverSeat(i) && <span className="te-wheel"><Icon name="wheel" /></span>}</i>
          <small title={n}>{shortName(n)}</small>
        </button>
      );
    };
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
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot end" />{endBtn(from, "Sortida cap a casa")}</li>
              {stopRows}
              <li><span className="te-time static">{x.arriveTime || eta?.time || "--:--"}</span><span className="te-dot" />{placeBtn(to, eta ? "Arribada aproximada" : "Punt d'arribada", "Tria on arriba")}</li>
            </>
          ) : (
            <>
              <li>{timeBtn(x.departTime, "Hora de sortida")}<span className="te-dot" />{placeBtn(from, "Punt de trobada", "Tria el punt de trobada")}</li>
              {stopRows}
              <li>
                <button type="button" className="te-time" aria-label={`Hora d'arribada: ${x.arriveTime || t.arriveTime || "per posar"}`} onClick={() => (own ? setTip({ id: x.id, left: 0, top: 0, bottom: 0, up: false, edit: true, arrive: true }) : setPanel({ kind: "time", id: x.id }))}>{x.arriveTime || t.arriveTime || "--:--"}</button>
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
          {plan ? <>{[0, ...plan.seats.map((n, i) => i).filter((i) => i > 0 && plan.seats[i]), ...plan.seats.map((n, i) => i).filter((i) => i > 0 && !plan.seats[i])].map((i) => seatBtn(plan.seats[i], i))}{x.seats == null && seatBtn("", plan.seats.length)}</>
            : <>{riders.map((n, i) => seatBtn(n, i + 1))}{seatBtn("", riders.length + 1)}</>}
        </div>
        {plan && plan.left.length > 0 && <div className="trip-place-hint warn">Sense plaça: {plan.left.join(", ")}.</div>}
      </article>
    );
  };

  // Qui encara no va enlloc, i a sota qui va pel seu compte o no fa el viatge.
  const loose = people.filter((n) => { const a = placeOf(n); return !a || a === ON_OWN || a === NOT_GOING; });
  // La tornada que ve just després d'un tram a dormir surt de l'allotjament.
  const fromStay = back && !!pair[order[order.indexOf(tab) - 1]]?.to?.stay;
  const destName = back
    ? (ends.fromConcert && !fromStay ? concertShortName(ends.fromConcert) : placeLabel(ends.from)) || "Tria d'on surten"
    : (ends.toConcert ? concertShortName(ends.toConcert) : placeLabel(ends.to)) || "Tria el destí";
  // Una tornada que surt d'un allotjament no surt del bolo.
  const posterGig = back ? (fromStay ? null : ends.fromConcert) : ends.toConcert;
  const posterPlace = back ? ends.from : ends.to;

  // La bombolla de l'hora de sortida: el càlcul i un llapis per canviar-la.
  function timeTip(): ReactNode {
    const x = tip && byId(tip.id);
    if (!tip || !x) return null;
    const at = !back ? suggested(x) : null, min = road(x), rest = restMinutes(x), sync = syncMinutes(x);
    // Editant l'hora: una finestra al mig de la pantalla, amb les rodes.
    if (tip.edit) {
      const c = ends.toConcert, due = tip.arrive && c ? defaultArrival(c) : null;
      const value = tip.arrive ? t.arriveTime : x.departTime;
      return (
        <div className="te-scrim te-pop-scrim" onClick={(e) => { if (e.target === e.currentTarget) setTip(null); }}>
          <div className="te-pop" role="dialog" aria-modal="true" aria-label={tip.arrive ? "Hora d'arribada" : "Hora de sortida"}>
            <div className="te-tip-head">
              <span><small>{tip.arrive ? "Hora d'arribada" : back ? "Sortida" : "Hora de sortida"}</small><b>{value || "--:--"}</b></span>
              <button type="button" className="cf-head-close" aria-label="Tanca" onClick={() => setTip(null)}>✕</button>
            </div>
            {tip.arrive
              ? <TimeWheel date={t.arriveDate} time={t.arriveTime} base={t.arriveDate} onChange={(d, h) => { follow(); set({ arriveDate: d, arriveTime: h, transports: moveDeparts(t.arriveDate, d) }); }} />
              : <TimeWheel date={x.departDate} time={x.departTime} base={back ? t.date : t.arriveDate} onChange={(d, h) => setTime(x, { departDate: back ? nightDate(x.departDate, d, h) : d, departTime: h })} />}
            {!tip.arrive && lateNote(x)}
            <div className="te-pop-links">
              {!tip.arrive && at && (at.time !== x.departTime || at.date !== x.departDate) && (
                <button type="button" className="te-reset" onClick={() => { auto.current.add(x.id); setTransport(x.id, { departDate: at.date, departTime: at.time }); }}><Icon name="clock" /><span>Torna a l&apos;hora recomanada</span><b>{at.time}</b></button>
              )}
              {due?.time && (due.time !== t.arriveTime || due.date !== t.arriveDate) && (
                <button type="button" className="te-reset" onClick={() => { follow(); set({ arriveDate: due.date, arriveTime: due.time, transports: moveDeparts(t.arriveDate, due.date) }); }}><Icon name="file" /><span>Torna a l&apos;hora del full de ruta</span><b>{due.time}</b></button>
              )}
            </div>
            <div className="te-sheet-foot"><button type="button" className="btn-save" onClick={() => setTip(null)}>Fet</button></div>
          </div>
        </div>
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
        <Sheet title="Hora de tornada" sub="La mateixa per a tots els cotxes i furgonetes." onClose={closeIt}>
          <div className="te-big">{when.time || "--:--"}</div>
          <TimeWheel date={when.date || t.date} time={when.time} base={t.date} onChange={(date, time) => setWhen({ date: nightDate(when.date || t.date, date, time), time })} />
          {done}
        </Sheet>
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
      const h = (endGig || findConcert(data.concerts, prev.fromConcertId))?.hotel;
      return (
        <Sheet title="Afegeix un tram" sub={`Després de ${endGig ? concertShortName(endGig) : placeLabel(prev.to) || "l'últim tram"}. La tornada sortirà d'on acabi.`} onClose={closeIt}>
          <div className="te-label">A un altre esdeveniment</div>
          {gigs.map((c) => (
            <button key={c.id} type="button" className="te-opt" onClick={() => addLeg({ gig: c })}>
              <span className="te-car-ic"><PlaceDot icon="gig" /></span>
              <span><b>{concertShortName(c)}</b><small>{capitalize(formatDateShort(c.date))}{c.venue ? " · " + c.venue : ""}</small></span>
            </button>
          ))}
          {!gigs.length && <p className="te-sub">No hi ha cap altre esdeveniment fins a una setmana després.</p>}
          <div className="te-label">A dormir</div>
          {h?.address && (
            <button type="button" className="te-opt" onClick={() => addLeg({ place: { name: h.name || "Allotjament", address: h.address, city: "", ...(h.lat != null && h.lon != null ? { lat: h.lat, lon: h.lon } : {}) } })}>
              <span className="te-car-ic"><PlaceDot icon="hotel" /></span><span><b>{h.name || "Allotjament"}</b><small>{h.address}</small></span>
            </button>
          )}
          <button type="button" className="te-opt" onClick={() => addLeg({ place: EMPTY_PLACE })}>
            <span className="te-car-ic"><Icon name="pin" /></span><span><b>Un altre lloc</b><small>Un hotel d&apos;una altra ciutat, una casa…</small></span>
          </button>
        </Sheet>
      );
    }
    if (panel.kind === "dest") return (
      <Sheet title={back ? "D'on surten" : "Destí"} tall onClose={closeIt}>
        {back ? (
          <PlaceField label="Punt de partida" concertId={t.fromConcertId} place={t.from} data={data} date={t.date} linkEvents={false} gigOnly onChange={(_, from) => set({ from })}>{null}</PlaceField>
        ) : (
          <PlaceField label="Destí" concertId={t.toConcertId} place={t.to} data={data} date={t.arriveDate} linkEvents={!!t.routeId} gigOnly lloc onChange={setDestination}>
            <div className="trip-grid when">
              <div><label className="form-label" htmlFor="trip-d2">Dia</label><input id="trip-d2" type="date" className="field-input form-field" value={t.arriveDate}
                onChange={(e) => { follow(); set({ arriveDate: e.target.value, transports: moveDeparts(t.arriveDate, e.target.value) }); }} /></div>
              <div><label className="form-label" htmlFor="trip-h2">Hora d&apos;arribada</label><input id="trip-h2" type="time" className="field-input form-field" value={t.arriveTime} onChange={(e) => { follow(); set({ arriveTime: e.target.value }); }} /></div>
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
                  return <button type="button" className="trip-link" onClick={() => { follow(); set({ arriveDate: due.date, arriveTime: due.time, transports: moveDeparts(t.arriveDate, due.date) }); }}>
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
    if (panel.kind === "add") {
      const x = panel.id ? byId(panel.id) : null;
      // Tornant al pas 1, el vehicle ja existeix: triar un altre transport el canvia.
      if (panel.step === 1) return (
        <Sheet title="Com hi aneu?" step={<Steps at={1} mode={x?.mode} done={[!!x, !!x && (ridersOf(x).length > 0 || !!x.driver), !!x && known(back ? goal(x) : point(x))]} go={x ? (n) => goStep(x.id, n) : undefined} />} onClose={closeIt}>
          <div className="te-modes">
            {TRANSPORT_MODES.map((m) => (
              <button key={m.mode} type="button" className="te-mode" aria-pressed={x ? m.mode === x.mode : undefined}
                onClick={() => { if (x) { changeMode(x, m.mode); goStep(x.id, 2); } else { const id = addTransport(m.mode); setPanel({ kind: "people", id, next: true }); } }}>
                <Icon name={m.icon} />{m.label}
              </button>
            ))}
          </div>
        </Sheet>
      );
      if (!x) return null;
      return (
        <Sheet title={back ? "On arriba?" : "D'on surt?"} step={<Steps at={3} mode={x.mode} done={[true, ridersOf(x).length > 0 || !!x.driver, known(back ? goal(x) : point(x))]} go={(n) => goStep(x.id, n)} />} tall
          onClose={closeIt}>
          {vehiclePlace(x)}
          <div className="te-sheet-foot te-foot-two">
            <button type="button" className="btn-outline" onClick={() => goStep(x.id, 2)}>Enrere</button>
            <button type="button" className="btn-save" onClick={() => setPanel(null)}>Fet</button>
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
          {cur && isOwnVehicle(cur.mode) && (cur.external || normalize(cur.driver) !== normalize(n)) && (
            <button type="button" className="te-opt" onClick={pick(() => seat(cur, 0, n))}><span className="te-car-ic"><Icon name="wheel" /></span><span><b>Que condueixi</b><small>{cur.driver ? (cur.external ? `En lloc de ${cur.driver}` : `${cur.driver} passa a una altra plaça`) : ""}</small></span></button>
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
    // Tot de cop: primer qui condueix i, a sota, qui més hi va. Primer surten
    // qui ja hi va i qui encara no té transport; a baix, qui va en un altre.
    if (panel.kind === "people") {
      const mine = ridersOf(x), plan = own ? seatPlan(x, mine) : null;
      const drv = plan && !x.external ? plan.seats[0] : "";
      const passengers = mine.filter((n) => !drv || normalize(n) !== normalize(drv));
      const free = !plan || x.seats == null ? Infinity : plan.seats.length - 1 - plan.seats.slice(1).filter(Boolean).length;
      const near = people.filter((n) => !placeOf(n) || placeOf(n) === x.id), far = people.filter((n) => placeOf(n) && placeOf(n) !== x.id);
      const note = (n: string) => (placeOf(n) && placeOf(n) !== x.id ? whereIs(n) : undefined);
      const next = panel.next ? () => setPanel({ kind: "add", step: 3, id: x.id }) : closeIt;
      const togglePassenger = (n: string) => {
        if (passengers.includes(n)) { assign(n, ""); return; }
        if (!own) { assign(n, x.id); return; }
        const i = passengerSeat(x);
        if (i > 0) seat(x, i, n);
      };
      return (
        <Sheet title="Qui hi va?" step={panel.next ? <Steps at={2} mode={x.mode} done={[true, ridersOf(x).length > 0 || !!x.driver, known(back ? goal(x) : point(x))]} go={(n) => goStep(x.id, n)} /> : undefined} sub={panel.next ? undefined : name} onClose={closeIt}>
          {own && (
            <>
              <div className="te-label first">Qui condueix</div>
              <div className="te-chips">
                {[...near, ...far].filter((n) => !passengers.includes(n) || n === drv).map((n) => (
                  <Chip key={n} name={n} photo={photo(n)} note={note(n)} pressed={n === drv} onClick={() => seat(x, 0, n === drv ? "" : n)} />
                ))}
                <button type="button" className="te-chip ext" aria-pressed={!!x.external} onClick={() => setExternal(x, !x.external)}>
                  <i aria-hidden="true"><Icon name="wheel" /></i><span>Conductor extern<small>Taxi, runner, xofer…</small></span>
                </button>
              </div>
              {x.external && (
                <input className="field-input form-field te-ext" autoFocus aria-label="Nom del conductor extern" placeholder="Nom: Taxi Vic, el runner, el xofer…"
                  value={x.driver} onChange={(e) => setTransport(x.id, { driver: e.target.value })} />
              )}
            </>
          )}
          <div className={"te-label" + (own ? "" : " first")}>{own ? "Passatgers" : "Qui hi va"}{Number.isFinite(free) ? ` · ${free === 1 ? "1 plaça lliure" : `${free} places lliures`}` : ""}</div>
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
            {[...near, ...far].filter((n) => n !== drv).map((n) => {
              const on = passengers.includes(n);
              return <Chip key={n} name={n} photo={photo(n)} note={note(n)} pressed={on} disabled={!on && free <= 0} onClick={() => togglePassenger(n)} />;
            })}
          </div>
          <div className={"te-sheet-foot" + (panel.next ? " te-foot-two" : "")}>
            {panel.next && <button type="button" className="btn-outline" onClick={() => goStep(x.id, 1)}>Enrere</button>}
            <button type="button" className="btn-save" onClick={next}>{panel.next ? "Següent" : "Fet"}</button>
          </div>
        </Sheet>
      );
    }
    if (panel.kind === "stop") {
      const st = (x.stops || []).find((v) => v.id === panel.stop);
      if (!st) return null;
      const riders = ridersOf(x).filter((n) => x.external || !x.driver || normalize(n) !== normalize(x.driver));
      const cands = [...riders, ...people.filter((n) => !placeOf(n))];
      const toggle = (n: string) => {
        const on = st.people.includes(n);
        // Qui encara no té transport, en recollir-lo, ja va en aquest vehicle.
        if (!on && placeOf(n) !== x.id) { const i = own ? passengerSeat(x) : 0; if (own && i < 0) return; if (own) seat(x, i, n); else assign(n, x.id); }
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
          {cands.length ? <div className="te-chips">{cands.map((n) => <Chip key={n} name={n} photo={photo(n)} pressed={st.people.includes(n)} onClick={() => toggle(n)} />)}</div>
            : <p className="te-sub">No hi ha ningú més en aquest vehicle.</p>}
          {shareRow(x, st)}
          {done}
        </Sheet>
      );
    }
    if (panel.kind === "place") return <Sheet title={back ? "Punt d'arribada" : "Punt de trobada"} sub={name} tall onClose={closeIt}>{vehiclePlace(x)}{done}</Sheet>;
    if (panel.kind === "time") {
      const at = !back && own ? suggested(x) : null, min = road(x);
      const eta = back && min != null && x.departTime ? shiftTime(x.departDate, x.departTime, min + restMinutes(x)) : null;
      return (
        <Sheet title={back ? "Hora de tornada" : "Hora de sortida"} sub={`${name}${placeLabel(point(x)) ? " · des de " + placeLabel(point(x)) : ""}`} onClose={closeIt}>
          <div className="te-big">{x.departTime || "--:--"}</div>
          {at && min != null && (
            <div className="te-calc">
              <div><span>Arribada al destí</span><b>{t.arriveTime}</b></div>
              <div><span>Carretera</span><b>{formatMinutes(min)}</b></div>
              <div><span>Marge</span><b>{formatMinutes(timeWithMargin(min) - min)}</b></div>
              {restMinutes(x) > 0 && <div><span>Parades per descansar</span><b>{formatMinutes(restMinutes(x))}</b></div>}
              <div><span>Sortida calculada</span><b>{at.time}{at.date !== t.arriveDate ? ` (${formatDateShort(at.date)})` : ""}</b></div>
            </div>
          )}
          {!back && own && min == null && <p className="te-sub">Quan hi hagi el punt de trobada, l&apos;hora es calcularà sola.</p>}
          {eta && <div className="te-calc"><div><span>Arribada aproximada</span><b>{eta.time}{eta.date !== x.departDate ? ` (${formatDateShort(eta.date)})` : ""}</b></div></div>}
          <div className="te-label first">Sortida</div>
          <TimeWheel date={x.departDate} time={x.departTime} base={back ? t.date : t.arriveDate} onChange={(d, h) => setTime(x, { departDate: back ? nightDate(x.departDate, d, h) : d, departTime: h })} />
          {!own && (
            <>
              <div className="te-label">Arribada</div>
              <TimeWheel noDay date={x.departDate} time={x.arriveTime} base={back ? t.date : t.arriveDate} onChange={(_, h) => setTransport(x.id, { arriveTime: h })} />
            </>
          )}
          <div className="te-sheet-foot two">
            {at && (at.time !== x.departTime || at.date !== x.departDate)
              ? <button type="button" className="btn-outline" onClick={() => { auto.current.add(x.id); setTransport(x.id, { departDate: at.date, departTime: at.time }); }}>Torna a l&apos;hora recomanada</button>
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
              changeMode(x, m.mode);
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
      <div className="modal trip-modal te" role="dialog" aria-modal="true" aria-label={t.id ? "Edita el viatge" : "Nou viatge"} onScroll={() => { if (tipRef.current) setTip(null); }}>
        <div className="te-top">
          <span className="te-round-gap" aria-hidden="true" />
          <h2>{multi ? "Viatges del bolo" : t.id ? "Edita el viatge" : "Nou viatge"}</h2>
          <button type="button" className="te-round" aria-label="Tanca" onClick={tryClose}><Icon name="x" /></button>
        </div>

        {/* Com la capçalera del bolo a l'inici del grup: grup, esdeveniment, població, lloc i data. */}
        <div className="te-poster cd-poster bento-next-poster" style={{ ["--band-accent" as string]: data.colors?.[0] || "#8b7bff", ["--band-accent-2" as string]: data.colors?.[1] || data.colors?.[0] || "#8b7bff" }}>
          <div className="cd-poster-glow" aria-hidden="true" />
          <div className="cd-poster-kicker">{data.bandName}</div>
          {posterGig ? (
            <>
              <div className="cd-poster-subtitle">{posterGig.title || (posterGig.kind === "bolo" ? "concert" : posterGig.kind === "reunio" ? "reunió" : posterGig.kind)}</div>
              <div className="cd-poster-title">{(posterGig.city || posterGig.venue).split(",")[0]}</div>
              <PosterDate date={posterGig.date} time={posterGig.time} exactTime={posterGig.exactTime} />
            </>
          ) : (
            <>
              <div className="cd-poster-subtitle">{t.to?.stay ? "a dormir" : back ? "sortida" : "destí"}</div>
              <div className="cd-poster-title">{destName}</div>
              <PosterDate date={back ? t.date : t.arriveDate} />
            </>
          )}
        </div>

        {multi && (
          <div className="te-tabs" role="tablist">
            {order.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={busy || uploading > 0} onClick={() => { setTab(k); setPanel(null); setTip(null); setError(""); }}>
                <span className="te-tab-name">{tabName(k)}</span>
                {pair[k]?.published && <span className="te-pub" title="Publicat"><Icon name="check" /></span>}
              </button>
            ))}
            {order.includes("back") && (
              <button type="button" className="te-tab-add" aria-label="Afegeix un tram" title="Afegeix un tram (un altre bolo o un allotjament)" disabled={busy || uploading > 0} onClick={() => setPanel({ kind: "leg" })}><Plus /></button>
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
        <button type="button" className="te-add" onClick={() => setPanel({ kind: "add", step: 1 })}><Plus /> Afegeix un vehicle</button>

        {(loose.length > 0 || people.length === 0) && <div className="te-sec"><h4>Sense transport</h4>{loose.length > 0 && <span>{loose.length}</span>}</div>}
        {people.length === 0 ? <div className="te-empty">No hi ha ningú convocat a aquest viatge.</div>
          : loose.length ? (
            <div className="te-loose">
              {loose.map((n) => {
                const a = placeOf(n), pic = photo(n);
                return (
                  <button key={n} type="button" className={"te-seat" + (pic ? " pic" : "") + (a ? " set" : "")} onClick={() => setPanel({ kind: "person", name: n })}>
                    <i aria-hidden="true">{pic ? <Face name={n} photo={pic} /> : initials(n)}</i>
                    <small>{n}</small>
                    {a && <em>{a === ON_OWN ? "Pel seu compte" : "No fa el viatge"}</em>}
                  </button>
                );
              })}
            </div>
          ) : null}

        <div className="te-sec"><h4><label htmlFor="te-notes">Comentaris</label></h4></div>
        <textarea id="te-notes" className="field-input form-field te-notes" rows={3} placeholder="Material que s'ha de carregar, on es queda la furgoneta…" value={t.notes} onChange={(e) => set({ notes: e.target.value })} />
        {(t.id || tab.startsWith("m")) && (
          <button type="button" className="cf-delete-btn te-delete" disabled={busy} onClick={() => setConfirm(tab.startsWith("m") ? "leg" : "delete")}>
            <span>{tab.startsWith("m") ? "Treure aquest tram" : `Eliminar viatge ${back ? "de tornada" : "d'anada"}`}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>
          </button>
        )}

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
      {timeTip()}
      {sheet()}
      {confirm === "delete" && <ConfirmDialog message={`Vols eliminar el viatge ${back ? "de tornada" : "d'anada"}? No es pot desfer.`} busy={busy} onConfirm={remove} onCancel={() => setConfirm("")} />}
      {confirm === "mirror" && <ConfirmDialog title="Igual que l'anada?" message="Es refarà la tornada a partir de l'anada i es perdran els canvis que hi hagis fet." confirmLabel="Refés la tornada" danger={false}
        onConfirm={() => { setConfirm(""); setMirror(true); }} onCancel={() => setConfirm("")} />}
      {dropStop && <ConfirmDialog title="Eliminar parada?" message="La parada es treu d'aquest vehicle." confirmLabel="Sí, elimina-la" cancelLabel="No, torna enrere"
        onConfirm={() => {
          // L'original d'una parada compartida se n'endú les còpies.
          const sid = dropStop.stop, all = !sid.includes("~");
          for (const y of sharedWith(sid)) auto.current.add(y.id);
          setT((p) => ({ ...p, transports: p.transports.map((y) => ({ ...y, ...(y.stops ? { stops: y.stops.filter((v) => (all ? rootOf(v.id) !== sid : v.id !== sid)) } : {}) })) }));
          setDropStop(null);
        }} onCancel={() => setDropStop(null)} />}
      {confirm === "close" && <ConfirmDialog message="Els canvis no es desaran." confirmLabel="Surt sense desar" cancelLabel="Cancel·la" onConfirm={close} onCancel={() => setConfirm("")} />}
      {confirm === "leg" && <ConfirmDialog message={pair[tab]?.id ? "Vols treure aquest tram? S'eliminarà quan desis." : "Vols treure aquest tram?"} confirmLabel="Treu el tram" onConfirm={() => { setConfirm(""); removeLeg(tab); }} onCancel={() => setConfirm("")} />}
    </div>,
    document.body
  );
}
