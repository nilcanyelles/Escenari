"use client";

import Icon from "@/components/Icon";
import NoTransport, { type AssignTransport } from "@/components/NoTransport";
import { Fragment, type ReactNode } from "react";
import { capitalize, formatDateFull, formatDateShort } from "@/lib/format";
import { mapsHrefFor } from "@/lib/nav-app";
import { normalize } from "@/lib/text";
import { compactNames } from "@/lib/names";
import {
  arrivalPoint, arrivalTime, assignmentOf, formatKm, goalIssue, hasOwnGoal, isOwnVehicle, isReturn, meetingPoint, modeMeta, ON_OWN, formatMinutes, placeDetail, placeLabel, placeQuery, restMinutes, routeKey, routeVia, shiftTime, stopTimes, tripEnds, tripPeople, tripWarnings, withoutTransport,
  type Trip, type TripConcert, type TripHotel, type TripPhase, type TripPlace, type TripTransport,
} from "@/lib/trips";

// Ruta completa amb l'app de mapes triada. Waze no admet origen: hi obre el destí.
// Google Maps hi afegeix les parades del camí.
function directionsHref(navApp: string | undefined, from: string, to: string, via: string[] = []): string {
  const a = encodeURIComponent(from), b = encodeURIComponent(to);
  if (navApp === "waze") return mapsHrefFor("waze", to);
  if (navApp === "apple") return `https://maps.apple.com/?saddr=${a}&daddr=${b}`;
  return `https://www.google.com/maps/dir/?api=1&origin=${a}&destination=${b}${via.length ? `&waypoints=${encodeURIComponent(via.join("|"))}` : ""}`;
}

// Els horaris del full de ruta, només per llegir, amb les fases ressaltades.
export function PhaseList({ schedule }: { schedule: TripPhase[] }) {
  return (
    <div className="trip-schedule">
      {schedule.map((p, i) => (
        <div key={i} className={"trip-phase" + (p.highlight ? " hl" : "")}><span>{p.start}{p.end ? ` – ${p.end}` : ""}</span><b>{p.phase}</b></div>
      ))}
    </div>
  );
}

// El lloc comú d'un viatge (el bolo, normalment): l'hora, el nom i l'adreça,
// amb els horaris del full de ruta plegats. D'un bolo, el nom és el bolo i el
// poble, encara que s'arribi al pàrquing: els llocs ja surten al mapa.
export function TripStop({ label, time, place, schedule = [], sub }: {
  label: string; time: string; place: TripPlace; schedule?: TripPhase[];
  sub?: string; // la línia de sota el nom, en lloc de l'adreça
}) {
  const name = placeLabel(place), address = sub ?? placeDetail(place);
  const row = (
    <>
      <span className="trip-time"><span className="sr-only">{label}: </span>{time || "--:--"}</span>
      <span className="trip-dest-place"><b>{name}</b>{address && address !== name && <span className="t-dim trip-address">{address}</span>}</span>
    </>
  );
  if (!schedule.length) return <div className="trip-dest trip-end">{row}</div>;
  return (
    <details className="trip-dest">
      <summary className="trip-end">{row}</summary>
      <PhaseList schedule={schedule} />
    </details>
  );
}

// La nit a l'allotjament, al recorregut dels viatges d'un bolo: sense hora (s'hi
// va quan es pot), amb unes zetes de dormir; en desplegar-la, tot el que en diu
// el full de ruta, amb l'adreça un sol cop. La creu de la dreta la treu.
export function StayStop({ hotel: h, navApp, onRemove }: { hotel: TripHotel; navApp?: string; onRemove?: () => void }) {
  const yesNo = (v?: boolean, more = "") => v === true ? <span className="trip-yes"><Icon name="check" /><span className="sr-only">Sí</span>{more && ` ${more}`}</span>
    : v === false ? <span className="trip-no"><Icon name="x" /><span className="sr-only">No</span></span> : "";
  const rows: [string, ReactNode][] = ([
    ["Check-in", h.checkIn], ["Check-out", h.checkOut],
    ["Esmorzar", yesNo(h.breakfast, h.breakfastTime ? `a les ${h.breakfastTime}` : "")],
    ["Pàrquing", yesNo(h.parking)],
    ["Telèfon", h.phone && <a href={`tel:${h.phone.replace(/\s/g, "")}`}>{h.phone}</a>],
  ] as [string, ReactNode][]).filter(([, v]) => !!v);
  return (
    <details className="trip-dest trip-stay">
      <summary className="trip-end">
        <span className="trip-time trip-stay-icon"><Icon name="sleep" /></span>
        <span className="trip-dest-place"><b>Allotjament</b>{h.name && <span className="t-dim trip-address">{h.name}</span>}</span>
        {onRemove && <button type="button" className="trip-stay-remove" title="Treu la nit a l'allotjament" aria-label="Treu la nit a l'allotjament"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(); }}><Icon name="x" /></button>}
      </summary>
      <div className="trip-schedule trip-stay-info">
        {h.address && <a className="trip-gig-place" href={mapsHrefFor(navApp, h.address, h)} target="_blank" rel="noreferrer"><Icon name="pin" /><span className="trip-address-link">{h.address}</span></a>}
        {rows.map(([k, v]) => <div key={k} className="trip-phase"><span>{k}</span><b>{v}</b></div>)}
      </div>
    </details>
  );
}

// El que es pot fer amb un vehicle (apuntar-s'hi, confirmar-lo...), a la llista
// plegada: «now», a la vista just a sota; «more», en desplegar-lo.
export type CarExtras = (t: Trip, x: TripTransport) => { now?: ReactNode; more?: ReactNode };

// Targeta d'un viatge, de només lectura i en l'ordre en què passa: el dia, els
// vehicles (d'on i quan surten i qui hi va) i, a sota, on s'arriba i a quina
// hora, amb els horaris del full de ruta plegats. Una tornada va al revés: a
// dalt, d'on surt tothom, i a cada vehicle, on arriba. La mateixa a la fitxa del bolo, al "dia de bolo" i a Rutes.
export default function TripCard({ trip: t, concerts, everyone, myName = "", canEdit = false, navApp, allTrips, actions, onEdit, tapEdit = false, onAssign, opening = false, hideGig = false, own: ownEnd, hideDate = false, fold = false, car, photos }: {
  trip: Trip;
  photos?: Record<string, string>; // nom → fitxer de la foto de perfil
  concerts: TripConcert[];
  everyone: string[];
  myName?: string;
  canEdit?: boolean; // mostra també els avisos i qui encara no té transport
  navApp?: string;
  allTrips?: Trip[];
  actions?: ReactNode;
  onEdit?: () => void; // llapis al costat de l'estat
  tapEdit?: boolean; // sense llapis: s'edita tocant dos cops el viatge (event/useDoubleTapEdit) o amb el teclat
  onAssign?: AssignTransport; // per donar transport a qui no en té, sense obrir l'editor
  opening?: boolean;
  hideGig?: boolean; // el bolo ja surt a fora, entre les anades i les tornades (TripList)
  own?: { time: string; place: string }; // l'hora o el lloc d'aquest viatge, si no són els dels altres
  hideDate?: boolean; // la tornada del mateix dia que l'anada: sense tornar a dir el dia
  fold?: boolean; // cada vehicle plegat: icona, hora, lloc i nom; la resta, en desplegar-lo
  car?: CarExtras;
}) {
  const e = tripEnds(t, concerts);
  const people = tripPeople(t, concerts, everyone);
  // Els assignats que ja no són convocats també surten, perquè es vegi.
  const names = [...people, ...Object.keys(t.assignments).filter((n) => !people.some((p) => normalize(p) === normalize(n)))];
  const on = (value: string) => names.filter((n) => assignmentOf(t, n) === value);
  const own = on(ON_OWN), pending = withoutTransport(t, concerts, everyone);
  const warnings = canEdit ? tripWarnings(t, concerts, everyone, allTrips) : [];
  const compact = compactNames([...names, ...t.transports.map((x) => x.driver)]);
  const isMe = (n: string) => !!myName && normalize(n) === normalize(myName);
  const mine = myName ? assignmentOf(t, myName) : "";
  // El lloc comú a tots els vehicles: on van o, en una tornada, d'on surten.
  const back = isReturn(t), common = back ? e.from : e.to;
  const baseDate = back ? t.date : t.arriveDate;

  const commonRow = !hideGig ? (
    <TripStop label={back ? "Sortida" : "Arribada"} time={back ? t.departTime : arrivalTime(t, concerts)} place={common}
      schedule={(back ? e.fromConcert : e.toConcert)?.schedule} />
  ) : ownEnd && (ownEnd.time || ownEnd.place) ? (
    <div className="trip-goal trip-own-end">
      <Icon name={ownEnd.place ? "pin" : "clock"} />
      <span><span className="t-dim">{back ? "Surt" : "Arriba"} </span>{ownEnd.time && <b>{ownEnd.time}</b>}{ownEnd.time && ownEnd.place && <span className="t-dim"> · </span>}
        {ownEnd.place && <>{!ownEnd.time && <span className="t-dim">{back ? "de " : "a "}</span>}<b>{ownEnd.place}</b></>}</span>
    </div>
  ) : null;

  const photoOf = (n: string) => photos?.[n] || photos?.[Object.keys(photos || {}).find((k) => normalize(k) === normalize(n)) || ""];
  const person = (n: string, drives = false, external = false) => (
    <span key={n} className={"trip-person" + (isMe(n) ? " me" : "") + (!external && photoOf(n) ? " pic" : "")} title={drives ? (external ? "Condueix (extern)" : "Condueix") : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!external && photoOf(n) && <img className="trip-person-photo" src={`/api/file/${photoOf(n)}`} alt="" loading="lazy" />}
      {drives && <><Icon name="wheel" /><span className="sr-only">Condueix: </span> </>}{n}{isMe(n) ? " (tu)" : ""}
    </span>
  );

  const bubble = (n: string, drives = false, external = false) => {
    const pic = external ? "" : photoOf(n);
    return (
      <span key={n} className={"trip-seat" + (isMe(n) ? " me" : "") + (drives ? " drv" : "")} title={drives ? (external ? "Condueix (extern)" : "Condueix") : undefined}>
        <i aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {pic ? <img src={`/api/file/${pic}`} alt="" loading="lazy" /> : drives && !pic ? <Icon name="wheel" /> : n.trim().slice(0, 2).toUpperCase()}
          {pic && drives && <span className="trip-seat-wheel"><Icon name="wheel" /></span>}
        </i>
        <small title={n}>{drives && <span className="sr-only">Condueix: </span>}{compact(n)}{isMe(n) ? " (tu)" : ""}</small>
      </span>
    );
  };

  const transportRow = (saved: TripTransport, i: number) => {
    const first = i === 0;
    // Els km d'un destí vinculat deixen de valdre si al full de ruta n'han canviat l'adreça.
    const x = saved.toSpot && saved.kmKey !== routeKey(meetingPoint(t, saved, concerts), routeVia(saved), arrivalPoint(t, saved, concerts)) ? { ...saved, km: null, minutes: null, legs: undefined } : saved;
    const issue = goalIssue(t, x, concerts);
    const m = modeMeta(x.mode);
    const own = isOwnVehicle(x.mode), riders = on(x.id), passengers = own ? riders.filter((n) => normalize(n) !== normalize(x.driver)) : riders;
    const from = meetingPoint(t, x, concerts), to = arrivalPoint(t, x, concerts), fromQ = placeQuery(from), toQ = placeQuery(to), km = formatKm(x);
    const place = back ? to : from, placeQ = back ? toQ : fromQ, placeName = back ? "Punt d'arribada" : "Punt de trobada";
    // El dia només cal dir-lo si no és el de la capçalera.
    const day = x.departDate !== baseDate ? formatDateShort(x.departDate) : "";
    // L'hora de sortida va en gran, a l'esquerra del lloc (també a la tornada:
    // quan se surt cap a casa). La d'arribada, a sota.
    const leave = x.departTime || (back ? t.departTime : "");
    // A la tornada, quan s'arriba al punt d'arribada: la del bitllet o, en
    // cotxe, la sortida més la durada per carretera.
    const eta = back ? x.arriveTime || (leave && x.minutes != null ? shiftTime(x.departDate, leave, x.minutes + restMinutes(x))?.time || "" : "") : "";
    // Les parades del camí, amb l'hora aproximada de pas si se sap.
    const times = stopTimes({ ...x, departTime: leave });
    const stops = own && x.stops?.length ? (
      <ol className="trip-stops">
        {x.stops.map((st) => (
          <li key={st.id} className={st.kind}>
            <span className="trip-stop-dot" aria-hidden="true" />{times[st.id] && <span className="trip-stop-time">~{times[st.id]}</span>}
            <span><b>{st.kind === "rest" || !st.people.length ? "Parada" : back ? "Deixen" : "Recullen"}{st.kind === "pickup" && st.people.length ? ` ${st.people.join(", ")}` : ""}</b>
              {placeLabel(st.place) !== "Per decidir" && <> · {placeLabel(st.place)}</>}{st.kind === "rest" && <span className="t-dim"> · {formatMinutes(st.minutes)}</span>}</span>
          </li>
        ))}
      </ol>
    ) : null;
    // Desplegat: cada parada amb l'hora a la mateixa columna que la de sortida,
    // el nom, l'adreça a sota i l'estona.
    const foldStops = own && x.stops?.length ? (
      <ol className="trip-stops-fold">
        {x.stops.map((st) => (
          <li key={st.id}>
            <span className="trip-time">{times[st.id] ? "~" + times[st.id] : ""}</span>
            <span className="trip-stop-dot" aria-hidden="true" />
            <span className="trip-stop-txt">
              <b>{st.place.name || placeQuery(st.place) || "Parada"}</b>
              {st.place.name && placeQuery(st.place) && placeQuery(st.place) !== st.place.name && <span className="t-dim">{placeQuery(st.place)}</span>}
              <span className="t-dim">{[st.minutes > 0 ? `Parada de ${formatMinutes(st.minutes)}` : "Sense aturar-se", st.people.length ? `${back ? "deixen" : "recullen"} ${st.people.join(", ")}` : ""].filter(Boolean).join(" · ")}</span>
            </span>
          </li>
        ))}
      </ol>
    ) : null;
    const at = own ? "" : x.departTime;
    const when = [(day || at) && ["surt", day && `el ${day}`, at && `a les ${at}`].filter(Boolean).join(" "), (x.arriveTime || eta) && `arriba ${x.arriveTime ? "a" : "cap a"} les ${x.arriveTime || eta}`].filter(Boolean).join(" · ");
    const placeLine = (
      <div className={"trip-meeting-place" + (place.name || placeQ ? "" : " t-dim")}>
        <Icon name="pin" /><span className="sr-only">{placeName}: </span>
        {place.name || placeQ ? <b>{placeLabel(place)}</b> : <span>{placeName} per decidir</span>}
      </div>
    );
    // On va, si no és a l'actuació (que ja surt a part, amb el bolo).
    const goalLine = !back && hasOwnGoal(x) && (
      <div className={"trip-goal" + (issue ? " warn" : "")}>
        <Icon name="map" /><span>{issue === "spot" ? <b>Destí per definir</b> : <><span className="t-dim">Va a </span><b>{placeLabel(to)}</b>{issue ? <span> · Falta l&apos;adreça</span> : toQ && toQ !== to.name ? <span className="t-dim trip-address">{toQ}</span> : null}</>}</span>
      </div>
    );
    const details = (
      <>
        {placeQ && placeDetail(place) && <div className="t-dim trip-address">{placeDetail(place)}</div>}
        {stops}
        {goalLine}
        {when && <div className="trip-transport-when">{when.charAt(0).toUpperCase() + when.slice(1)}</div>}
        {km && <div className="trip-km" title={x.kmSource === "aprox" ? "Estimació a partir de la distància en línia recta" : undefined}>{km}</div>}
      </>
    );
    // Desplegat (a la llista plegada): cada cosa amb la seva icona, i sense l'hora
    // de sortida, que ja surt a dalt; només el dia, si no és el de la capçalera,
    // i l'arribada d'un bitllet si a dalt no hi surt.
    const foldWhen = [day && `surt el ${day}`, (x.arriveTime || eta) && `arriba ${x.arriveTime ? "a" : "cap a"} les ${x.arriveTime || eta}`].filter(Boolean).join(" · ");
    const approx = x.kmSource === "aprox" ? "Estimació a partir de la distància en línia recta" : undefined;
    const foldDetails = (
      <div className="trip-facts">
        {placeQ && placeDetail(place) && <div className="trip-fact trip-fact-plain"><span className="sr-only">{placeName}: </span><span>{placeDetail(place)}</span></div>}
        {foldStops}
        {goalLine}
        {foldWhen && <div className="trip-fact"><Icon name="calendar" /><span>{foldWhen.charAt(0).toUpperCase() + foldWhen.slice(1)}</span></div>}
        {x.km != null && <div className="trip-fact" title={approx}><Icon name="road" /><span className="sr-only">Distància: </span><span>{x.kmSource === "aprox" ? "≈ " : ""}{x.km} km</span></div>}
        {!!x.minutes && <div className="trip-fact"><Icon name="clock" /><span className="sr-only">Durada: </span><span>aprox. {formatMinutes(x.minutes + (own ? restMinutes(x) : 0))}{own && restMinutes(x) > 0 ? <span className="t-dim"> amb parades</span> : null}</span></div>}
      </div>
    );
    const rest = (
      <>
        {/* Com a l'editor: la cara (o les inicials) i el nom a sota; qui condueix, primer i amb el volant. */}
        <div className="trip-riders">
          {own && x.driver ? bubble(x.driver, true, !!x.external)
            : own && riders.length ? <span className="trip-seat empty"><i aria-hidden="true"><Icon name="wheel" /></i><small>Per decidir</small></span> : null}
          {passengers.map((n) => bubble(n))}
          {!riders.length && !x.driver && <span className="t-dim">Encara no hi va ningú</span>}
        </div>
        {x.notes && <div className="t-dim trip-note">{x.notes}</div>}
        {!!x.tickets?.length && (
          <div className="trip-ticket-links">
            {x.tickets.map((k) => <a key={k.id} href={`/api/file/${k.id}`} target="_blank" rel="noreferrer"><Icon name="file" /> {k.name}</a>)}
          </div>
        )}
        {own && fromQ && toQ && (
          <div><a className="btn-outline trip-btn trip-map" href={directionsHref(navApp, fromQ, toQ, routeVia(x).map(placeQuery))} target="_blank" rel="noreferrer">Obre la ruta al navegador</a></div>
        )}
      </>
    );
    const taken = riders.length + (x.external && x.driver ? 1 : 0); // un conductor extern també ocupa plaça
    const seatsNote = x.seats ? `${taken} de ${x.seats} places` : "";
    const seatsShort = x.seats ? `${taken}/${x.seats}` : "";
    // L'hora al costat del lloc: quan se surt (a la tornada, cap a casa).
    const time = leave;
    const timeLabel = back ? "Sortida de tornada: " : "Sortida: ";
    // El llapis per editar el viatge, dins del primer vehicle.
    const editBtn = first && onEdit && !tapEdit ? (
      <button type="button" className="trip-edit-btn trip-edit-in" title="Edita el viatge" aria-label={`Edita el viatge ${back ? "de tornada" : "d'anada"}`} aria-busy={opening}
        onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); onEdit(); }}><Icon name="pencil" /></button>
    ) : null;
    // Plegat: a dalt, la icona i el nom del vehicle; a sota, l'hora al costat
    // del lloc. La resta, en desplegar-lo.
    const extra = fold ? car?.(t, x) : undefined;
    if (fold) return (<Fragment key={x.id}>
      <details className={"trip-transport trip-fold" + (mine === x.id ? " mine" : "")}>
        <summary className={"trip-fold-head" + (editBtn ? " has-edit" : "")}>
          {mine === x.id && <span className="trip-mine-tag"><Icon name="user" />El teu trajecte</span>}
          <span className="trip-transport-icon" aria-hidden="true"><Icon name={m.icon} /></span>
          <span className="trip-transport-name">{x.name || m.label}{seatsShort && <span className="trip-seat-count" title={seatsNote}> {seatsShort}</span>}</span>
          <span className={"trip-time" + (time ? "" : " none")} title={time ? (back ? "Hora de sortida cap a casa" : undefined) : "Hora per decidir"}><span className="sr-only">{timeLabel}</span>{time || "--:--"}</span>
          {placeLine}
          {editBtn}
        </summary>
        <div className="trip-transport-main trip-fold-body">
          {foldDetails}
          {rest}
          {extra?.more}
        </div>
      </details>
      {extra?.now}
    </Fragment>);
    return (
      <div key={x.id} className={"trip-transport" + (mine === x.id ? " mine" : "") + (editBtn ? " has-edit" : "")}>
        <span className="trip-transport-icon" aria-hidden="true"><Icon name={m.icon} /></span>
        <div className="trip-transport-name">{m.label}{x.name ? <span className="t-dim"> · {x.name}</span> : null}{seatsNote ? <span className="t-dim"> · {seatsNote}</span> : null}</div>
        {editBtn}
        {(own || back) && <span className="trip-time" title={back ? "Hora de sortida cap a casa" : undefined}><span className="sr-only">{timeLabel}</span>{time || "--:--"}</span>}
        <div className="trip-transport-main">
          <div className="trip-meeting">{placeLine}{details}</div>
          {rest}
        </div>
      </div>
    );
  };

  // La data, a dalt i fora del bloc del viatge; al seu costat, si es pot
  // editar, l'estat (un rellotge si encara no s'ha publicat, un tic verd si sí)
  // i el llapis.
  return (
    <div className="trip-block" data-edit={tapEdit && onEdit ? "viatge:" + t.id : undefined} aria-busy={tapEdit && opening ? true : undefined}>
      {tapEdit && onEdit && <button type="button" className="es-key" onClick={onEdit}>{`Edita el viatge ${back ? "de tornada" : "d'anada"}`}</button>}
      {/* Sense data ni res a dir a la dreta, no hi ha capçalera: tot més junt. */}
      {(!hideDate || (canEdit && (!t.published || (onEdit && !tapEdit && !t.transports.length)))) && (
      <div className="trip-head">
        <div className="trip-date">{hideDate ? "" : capitalize(formatDateFull(baseDate))}</div>
        {canEdit && (
          <div className="trip-head-right">
            {/* Publicat no cal dir-ho; pendent de publicar, sí. */}
            {!t.published && (
              <span className="trip-state" title="Pendent de publicar"><Icon name="clock" /><span className="sr-only">Pendent de publicar</span></span>
            )}
            {onEdit && !tapEdit && !t.transports.length && <button type="button" className="trip-edit-btn" title="Edita el viatge" aria-label={`Edita el viatge ${back ? "de tornada" : "d'anada"}`} aria-busy={opening} onClick={onEdit}><Icon name="pencil" /></button>}
          </div>
        )}
      </div>
      )}
    <div className="trip-card">
      {back && commonRow}
      {mine === ON_OWN && <div className="trip-mine">Hi vas pel teu compte.</div>}
      {t.transports.map(transportRow)}
      {/* Qui hi va pel seu compte: a la llista plegada, només en desplegar-ho. */}
      {own.length > 0 && fold && (
        <details className="trip-transport trip-fold">
          <summary className="trip-fold-head">
            <span className="trip-transport-icon" aria-hidden="true"><Icon name="user" /></span>
            <span className="trip-transport-name">Pel seu compte <span className="trip-seat-count">{own.length}</span></span>
          </summary>
          <div className="trip-transport-main trip-fold-body"><div className="trip-people">{own.map((n) => person(n))}</div></div>
        </details>
      )}
      {own.length > 0 && !fold && (
        <div className="trip-transport">
          <span className="trip-transport-icon" aria-hidden="true"><Icon name="user" /></span>
          <div className="trip-transport-name">Pel seu compte</div><div className="trip-transport-main"><div className="trip-people">{own.map((n) => person(n))}</div></div>
        </div>
      )}
      {!back && commonRow}
      {!canEdit && pending.some(isMe) && <div className="trip-mine">Encara no tens transport assignat.</div>}
      {t.notes && <div className="trip-note">{t.notes}</div>}

      {canEdit && <NoTransport trip={t} people={pending} bubble={(n) => bubble(n)} nameOf={compact} onAssign={onAssign} />}
      {warnings.length > 0 && (
        <ul className="trip-warnings">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
      )}

      {actions && <div className="trip-foot"><span className="trip-actions">{actions}</span></div>}
    </div>
    </div>
  );
}
