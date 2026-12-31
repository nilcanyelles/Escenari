"use client";

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useGigTripList } from "@/components/GigTrips";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import type { CarExtras } from "@/components/TripCard";
import TripMap, { type MapHandle } from "@/components/TripMap";
import { Box, KeyEdit, PlaceRow } from "@/components/event/EventInfo";
import { holdable, useHoldAction, type EventCtx } from "@/components/event/EventScreen";
import { confirmCarAction, joinCarAction, leaveCarAction, removeCarAction, saveCarAction } from "@/app/(app)/rutes/car-actions";
import { calledTo, carName, holdsCars, isCar, legOf, legTrips, noRide, passengersOf, rideOf, ridersOf, type Leg } from "@/lib/cars";
import type { EventPlace } from "@/lib/event-screen";
import { compactNames } from "@/lib/names";
import { normalize } from "@/lib/text";
import type { Propose } from "@/components/TripEditor";
import { findConcert, isReturn, realDate, roomIn, type BandTrips, type Trip, type TripInput, type TripTransport } from "@/lib/trips";
import type { MapSpot, TripLine } from "@/lib/trips-data";

// Ubicacions: el mapa, amb tots els llocs enganxats a sota (també on es menja i on es
// dorm), i els trajectes. Qualsevol persona convocada hi pot proposar un cotxe o agafar una
// plaça lliure; qui edita esdeveniments hi confirma els cotxes i, mantenint premut un viatge,
// obre l'editor de sempre. Fora dels bolos, sense cap viatge, només ho veu qui en pot programar.

const same = (a: string, b: string) => normalize(a) === normalize(b);
const list = (names: string[]) => names.join(", ").replace(/, ([^,]*)$/, " i $1");

export default function EventPlaces({ ctx }: { ctx: EventCtx }) {
  const { data, places, attendance, called, saved } = ctx, { concert: c, trips: all, me, can } = data;
  const box = useMapOf(ctx);
  const mine = called && attendance[me] !== "no";
  const showTrips = !!all && (all.trips.length > 0 || (can.events && !saved) || ((c.kind || "bolo") === "bolo" && mine));
  const none = !places.length && (can.form && !saved ? <Link {...ctx.edit("info/lloc")} className="es-fill es-o3" data-part="info/lloc ruta/lloc"><Icon name="plus" size={17} />Afegeix el lloc</Link>
    : <p className="es-note es-o3">Encara no hi ha cap lloc posat.</p>);
  if (!showTrips) return <div className="es-stack">{box}{none}</div>;
  return (
    <div className="es-cols ubi">
      <div className="es-stack">{box}{none}</div>
      <div className="es-stack"><Trajectes ctx={ctx} all={all!} mine={mine} /></div>
    </div>
  );
}

// ---- El mapa i els llocs ----

type MapData = { lines: TripLine[]; spot: MapSpot | null; extras: MapSpot[]; points: Record<string, [number, number]> };
// El mapa dels viatges de sempre (els camins dels vehicles i els llocs), que es torna a
// demanar quan canvia algun vehicle, i els llocs, en una sola caixa: en tocar-ne un, el
// mapa s'hi apropa.
function useMapOf(ctx: EventCtx): ReactNode {
  const { saved, places: spots, data: { concert: c, trips } } = ctx;
  const [map, setMap] = useState<MapData | null>(null), [failed, setFailed] = useState(false);
  const [near, setNear] = useState(""), view = useRef<MapHandle>(null), frame = useRef<HTMLElement>(null);
  const shape = JSON.stringify([(trips?.trips || []).map((t) => [t.id, t.from, t.to, t.transports.map((x) => [x.id, x.mode, x.from, x.to])]), spots.map((p) => [p.id, p.href])]);
  // Mentre només es veu de passada, el mapa no es demana.
  const [seen, setSeen] = useState(!ctx.away);
  useEffect(() => { if (!ctx.away) setSeen(true); }, [ctx.away]);
  useEffect(() => {
    if (saved || !seen) return;
    let alive = true;
    fetch(`/api/trip-lines/${c.id}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d) => { if (alive) { setFailed(false); setMap({ lines: d.lines || [], spot: d.spot || null, extras: d.extras || [], points: d.points || {} }); } }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [c.id, shape, saved, seen]);

  const show = (p: EventPlace) => {
    if (near === p.id) { view.current?.home(); return; }
    if (!view.current?.show(map!.points[p.id])) return;
    setNear(p.id);
    // Si el mapa ha quedat amagat per dalt, que es vegi on va.
    const el = frame.current;
    if (el && el.getBoundingClientRect().top < 40) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const row = (p: EventPlace) => <PlaceRow key={p.id} place={p} on={near === p.id} onShow={map?.points[p.id] && !saved ? () => show(p) : undefined}
    hold={p.icon === "meal" || p.id === "hotel" ? holdable(ctx, "ruta/hospitalitat")["data-hold"] : undefined} />;
  const rows = <div className="es-map-places">{spots.map(row)}</div>;
  const hold = holdable(ctx, c.kind === "reunio" ? ["info/lloc", "ruta/lloc"] : ["ruta/lloc", "info/lloc"]), key = <KeyEdit ctx={ctx} at={c.kind === "reunio" ? "info/lloc" : "ruta/lloc"} what={spots.length > 1 ? "els llocs" : "el lloc"} />;
  const empty = !!map && !map.lines.length && !map.spot && !map.extras.length;
  if (saved || (failed && !map) || empty) return spots.length > 0 && <Box icon="pin" title={spots.length > 1 ? "Llocs" : "Lloc"} className="es-o2" hold={hold} keyEdit={key}>{rows}</Box>;
  return (
    <section ref={frame} className="es-map es-o2" aria-label="Mapa i llocs" {...(spots.length ? hold : {})}>
      {map ? <TripMap lines={map.lines} trips={trips?.trips || []} concerts={trips?.concerts || []} spot={map.spot} extras={map.extras} handle={view} onAway={() => setNear("")} />
        : <div className="trip-map-box trip-map-wait">Dibuixant el mapa…</div>}
      {spots.length > 0 && key}
      {spots.length > 0 && rows}
    </section>
  );
}

// ---- Els trajectes ----

type Editor = { View: ComponentType<{ data: BandTrips; initial: TripInput; propose?: Propose; onClose: () => void; onSaved: (t: Trip | null) => void }>; data: BandTrips; trip: TripInput; propose: Propose };

function Trajectes({ ctx, all, mine }: { ctx: EventCtx; all: BandTrips; mine: boolean }) {
  const { data, now, saved, fail, done } = ctx, { concert: c, me, can } = data, router = useRouter();
  const gig = findConcert(all.concerts, c.id), people = calledTo(all, c.id), short = compactNames([...people, ...all.people]);
  const start = gig ? new Date(`${gig.date}T${/^\d\d:\d\d/.test(gig.exactTime || gig.time) ? (gig.exactTime || gig.time).slice(0, 5) : "21:00"}`).getTime() : 0;
  const [drop, setDrop] = useState<{ trip: Trip; car: TripTransport } | null>(null);
  const [busy, setBusy] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const open = c.date >= data.today && c.status !== "cancel·lat" && !saved, act = open && mine; // agafar plaça o proposar un cotxe

  async function run(id: string, job: () => Promise<{ error?: string }>, text: string) {
    if (busy) return;
    setBusy(id);
    const r = await job().catch(() => ({ error: "No s'ha pogut desar. Torna-ho a provar." }));
    if (r.error) fail(r.error); else done(text);
    router.refresh();
    setBusy("");
  }

  // Qui no edita proposa un cotxe amb la mateixa finestra: hi troba només el seu, i qui
  // encara no té transport.
  async function openProposal(trip?: Trip, car?: TripTransport) {
    if (busy || !gig) return;
    setBusy("editor");
    try {
      const leg: Leg = trip ? legOf(trip, c.id) || "anada" : now && start && now > start ? "tornada" : "anada";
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

  // El que hi pot fer cadascú: el que espera resposta, a la vista; la resta, dins del vehicle.
  const car: CarExtras = (t, x) => {
    const id = x.id, on = busy === id, riders = ridersOf(t, x), isIn = !!me && riders.some((n) => same(n, me));
    const byMe = !!x.proposedBy && !!me && same(x.proposedBy, me), drives = isIn && same(x.driver, me), room = roomIn(t, x), waits = !!x.proposedBy && !x.confirmed;
    const seated = rideOf(legTrips(all.trips, c.id, legOf(t, c.id) || "anada").filter((v) => v.published), me)?.car;
    const canJoin = act && t.published && !isIn && !seated && isCar(x) && !room.full;
    const by = x.proposedBy && <span className="es-pill k">Proposat per {short(x.proposedBy)}{byMe && " (tu)"}</span>;
    const leave = open && isIn && t.published && !(drives && byMe), change = open && !!x.proposedBy && (can.events || byMe);
    return {
      now: (waits || canJoin) && (
        <div className="es-car-now">
          {waits && <>{by}<span className="es-pill wait">Per confirmar</span></>}
          {waits && open && can.events && <button type="button" className="es-btn main sm" disabled={!!busy} onClick={() => run(id, () => confirmCarAction(c.id, t.id, id), x.pair ? "Cotxe confirmat, anada i tornada." : "Cotxe confirmat.")}><Icon name="check" size={16} />{on ? "Desant…" : "Confirma"}</button>}
          {canJoin && <button type="button" className="es-btn lilac sm" disabled={!!busy} data-help="cotxe-apunta" onClick={() => run(id, () => joinCarAction(c.id, t.id, id), `Plaça agafada: ${carName(t, x)}.`)}><Icon name="plus" size={16} />{on ? "Desant…" : room.wheel ? "M'hi apunto i condueixo" : "M'hi apunto"}</button>}
        </div>
      ),
      more: ((by && !waits) || leave || change) && (
        <div className="es-car-more">
          {by && !waits && <>{by}<span className="es-pill ok"><Icon name="check" size={14} />Confirmat</span></>}
          {leave && <button type="button" className="es-btn sm" disabled={!!busy} onClick={() => run(id, () => leaveCarAction(c.id, t.id, id), "N'has baixat. La plaça torna a estar lliure.")}><Icon name="exit" size={16} />Baixa&apos;n</button>}
          {change && <>
            <button type="button" className="es-btn sm" disabled={!!busy || !!opening} onClick={() => (can.events ? edit(t.id) : openProposal(t, x))}>Canvia</button>
            <button type="button" className="es-act bad" disabled={!!busy} aria-label={`Elimina: ${carName(t, x)}`} title="Elimina el cotxe" onClick={() => setDrop({ trip: t, car: x })}><Icon name="trash" size={17} /></button>
          </>}
        </div>
      ),
    };
  };
  const { list: trips, editor: planner, edit, opening } = useGigTripList({
    concertId: c.id, data: all, locked: saved, car,
    foot: act && !can.events && <button type="button" className="es-btn wide main" data-help="cotxe-proposa" disabled={!!busy} onClick={() => openProposal()}><Icon name="plus" size={18} />{busy === "editor" ? "Obrint…" : "Proposa un cotxe"}</button>,
  });
  useHoldAction(ctx, "viatge", can.events && !saved ? edit : null);
  const left = drop ? passengersOf(drop.trip, drop.car).filter((n) => !same(n, me)).map(short) : [];

  return (<>
    <section className="es-o4" id="es-viatges">
      <h2 className="es-h2"><Icon name="road" size={19} />Trajectes</h2>
      {trips}
    </section>
    {planner}
    {drop && (
      <Sheet alone title="Vols eliminar el cotxe?" onClose={() => setDrop(null)}>
        <div className="es-in">
          <p className="es-text">{left.length ? `${list(left)} ${left.length > 1 ? "es quedaran" : "es quedarà"} sense transport.` : "No hi ha cap passatger."}{drop.car.pair && all.trips.some((t) => t.transports.some((x) => x.id === drop.car.pair)) && ` També s'elimina el de ${legOf(drop.trip, c.id) === "anada" ? "la tornada" : "l'anada"}, que hi va lligat.`}</p>
          <div className="es-foot"><button type="button" className="es-btn" onClick={() => setDrop(null)}>No</button><button type="button" className="es-btn no" disabled={!!busy} onClick={() => { const { trip, car } = drop; void run(car.id, () => removeCarAction(c.id, trip.id, car.id), "Cotxe eliminat.").then(() => setDrop(null)); }}><Icon name="trash" size={17} />{busy ? "Eliminant…" : "Elimina"}</button></div>
        </div>
      </Sheet>
    )}
    {editor && <editor.View data={editor.data} initial={editor.trip} propose={editor.propose} onClose={() => setEditor(null)}
      onSaved={() => { done(editor.propose.edit ? "Canvis desats." : "Cotxe proposat. Ja el veu tothom qui hi està convocat."); setEditor(null); router.refresh(); }} />}
  </>);
}
