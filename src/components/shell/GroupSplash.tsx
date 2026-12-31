"use client";

import { useEffect, useState } from "react";
import { SPLASH_ART, SPLASH_MOVE } from "@/lib/splash";

// En canviar de grup, la pantalla d'obertura de l'app (el logo amb el focus que s'apaga i s'encén)
// tapa el canvi fins que el grup nou ja hi és.
const LEAST = 700, FADE = 220, MOST = 15000; // ms: prou perquè no sigui un llampec, i mai per sempre
const ART = SPLASH_ART.replace(/id="(\w)"/g, 'id="sp-$1"').replace(/url\(#(\w)\)/g, "url(#sp-$1)");

export default function GroupSplash({ name, busy, onEnd }: { name: string; busy: boolean; onEnd: () => void }) {
  const [t0] = useState(() => performance.now()), [out, setOut] = useState(false);
  useEffect(() => {
    const wait = window.setTimeout(() => setOut(true), Math.max(0, (busy ? MOST : LEAST) - (performance.now() - t0)));
    return () => window.clearTimeout(wait);
  }, [busy, t0]);
  useEffect(() => {
    if (!out) return;
    const wait = window.setTimeout(onEnd, FADE);
    return () => window.clearTimeout(wait);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out]);
  return (
    <div className={"splash" + (out ? " out" : "")}>
      <style>{SPLASH_MOVE}</style>
      <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: ART }} />
      <span className="sr-only" role="status">{`S'està obrint ${name}`}</span>
    </div>
  );
}
