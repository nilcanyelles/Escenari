"use client";

import { useEffect, useRef, useState } from "react";
import { mapsLinkIn } from "@/lib/maps-url";
import type { LinkPlace } from "@/lib/maps-link";

export type ReadMapsLink = (link: string) => Promise<LinkPlace | null>;

// Si en una casella s'hi enganxa un enllaç de Google Maps, en llegeix el lloc
// i el passa a onPlace. Torna com va: "busy" mentre el llegeix, "fail" si no
// se'n treu res.
export function useMapsLink(text: string, read: ReadMapsLink | undefined, onPlace: (p: LinkPlace) => void): "" | "busy" | "fail" {
  const link = read ? mapsLinkIn(text) : "";
  const [done, setDone] = useState<{ link: string; ok: boolean } | null>(null);
  const now = useRef(onPlace);
  now.current = onPlace;
  useEffect(() => {
    if (!link || !read) { setDone(null); return; }
    let alive = true;
    const finish = (p: LinkPlace | null) => { if (!alive) return; setDone({ link, ok: !!p }); if (p) now.current(p); };
    const timer = window.setTimeout(() => read(link).then(finish, () => finish(null)), 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [link, read]);
  return !link || (done?.link === link && done.ok) ? "" : done?.link === link ? "fail" : "busy";
}
