"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { clearLeaveGuard, setLeaveGuard } from "@/lib/leave-guard";

// Obrir el programa de correu no és sortir de la pàgina, encara que al navegador l'hi sembli.
let mailAt = 0;
export function openMail(href: string) {
  mailAt = Date.now();
  window.location.href = href;
}

// Sortir d'un formulari que té canvis sense desar: tant és com (Esc, tocar el fons,
// o l'«enrere» del navegador i el gest del mòbil), abans es pregunta («ask»). Torna
// la manera de sortir-ne de debò, un cop se sap què se n'ha de fer; «home» és on va
// a parar qui hi ha entrat directament i no té enlloc on tornar.
export function useLeaveQuestion(dirty: boolean, ask: () => void, home: string): () => void {
  const router = useRouter();
  const now = useRef({ dirty, ask });
  now.current = { dirty, ask };
  // L'«enrere» no es pot aturar: mentre hi ha canvis, hi ha un pas de més a
  // l'historial (la mateixa adreça), i és aquell el que es tira enrere.
  const held = useRef(false);
  const hold = () => { held.current = true; window.history.pushState(window.history.state, "", window.location.href); };

  useEffect(() => { if (dirty && !held.current) hold(); }, [dirty]);
  useEffect(() => {
    const guard = () => { if (!now.current.dirty) return true; now.current.ask(); return false; };
    const onPop = () => {
      if (!held.current) return;
      held.current = false;
      if (now.current.dirty) { hold(); now.current.ask(); } else window.history.back();
    };
    // Tancar la pestanya o tornar a carregar la pàgina: ho pregunta el navegador.
    const onUnload = (e: BeforeUnloadEvent) => { if (now.current.dirty && Date.now() - mailAt > 1000) e.preventDefault(); };
    setLeaveGuard(guard);
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      clearLeaveGuard(guard);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, []);

  return () => {
    const from = window.location.pathname, steps = held.current ? 2 : 1;
    now.current.dirty = held.current = false;
    window.history.go(-steps);
    window.setTimeout(() => { if (window.location.pathname === from) router.replace(home); }, 700);
  };
}
