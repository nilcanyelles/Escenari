"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { calcRouteAction } from "@/app/(app)/rutes/actions";
import { formatMinutes, routeKey, type TripPlace, type TripTransport } from "@/lib/trips";

export type RoadValue = Pick<TripTransport, "km" | "minutes" | "kmSource" | "kmKey" | "legs">;

// Km i durada d'un vehicle, orientatius: es calculen sols quan hi ha les dues
// adreces i cada cop que en canvia una (o una parada del camí, "via").
export default function RoadInfo({ from, via = [], to, ready, value, onChange, children }: {
  from: TripPlace; via?: TripPlace[]; to: TripPlace; ready: boolean; value: RoadValue; onChange: (v: RoadValue) => void;
  children?: ReactNode; // una fila més, sota la durada (l'hora estimada d'una tornada)
}) {
  const key = routeKey(from, via, to);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(onChange);
  latest.current = onChange;
  const done = value.kmKey === key;

  useEffect(() => {
    if (!ready || done) return;
    let stale = false; // si mentrestant canvia el lloc, aquest resultat ja no val
    calcRouteAction([from, ...via, to]).catch(() => null).then((r) => {
      if (stale) return;
      // Sense resultat també es marca com a fet, per no repetir-ho en bucle.
      latest.current({ km: r?.km ?? null, minutes: r?.minutes ?? null, kmSource: r?.source || "", kmKey: key, legs: via.length && r ? r.legs : undefined });
    });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready, done, attempt]);

  return (
    <div className="trip-road" aria-live="polite">
      {!ready ? <div className="t-dim trip-road-note">Els quilòmetres i la durada surten sols quan hi ha les dues adreces.</div>
        : !done ? <div className="t-dim">Calculant la ruta…</div>
        : value.km == null ? (
          <div className="t-dim">No s&apos;ha pogut calcular la ruta. <button type="button" className="trip-link"
            onClick={() => { onChange({ km: null, minutes: null, kmSource: "", kmKey: "", legs: undefined }); setAttempt((n) => n + 1); }}>Torna-ho a provar</button></div>
        ) : (
          <>
            <div className="trip-road-row"><span>Quilòmetres</span><b>{value.kmSource === "aprox" ? "≈ " : ""}{value.km} km</b></div>
            {value.minutes != null && <div className="trip-road-row"><span>Durada aproximada per carretera</span><b>{formatMinutes(value.minutes)}</b></div>}
            {children}
            <div className="t-dim trip-road-note">{value.kmSource === "aprox" && "És una estimació: no s'ha trobat la ruta exacta. "}Amb trànsit o parades pot ser més.</div>
          </>
        )}
    </div>
  );
}
