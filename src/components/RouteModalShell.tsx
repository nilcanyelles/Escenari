"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { takeCancelledEvent } from "@/lib/event-preview";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { canLeave } from "@/lib/leave-guard";
import { samePage } from "@/lib/paths";

// Embolcall per a una ruta interceptada (/esdeveniments/[id], o el seu formulari,
// obert des d'una altra pantalla de l'app): surt per sobre de la que hi havia,
// a tota la pantalla. Tancar-la (Esc, o el seu propi «Torna») és tirar enrere: la
// de sota queda tal com estava, sense recarregar-la. at: l'adreça de la finestra (sense el nom ni la pestanya).
const left = new Set<string>(); // les que s'han deixat amagades
export default function RouteModalShell({ at, children }: { at: string; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);
  // Si des d'aquí es va a una altra pantalla (el cercador, un enllaç), Next la
  // deixa muntada: s'amaga, i si s'hi torna es posa al dia.
  const away = !samePage(pathname, at);
  useEffect(() => {
    if (away) left.add(at); else if (left.delete(at)) router.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away, at]);

  // Si la pantalla de sota s'havia obert per un enllaç i des d'aquí s'ha desat res,
  // Next ja no la té: en tornar-hi es quedaria esperant-la per sempre, amb aquesta
  // finestra encara a sobre. Si passa, se li torna a demanar.
  useEffect(() => {
    if (away) return;
    let wait = 0;
    const onPop = () => { window.clearTimeout(wait); if (!samePage(window.location.pathname, at)) wait = window.setTimeout(() => router.refresh(), 250); };
    window.addEventListener("popstate", onPop);
    return () => { window.clearTimeout(wait); window.removeEventListener("popstate", onPop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away, at]);

  // S'havia tancat la finestra provisional abans que arribés la fitxa:
  // es torna enrere sense arribar a ensenyar-la.
  useIsomorphicLayoutEffect(() => {
    if (takeCancelledEvent(pathname)) { setHidden(true); router.back(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function close() {
    // Si la fitxa de dins té canvis sense desar, ella mateixa pregunta.
    if (!canLeave()) return;
    router.back();
  }

  useEffect(() => {
    if (away) return;
    function onKey(e: KeyboardEvent) {
      // Si hi ha res obert a sobre (el mapa ampliat, una pregunta, el menú de
      // compartir…), Esc és per a allò, no per a l'esdeveniment.
      if (e.key === "Escape" && !document.querySelector(":is(.modal-overlay, .te-scrim, .trip-map-box.big, .dia-share-menu):not([data-leaving])")) close();
    }
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away]);

  if (hidden || away) return null;

  // Sense ✕ propi: la pròpia fitxa ja té la fletxa de tornar (a dalt a
  // l'esquerra), que pregunta si es desen els canvis.
  return (
    <div className="route-modal-overlay">
      <div className="route-modal-panel">
        {children}
      </div>
    </div>
  );
}
