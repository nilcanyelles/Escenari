"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { readPlace, seenView, VIEW_COOKIE, writePlace, type EventsView, type Place } from "./events-calendar";
import { GUIDE_KEY, paths } from "./paths";

const keep = (view: EventsView) => { document.cookie = `${VIEW_COOKIE}=${view}; path=/; max-age=31536000; samesite=lax`; };
const guided = () => { try { return !!sessionStorage.getItem(GUIDE_KEY); } catch { return false; } };

/** Què es mira a Esdeveniments i com anar a un altre lloc: a l'acte, sense demanar res al servidor ni
 *  afegir cap pas a l'historial. Si és l'adreça qui canvia (un enllaç, la cerca), la pantalla la segueix.
 *  Si no diu cap vista, surt l'última que s'ha mirat en aquest aparell («last»: la que en sap el servidor);
 *  amb una guia de l'ajuda en marxa, la Llista, que és per on comencen. */
export function useEventsPlace(today: string, last: EventsView): [Place, (next: Place) => void] {
  const path = usePathname(), query = useSearchParams(), asked = query.toString();
  const [place, setPlace] = useState(() => readPlace(query, today, typeof document === "undefined" ? last : seenView(document.cookie)));
  const wrote = useRef<string | null>(null);
  const write = (next: Place) => {
    const search = writePlace(window.location.search, next, today);
    wrote.current = search.slice(1);
    window.history.replaceState(null, "", window.location.pathname + search);
  };
  useEffect(() => {
    // Amb un esdeveniment obert a sobre, l'adreça és la seva: a sota no es mou res.
    if (path !== paths.events || asked === wrote.current || asked !== new URLSearchParams(window.location.search).toString()) return;
    const first = wrote.current === null, said = new URLSearchParams(asked), next = readPlace(said, today, guided() ? "llista" : seenView(document.cookie));
    wrote.current = asked;
    if (!first || next.view !== place.view) setPlace(next);
    keep(next.view);
    if (said.has("vista") || next.view === "llista") return;
    // L'adreça també ho ha de dir. Un moment després: en obrir la pàgina, Next encara no en segueix els canvis.
    let t = window.setTimeout(() => { t = 0; write(next); }, 0);
    return () => { if (t) { window.clearTimeout(t); wrote.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, asked, today]);
  return [place, (next) => { setPlace(next); keep(next.view); write(next); }];
}
