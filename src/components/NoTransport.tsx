"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { isOwnVehicle, modeMeta, NOT_GOING, ON_OWN, roomIn, transportLabel, withAssignment, type Trip } from "@/lib/trips";

export type AssignTransport = (t: Trip, name: string, value: string) => Promise<{ error?: string }>;

// «3 persones sense transport»: plegat, i en obrir-ho, qui són. Si es pot editar
// (onAssign), en tocar una persona surten els vehicles i se n'hi tria un.
export default function NoTransport({ trip, people, bubble, nameOf, onAssign }: {
  trip: Trip; people: string[]; bubble: (name: string) => ReactNode; nameOf: (name: string) => string; onAssign?: AssignTransport;
}) {
  const [who, setWho] = useState("");
  // Els que s'acaben d'assignar: marxen de seguida, sense esperar les dades noves.
  const [sent, setSent] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const summary = useRef<HTMLElement>(null);
  const saved = JSON.stringify(trip.assignments);
  useEffect(() => { setSent({}); }, [saved]);

  const left = people.filter((n) => !sent[n]);
  if (!left.length) return null;
  const now = Object.entries(sent).reduce((t, [n, v]) => withAssignment(t, n, v), trip);
  const open = left.includes(who) ? who : "";

  async function assign(value: string) {
    const name = open;
    setWho(""); setError(""); setSent((s) => ({ ...s, [name]: value }));
    summary.current?.focus({ preventScroll: true });
    let failed = "";
    try { failed = (await onAssign!(trip, name, value)).error || ""; } catch { failed = "No s'ha pogut desar. Torna-ho a provar."; }
    if (!failed) return;
    setError(failed); setSent(({ [name]: _, ...rest }) => rest);
  }

  return (
    <details className="trip-loose">
      <summary ref={summary}><Icon name="user" /><span>{left.length === 1 ? "1 persona" : `${left.length} persones`} sense transport</span></summary>
      <div className="trip-riders">
        {left.map((n) => onAssign
          ? <button key={n} type="button" className="trip-loose-who" aria-expanded={open === n} title={`Assigna transport a ${n}`} onClick={() => { setError(""); setWho(open === n ? "" : n); }}>{bubble(n)}</button>
          : bubble(n))}
      </div>
      {open && (
        <div className="trip-loose-pick" role="group" aria-label={`Com va ${open}`}>
          <b>Com va {nameOf(open)}?</b>
          {now.transports.map((x) => {
            const { taken, full, wheel } = roomIn(now, x);
            return (
              <button key={x.id} type="button" disabled={full} title={full ? "Ple: no hi queda cap plaça" : wheel ? "Només hi queda la plaça de qui condueix" : undefined} onClick={() => assign(x.id)}>
                <Icon name={modeMeta(x.mode).icon} />{transportLabel(now, x)}
                {x.seats != null && <small>{taken}/{x.seats}</small>}
                {isOwnVehicle(x.mode) && <small className="trip-loose-drv"><Icon name="wheel" /><span className="sr-only">Condueix: </span><span>{x.driver ? nameOf(x.driver) : wheel ? "conduirà" : "sense conductor"}</span></small>}
                {full && <small>ple</small>}
              </button>
            );
          })}
          <button type="button" onClick={() => assign(ON_OWN)}><Icon name="user" />Pel seu compte</button>
          <button type="button" onClick={() => assign(NOT_GOING)}><Icon name="x" />No fa el viatge</button>
        </div>
      )}
      {error && <div className="trip-loose-error" role="alert">{error}</div>}
    </details>
  );
}
