"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { comingLine, comingUp, placeForPhase, type EventPlace } from "@/lib/event-screen";
import { mapsHrefFor } from "@/lib/nav-app";
import type { LiveGig } from "@/lib/now-playing";
import { realNow, syncClock, toNextMinute } from "@/lib/real-time";
import { placeLabel, placeQuery } from "@/lib/trips";

// L'hora de debò (vegeu real-time.ts), al dia. "clock": una hora fixa, per fer proves.
export function useNow(clock?: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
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

// El que toca ara d'un esdeveniment en curs: a dalt de la seva pantalla i a l'Inici del grup.
export default function NowCard({ gig, places, navApp, now }: { gig: LiveGig | null; places: EventPlace[]; navApp?: string; now: number | null }) {
  const c = now === null ? null : comingUp(gig, now), name = c && (c.now || c.next);
  if (!c || !name) return null;
  // Un viatge, al lloc d'on surt; la resta, on es fa.
  const place = c.from ? { name: placeLabel(c.from), href: placeQuery(c.from) ? mapsHrefFor(navApp, placeQuery(c.from), c.from) : "" } : placeForPhase(name, places);
  const to = place && (place.name || ("label" in place ? place.label : ""));
  return (
    <section className="es-now" aria-label="Ara mateix">
      <div className="es-now-t">
        <small>{c.now ? <><i className="es-live" aria-hidden="true" />Ara</> : "A continuació"}</small>
        <b>{name}</b>
        {comingLine(c) && <span className="in">{comingLine(c)}</span>}
        {c.from && <span className="es-now-from">Surt de {placeLabel(c.from)}</span>}
      </div>
      {place?.href && <a className="es-go" href={place.href} target="_blank" rel="noreferrer" aria-label={`Anar-hi: ${to}`} title={`Anar-hi: ${to}`}><Icon name="pin" size={21} /></a>}
    </section>
  );
}
