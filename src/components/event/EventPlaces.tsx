"use client";

import { useEffect, useState, type ComponentType } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import TripMap from "@/components/TripMap";
import { Box, Pencil, PlaceRow } from "@/components/event/EventInfo";
import type { EventCtx } from "@/components/event/EventScreen";
import { confirmCarAction, joinCarAction, leaveCarAction, removeCarAction, saveCarAction } from "@/app/(app)/rutes/car-actions";
import { calledTo, carName, holdsCars, iconOf, isCar, legTrips, noRide, of, passengersOf, rideOf, ridersOf, type Leg } from "@/lib/cars";
import { formatDateShort } from "@/lib/format";
import { mapsHrefFor } from "@/lib/nav-app";
import { compactNames } from "@/lib/names";
import { normalize } from "@/lib/text";
import type { Propose } from "@/components/TripEditor";
import { arrivalPoint, arrivalTime, assignmentOf, findConcert, goalIssue, hasOwnGoal, isReturn, meetingPoint, NOT_GOING, ON_OWN, placeLabel, placeQuery, realDate, restMinutes, roomIn, shiftTime, stopTimes, type BandTrips, type Trip, type TripInput, type TripTransport } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

// Ubicacions: el mapa, els llocs per anar-hi i com s'hi va. Qualsevol persona
// convocada hi pot proposar un cotxe o agafar una plaça lliure; qui edita
// esdeveniments hi confirma els cotxes i obre l'editor de viatges de sempre.

const same = (a: string, b: string) => normalize(a) === normalize(b);
const list = (names: string[]) => names.join(", ").replace(/, ([^,]*)$/, " i $1");
type Editor = { View: ComponentType<{ data: BandTrips; initial: TripInput; propose?: Propose; onClose: () => void; onSaved: (t: Trip | null) => void }>; data: BandTrips; trip: TripInput; propose?: Propose };

export default function EventPlaces({ ctx }: { ctx: EventCtx }) {
  const { data, places, attendance, now, called, saved, fail, done } = ctx, { concert: c, trips: all, me, can } = data;
  const router = useRouter(), bolo = (c.kind || "bolo") === "bolo";
  const gig = all ? findConcert(all.concerts, c.id) : null;
  const start = gig ? new Date(`${gig.date}T${/^\d\d:\d\d/.test(gig.exactTime || gig.time) ? (gig.exactTime || gig.time).slice(0, 5) : "21:00"}`).getTime() : 0;
  const [picked, setPicked] = useState<Leg | null>(null);
  const leg: Leg = picked || (now && start && now > start ? "tornada" : "anada");
  const [drop, setDrop] = useState<{ trip: Trip; car: TripTransport } | null>(null);
  const [busy, setBusy] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);

  const mine = called && attendance[me] !== "no", open = c.date >= data.today && c.status !== "cancel·lat";
  const act = (mine || can.events) && !saved; // qui pot proposar o afegir un cotxe
  const legs = all ? legTrips(all.trips, c.id, leg) : [], people = all ? calledTo(all, c.id) : [];
  const seen = legs.filter((t) => t.published), ride = rideOf(seen, me);
  const cars = legs.flatMap((t) => t.transports.map((x) => ({ t, x }))).sort((a, b) => (a.x.departDate + (a.x.departTime || "99")).localeCompare(b.x.departDate + (b.x.departTime || "99")));
  const lost = cars.length ? noRide(legs, people) : [], own = people.filter((n) => rideOf(legs, n)?.own);
  const short = compactNames([...people, ...(all?.people || [])]);
  const free = cars.filter(({ t, x }) => t.published && isCar(x) && !roomIn(t, x).full);
  const showTrips = !!all && (bolo || all.trips.length > 0) && (mine || act || all.trips.length > 0);
  const routes = all ? [...all.routes.map((r) => `la ruta ${r.name}`), ...all.tours.map((t) => `la gira ${t.name}`)] : [];

  async function run(id: string, job: () => Promise<{ error?: string }>, text: string) {
    if (busy) return;
    setBusy(id);
    const r = await job().catch(() => ({ error: "No s'ha pogut desar. Torna-ho a provar." }));
    if (r.error) fail(r.error); else done(text);
    router.refresh();
    setBusy("");
  }
  // L'editor de viatges de sempre: furgonetes, busos, parades, esborranys i rutes.
  async function openEditor(trip?: Trip) {
    if (busy) return;
    setBusy("editor");
    try {
      const [m, r] = await Promise.all([import("@/components/TripEditor"), fetch(`/api/trips/${c.id}`)]);
      if (!r.ok) throw new Error(String(r.status));
      const full = (await r.json()) as BandTrips, target = trip || legTrips(full.trips, c.id, leg)[0] || legTrips(full.trips, c.id, "anada")[0];
      const at = target ? full.trips.find((t) => t.id === target.id) : m.newTripInput(full, { date: c.date, toConcertId: c.id });
      if (!at) { fail("Aquest viatge ja no hi és."); router.refresh(); } else setEditor({ View: m.default, data: full, trip: at });
    } catch { fail("No s'ha pogut obrir el viatge. Torna-ho a provar."); }
    setBusy("");
  }

  // Qui no edita proposa un cotxe amb la mateixa finestra: hi troba només el seu, i qui
  // encara no té transport.
  async function openProposal(trip?: Trip, car?: TripTransport) {
    if (busy || !all || !gig) return;
    setBusy("editor");
    try {
      const m = await import("@/components/TripEditor"), both = { anada: car, tornada: car } as Record<Leg, TripTransport | undefined>, other: Leg = leg === "anada" ? "tornada" : "anada";
      const base = (l: Leg) => legTrips(all.trips, c.id, l).filter((t) => t.published);
      both[other] = car?.pair ? base(other).flatMap((t) => t.transports).find((x) => x.id === car.pair && !!x.proposedBy) : undefined;
      // El viatge on anirà (o on ja és), buit: dels altres vehicles, aquí no se n'ha de tocar cap.
      const own = (l: Leg): Trip | null => {
        const x = both[l], t = x ? base(l).find((v) => v.transports.some((y) => y.id === x.id)) : base(l).find((v) => holdsCars(v, c.id, l));
        return t ? { ...t, routeId: null, published: false, notes: "", transports: x ? [x] : [], assignments: x ? Object.fromEntries(ridersOf(t, x).map((n) => [n, x.id])) : {} } : null;
      };
      const free = (l: Leg) => { const x = both[l], t = x && base(l).find((v) => v.transports.includes(x)), out = noRide(base(l), people); return [...(mine ? [me] : []), ...(t && x ? ridersOf(t, x) : []), ...out].filter((n, i, a) => a.findIndex((v) => same(v, n)) === i); };
      const trips = [own("anada"), own("tornada")].filter((t): t is Trip => !!t);
      const mineData: BandTrips = { ...all, trips, places: data.starts, photos: data.photos, myName: me };
      const at = trip ? trips.find((t) => t.id === trip.id) : trips.find((t) => isReturn(t) === (leg === "tornada"));
      setEditor({
        View: m.default, data: mineData, trip: at || m.newTripInput(mineData, leg === "anada" ? { date: gig.date, toConcertId: c.id } : { date: realDate(gig), fromConcertId: c.id }),
        propose: { me, edit: !!car, free: { anada: free("anada"), tornada: free("tornada") }, save: (items) => saveCarAction(c.id, items) },
      });
    } catch { fail("No s'ha pogut obrir la finestra. Torna-ho a provar."); }
    setBusy("");
  }

  const card = ({ t, x }: { t: Trip; x: TripTransport }) => {
    const back = isReturn(t), riders = ridersOf(t, x), isIn = !!me && riders.some((n) => same(n, me)), byMe = !!x.proposedBy && !!me && same(x.proposedBy, me), drives = isIn && same(x.driver, me);
    const room = roomIn(t, x), all_ = all!, e = { from: meetingPoint(t, x, all_.concerts), to: arrivalPoint(t, x, all_.concerts) }, door = back ? e.to : e.from;
    const known = !!door.address, when = arrives(t, x, all_), times = stopTimes(x), issue = goalIssue(t, x, all_.concerts);
    const empty = x.seats ? Math.max(0, x.seats - riders.length - (x.external && x.driver ? 1 : 0) - (x.driver ? 0 : 1)) : 0;
    const canJoin = act && mine && open && t.published && !isIn && !ride?.car && isCar(x) && !room.full, id = x.id, on = busy === id;
    const face = (n: string, d = false, out = false) => {
      const pic = out ? "" : data.photos[normalize(n)];
      return <span key={(d ? "v" : "") + n} className={"es-seat" + (d ? " drv" : "") + (same(n, me) ? " me" : "")} title={d ? `${n} condueix` : n}><i>{pic ? <img src={`/api/file/${pic}`} alt="" /> : d ? <Icon name="wheel" size={19} /> : n.trim().slice(0, 2)}{pic && d && <em><Icon name="wheel" size={11} /></em>}</i><span>{out ? n : short(n)}{same(n, me) && " (tu)"}</span></span>;
    };
    const day = x.departDate && x.departDate !== (back ? t.date : t.arriveDate) ? formatDateShort(x.departDate) : "";
    return (
      <article key={x.id} id={"es-" + x.id} className={"es-car" + (isIn ? " me" : "") + (x.proposedBy && !x.confirmed ? " new" : "")} aria-label={carName(t, x)}>
        <div className="es-car-h">
          <span className="num tn">{x.departTime || (back ? t.departTime : "") || "--:--"}</span>
          <div className="t"><b><Icon name={iconOf(x)} size={18} />{carName(t, x)}</b>
            <small>{back ? (placeLabel(door) === "Per decidir" ? "Punt d'arribada per decidir" : `Torna a ${placeLabel(door)}`) : placeLabel(door) === "Per decidir" ? "Punt de sortida per decidir" : `Surt ${of(placeLabel(door))}`}{day && `, ${day}`}{when && `. Arriba ${when.sure ? "a" : "cap a"} les ${when.time}`}</small>
            {known && door.name && <small>{door.address}</small>}
            {!back && hasOwnGoal(x) && <small>{issue === "spot" ? "Destí per definir" : `Va a ${placeLabel(e.to)}`}</small>}
            {(x.stops || []).map((s) => <small key={s.id}>{[times[s.id] && `~${times[s.id]}`, s.kind === "pickup" && s.people.length ? `${back ? "Deixa" : "Recull"} ${list(s.people.map(short))}` : "Parada", placeLabel(s.place) !== "Per decidir" && placeLabel(s.place)].filter(Boolean).join(" · ")}</small>)}
          </div>
          {known ? <a className="es-act" href={mapsHrefFor(data.navApp, placeQuery(door), door)} target="_blank" rel="noreferrer" aria-label={`Anar-hi: ${placeLabel(door)}`} title={`Anar-hi: ${placeLabel(door)}`}><Icon name="nav" size={19} /></a> : null}
          {can.events && !x.proposedBy && <button type="button" className="es-act q" disabled={!!busy} aria-label={`Edita el viatge: ${carName(t, x)}`} title="Edita el viatge" onClick={() => openEditor(t)}><Icon name="pencil" size={17} /></button>}
        </div>
        {(x.proposedBy || !t.published) && <div className="es-car-tags">
          {x.proposedBy && <span className="es-pill k">Proposat per {short(x.proposedBy)}{byMe && " (tu)"}</span>}
          {x.proposedBy && (x.confirmed ? <span className="es-pill ok"><Icon name="check" size={14} />Confirmat</span> : <span className="es-pill wait">Per confirmar</span>)}
          {!t.published && <span className="es-pill"><Icon name="lock" size={13} />Esborrany, només el veu qui edita</span>}
        </div>}
        <div className="es-seats">
          {isCar(x) && (x.driver ? face(x.driver, true, x.external) : <span className="es-seat free"><i><Icon name="wheel" size={17} /></i><span>Qui condueix</span></span>)}
          {passengersOf(t, x).map((n) => face(n))}
          {Array.from({ length: empty }, (_, i) => <span key={i} className="es-seat free"><i><Icon name="plus" size={15} /></i><span>Lliure</span></span>)}
          {!isCar(x) && !riders.length && <span className="es-car-none">Encara no hi va ningú</span>}
        </div>
        {(x.notes || t.notes) && <p className="es-car-note">{[x.notes, t.notes].filter(Boolean).join(" · ")}</p>}
        {!!x.tickets?.length && <div className="es-car-f">{x.tickets.map((k) => <a key={k.id} className="es-btn sm" href={`/api/file/${k.id}`} target="_blank" rel="noreferrer"><Icon name="file" size={16} />{k.name}</a>)}</div>}
        {open && !saved && (canJoin || (isIn && t.published && !(drives && byMe)) || (x.proposedBy && (can.events || byMe))) && <div className="es-car-f">
          {can.events && x.proposedBy && !x.confirmed && <button type="button" className="es-btn main sm" disabled={!!busy} onClick={() => run(id, () => confirmCarAction(c.id, t.id, id), x.pair ? "Cotxe confirmat, anada i tornada." : "Cotxe confirmat.")}><Icon name="check" size={16} />{on ? "Desant…" : "Confirma"}</button>}
          {canJoin && <button type="button" className="es-btn lilac sm" disabled={!!busy} data-help="cotxe-apunta" onClick={() => run(id, () => joinCarAction(c.id, t.id, id), `Plaça agafada: ${carName(t, x)}.`)}><Icon name="plus" size={16} />{on ? "Desant…" : room.wheel ? "M'hi apunto i condueixo" : "M'hi apunto"}</button>}
          {isIn && t.published && !(drives && byMe) && <button type="button" className="es-btn sm" disabled={!!busy} onClick={() => run(id, () => leaveCarAction(c.id, t.id, id), "N'has baixat. La plaça torna a estar lliure.")}><Icon name="exit" size={16} />Baixa&apos;n</button>}
          {x.proposedBy && (can.events || byMe) && <>
            <button type="button" className="es-btn sm" disabled={!!busy} onClick={() => (can.events ? openEditor(t) : openProposal(t, x))}><Icon name="pencil" size={15} />Canvia</button>
            <button type="button" className="es-act bad" disabled={!!busy} aria-label={`Elimina: ${carName(t, x)}`} title="Elimina el cotxe" onClick={() => setDrop({ trip: t, car: x })}><Icon name="trash" size={17} /></button>
          </>}
        </div>}
      </article>
    );
  };

  const newCar = busy === "editor" ? "Obrint…" : can.events ? "Afegeix un vehicle" : "Proposa un cotxe", addCar = () => (can.events ? openEditor() : openProposal());
  const see = () => document.getElementById("es-viatges")?.scrollIntoView({ behavior: "smooth", block: "start" });

  // «El teu viatge»: d'on surts, a quina hora i amb qui.
  function yours() {
    if (!mine || !open || !showTrips || !all) return null;
    const head = <h2 className="es-h2"><Icon name="road" size={19} />El teu viatge</h2>;
    const away = legs.some((t) => assignmentOf(t, me) === NOT_GOING), alone = legs.some((t) => assignmentOf(t, me) === ON_OWN);
    if (!ride?.car) return (
      <section className="es-mine es-o1">{head}
        <div className="big"><div className="t"><b>{alone ? "Hi vas pel teu compte" : away ? `No fas ${leg === "anada" ? "l'anada" : "la tornada"} amb el grup` : `Encara no tens transport per a ${leg === "anada" ? "l'anada" : "la tornada"}`}</b><small>{saved ? "Quan tinguis cobertura podràs agafar una plaça o proposar un cotxe." : alone || away ? "Si canvies d'idea, pots agafar una plaça lliure." : free.length ? "Agafa una plaça lliure o proposa un cotxe." : "Pots proposar un cotxe, o esperar que et posin en un."}</small></div></div>
        {!saved && <div className="acts">
          {free.length > 0 && <button type="button" className="es-btn main" onClick={see}><Icon name="car" size={18} />Mira les places lliures</button>}
          {!can.events && !alone && !away && <button type="button" className="es-btn" data-help="cotxe-proposa" disabled={!!busy} onClick={addCar}><Icon name="plus" size={18} />{newCar}</button>}
        </div>}
      </section>
    );
    const { trip: t, car: x } = ride, back = isReturn(t), door = back ? arrivalPoint(t, x, all.concerts) : meetingPoint(t, x, all.concerts), when = arrives(t, x, all), out = back ? meetingPoint(t, x, all.concerts) : door;
    const others = ridersOf(t, x).filter((n) => !same(n, me));
    return (
      <section className="es-mine es-o1">{head}
        <div className="big"><span className="num">{x.departTime || (back ? t.departTime : "") || "--:--"}</span><div className="t"><b>{placeLabel(door) === "Per decidir" ? (back ? "Punt d'arribada per decidir" : "Punt de sortida per decidir") : back ? `Tornes a ${placeLabel(door)}` : `Surts ${of(placeLabel(door))}`}</b><small>{carName(t, x)}{same(x.driver, me) && ", condueixes tu"}{when && `. Arribes ${when.sure ? "a" : "cap a"} les\u00a0${when.time}`}</small></div></div>
        <div className="with">{others.slice(0, 6).map((n) => { const pic = data.photos[normalize(n)]; return pic ? <img key={n} className="es-av" src={`/api/file/${pic}`} alt="" /> : <span key={n} className="es-av" aria-hidden="true">{n.trim().slice(0, 2)}</span>; })}<span>{others.length ? "Amb " + list(others.map(short)) : "De moment hi vas sense companyia"}</span></div>
        {placeQuery(out) && <div className="acts"><a className="es-btn main" href={mapsHrefFor(data.navApp, placeQuery(out), out)} target="_blank" rel="noreferrer"><Icon name="nav" size={18} />Vés al punt de sortida</a></div>}
      </section>
    );
  }

  return (<>
    <div className={showTrips ? "es-cols ubi" : places.length ? "es-cols ubi" : "es-stack"}>
      <div className="es-stack">
        {!saved && <EventMap ctx={ctx} />}
        {places.length > 0 && showTrips && <Places ctx={ctx} />}
        {!places.length && (data.can.form ? <Link {...ctx.edit("info/general")} className="es-fill es-o3"><Icon name="plus" size={17} />Afegeix el lloc</Link>
          : <p className="es-note es-o3">Encara no hi ha cap lloc posat.</p>)}
      </div>
      <div className="es-stack">
        {!showTrips && places.length > 0 && <Places ctx={ctx} />}
        {yours()}
        {showTrips && (
          <section className="es-stack es-o4" id="es-viatges">
            <div className="fm-seg es-legs" role="group" aria-label="Viatge">
              {(["anada", "tornada"] as Leg[]).map((v) => { const t = legTrips(all!.trips, c.id, v)[0], day = t && formatDateShort(v === "anada" ? t.arriveDate : t.date); return <button key={v} type="button" aria-pressed={leg === v} onClick={() => setPicked(v)}>{v === "anada" ? "Anada" : "Tornada"}{day && <small>{day}</small>}</button>; })}
            </div>
            {routes.length > 0 && <p className="es-note">Forma part de {routes.join(" i de ")}.</p>}
            {cars.map(card)}
            {!cars.length && <p className="es-note">{leg === "anada" ? "Encara no hi ha cap vehicle per a l'anada." : "Encara no hi ha cap vehicle per a la tornada."}</p>}
            {own.length > 0 && <div className="es-lost own"><b>Pel seu compte</b>{own.map((n) => <span key={n} className="es-tag">{short(n)}{same(n, me) && " (tu)"}</span>)}</div>}
            {cars.length > 0 && (lost.length ? <div className="es-lost"><b>{lost.length === 1 ? "Encara no té transport" : `${lost.length} encara no tenen transport`}</b>{lost.map((n) => <span key={n} className="es-tag">{short(n)}{same(n, me) && " (tu)"}</span>)}</div>
              : <div className="es-okline"><Icon name="check" size={17} />Tothom té transport per a {leg === "anada" ? "l'anada" : "la tornada"}</div>)}
            {act && open && <button type="button" className={"es-btn wide" + (can.events || ride ? " lilac" : " main")} data-help="cotxe-proposa" disabled={!!busy} onClick={addCar}><Icon name="plus" size={18} />{newCar}</button>}
          </section>
        )}
      </div>
    </div>
    {drop && (
      <Sheet alone title="Vols eliminar el cotxe?" onClose={() => setDrop(null)}>
        <div className="es-in">
          <p className="es-text">{(() => { const out = passengersOf(drop.trip, drop.car).filter((n) => !same(n, me)).map(short); return out.length ? `${list(out)} ${out.length > 1 ? "es quedaran" : "es quedarà"} sense transport.` : "No hi ha cap passatger."; })()}{drop.car.pair && all!.trips.some((t) => t.transports.some((x) => x.id === drop.car.pair)) && ` També s'elimina el de ${leg === "anada" ? "la tornada" : "l'anada"}, que hi va lligat.`}</p>
          <div className="es-foot"><button type="button" className="es-btn" onClick={() => setDrop(null)}>No</button><button type="button" className="es-btn no" disabled={!!busy} onClick={() => { const { trip, car } = drop; void run(car.id, () => removeCarAction(c.id, trip.id, car.id), "Cotxe eliminat.").then(() => setDrop(null)); }}><Icon name="trash" size={17} />{busy ? "Eliminant…" : "Elimina"}</button></div>
        </div>
      </Sheet>
    )}
    {editor && <editor.View data={editor.data} initial={editor.trip} propose={editor.propose} onClose={() => setEditor(null)}
      onSaved={() => { if (editor.propose) done(editor.propose.edit ? "Canvis desats." : "Cotxe proposat. Ja el veu tothom qui hi està convocat."); setEditor(null); router.refresh(); }} />}
  </>);
}

// A quina hora arriba un vehicle: la del bitllet, la que surt de la durada per
// carretera o, si no se'n sap, la que té posada el viatge.
function arrives(t: Trip, x: TripTransport, all: BandTrips): { time: string; sure: boolean } | null {
  if (x.arriveTime) return { time: x.arriveTime, sure: true };
  const leave = x.departTime || (isReturn(t) ? t.departTime : ""), eta = leave && x.minutes != null ? shiftTime(x.departDate, leave, x.minutes + restMinutes(x)) : null;
  if (eta) return { time: eta.time, sure: false };
  const due = isReturn(t) ? "" : arrivalTime(t, all.concerts);
  return due ? { time: due, sure: true } : null;
}

// Els llocs, i a part on es menja i es dorm: són dos apartats del formulari.
function Places({ ctx }: { ctx: EventCtx }) {
  const care = ctx.places.filter((p) => p.icon === "meal" || p.icon === "hotel"), spots = ctx.places.filter((p) => !care.includes(p));
  const rows = (list: EventCtx["places"]) => list.map((p) => <PlaceRow key={p.id} place={p} />);
  return (<>
    {spots.length > 0 && <Box icon="pin" title={spots.length > 1 ? "Llocs" : "Lloc"} className="es-o3" pencil={<Pencil ctx={ctx} at="ruta/lloc" what={spots.length > 1 ? "els llocs" : "el lloc"} />}>{rows(spots)}</Box>}
    {care.length > 0 && <Box icon="utensils" title="Restaurants i allotjament" className="es-o3" pencil={<Pencil ctx={ctx} at="ruta/hospitalitat" what="els restaurants i l'allotjament" />}>{rows(care)}</Box>}
  </>);
}

// El mapa dels viatges de sempre: els camins dels vehicles i els llocs. Es torna a
// demanar quan canvia algun vehicle.
function EventMap({ ctx: { data: { concert: c, trips } } }: { ctx: EventCtx }) {
  const [map, setMap] = useState<{ lines: TripLine[]; spot: MapSpot | null; extras: MapSpot[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const shape = JSON.stringify((trips?.trips || []).map((t) => [t.id, t.from, t.to, t.transports.map((x) => [x.id, x.mode, x.from, x.to])]));
  useEffect(() => {
    let alive = true;
    fetch(`/api/trip-lines/${c.id}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { if (alive) { setFailed(false); setMap({ lines: d.lines || [], spot: d.spot || null, extras: d.extras || [] }); } }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [c.id, shape]);
  if (failed && !map) return null;
  if (!map) return <div className="es-map es-o2 trip-map-box trip-map-wait">Dibuixant el mapa…</div>;
  if (!map.lines.length && !map.spot && !map.extras.length) return null;
  return <div className="es-map es-o2"><TripMap lines={map.lines} trips={trips?.trips || []} concerts={trips?.concerts || []} spot={map.spot} extras={map.extras} /></div>;
}
