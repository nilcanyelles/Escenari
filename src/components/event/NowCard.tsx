"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { comingLine, comingUp, placeOfPhase, type EventPlace } from "@/lib/event-screen";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import type { LiveGig } from "@/lib/now-playing";
import { realNow, syncClock, toNextMinute } from "@/lib/real-time";
import { placeLabel } from "@/lib/trips";

// L'hora de debò (vegeu real-time.ts), al dia. "clock": una hora fixa, per fer proves.
export function useNow(clock?: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  // Abans de pintar: així no es veu un instant la pantalla sense hora.
  useIsomorphicLayoutEffect(() => {
    if (clock) { setNow(clock); return; }
    let t = 0, gone = false;
    // Just quan canvia el minut, i no cada tants segons.
    const tick = () => {
      if (gone) return;
      const at = realNow();
      setNow(at);
      window.clearTimeout(t);
      t = window.setTimeout(tick, toNextMinute(at) + 15);
    };
    const look = () => { tick(); if (document.visibilityState === "visible") void syncClock().then(tick); };
    look();
    document.addEventListener("visibilitychange", look);
    return () => { gone = true; window.clearTimeout(t); document.removeEventListener("visibilitychange", look); };
  }, [clock]);
  return now;
}

// La llumeta de «en directe».
export const LiveDot = () => <i className="es-live" aria-hidden="true" />;

// El que toca ara d'un esdeveniment en curs, a dalt de la seva pantalla.
export default function NowCard({ gig, places, navApp, now }: { gig: LiveGig | null; places: EventPlace[]; navApp?: string; now: number | null }) {
  const c = now === null ? null : comingUp(gig, now);
  if (!c) return null;
  const { phase } = c, place = placeOfPhase(phase, places, navApp), to = `Anar-hi: ${place?.name}`;
  return (
    <section className="es-now" aria-label="Ara mateix">
      <div className="es-now-t">
        <small><LiveDot />{c.on ? "Ara" : "A continuació"}</small>
        <b>{phase.name}</b>
        <span className="in">{comingLine(c)}</span>
        {phase.from && <span className="es-now-from">Surt de {placeLabel(phase.from)}</span>}
      </div>
      {place?.href && <a className="es-go" href={place.href} target="_blank" rel="noreferrer" aria-label={to} title={to}><Icon name="pin" size={21} /></a>}
    </section>
  );
}
