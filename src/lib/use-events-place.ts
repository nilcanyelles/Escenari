"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { readPlace, writePlace, type Place } from "./events-calendar";
import { paths } from "./paths";

/** Què es mira a Esdeveniments i com anar a un altre lloc: a l'acte, sense demanar res al servidor ni
 *  afegir cap pas a l'historial. Si és l'adreça qui canvia (un enllaç, la cerca), la pantalla la segueix. */
export function useEventsPlace(today: string): [Place, (next: Place) => void] {
  const path = usePathname(), query = useSearchParams(), asked = query.toString();
  const [place, setPlace] = useState(() => readPlace(query, today)), wrote = useRef(asked);
  useEffect(() => {
    // Amb un esdeveniment obert a sobre, l'adreça és la seva: a sota no es mou res.
    if (path !== paths.events || asked === wrote.current || asked !== new URLSearchParams(window.location.search).toString()) return;
    wrote.current = asked;
    setPlace(readPlace(new URLSearchParams(asked), today));
  }, [path, asked, today]);
  return [place, (next) => {
    const search = writePlace(window.location.search, next, today);
    setPlace(next);
    wrote.current = search.slice(1);
    window.history.replaceState(null, "", window.location.pathname + search);
  }];
}
