"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { clearLeaveGuard, setLeaveGuard } from "@/lib/leave-guard";
import { paths } from "@/lib/paths";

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

// Un text que s'està escrivint enmig d'una pantalla (els detalls d'un esdeveniment), sense
// formulari ni finestra. Mentre hi ha canvis, sortir de la pantalla ho pregunta abans
// («ask» rep què s'anava a fer i si és l'«enrere» del navegador o el gest del mòbil). Torna com treure el pas de més de l'historial: cal
// esperar-lo abans d'anar enlloc, un cop se sap què se n'ha de fer.
export function useDraftQuestion(dirty: boolean, ask: (go: () => void, back?: boolean) => void): () => Promise<void> {
  const router = useRouter();
  const now = useRef({ dirty, ask }), held = useRef(false), popped = useRef<(() => void) | null>(null), going = useRef<Promise<void> | null>(null);
  now.current = { dirty, ask };
  const hold = () => { held.current = true; window.history.pushState(window.history.state, "", window.location.href); };
  const release = () => {
    now.current.dirty = false;
    if (going.current) return going.current;
    if (!held.current) return Promise.resolve();
    held.current = false;
    going.current = new Promise<void>((done) => {
      const end = () => { window.clearTimeout(late); popped.current = going.current = null; done(); };
      const late = window.setTimeout(end, 700);
      popped.current = end;
      window.history.back();
    });
    return going.current;
  };
  const free = useRef(release);
  free.current = release;

  useEffect(() => { if (dirty) { if (!held.current) hold(); } else void free.current(); }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    const guard = (go?: () => void) => { if (!now.current.dirty) return true; now.current.ask(go || (() => router.back())); return false; };
    const onUnload = (e: BeforeUnloadEvent) => { if (now.current.dirty && Date.now() - mailAt > 1000) e.preventDefault(); };
    // Un enllaç a una altra pantalla de l'app: primer es pregunta, i després s'hi va.
    const onLink = (e: MouseEvent) => {
      const a = e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ? null : (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.origin !== location.origin || a.pathname + a.search === location.pathname + location.search || !now.current.dirty) return;
      e.preventDefault(); e.stopPropagation();
      now.current.ask(() => router.push(a.pathname + a.search + a.hash));
    };
    setLeaveGuard(guard);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("click", onLink, true);
    return () => { clearLeaveGuard(guard); window.removeEventListener("beforeunload", onUnload); window.removeEventListener("click", onLink, true); };
  }, [dirty, router]);
  useEffect(() => {
    const onPop = () => {
      if (popped.current) { popped.current(); return; }
      if (!held.current) return;
      held.current = false;
      if (now.current.dirty) { hold(); now.current.ask(() => window.history.back(), true); } else window.history.back();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return release;
}

/** Torna on s'era. Qui hi ha entrat directament, per l'adreça, no té enlloc on tornar: va a «home». */
export function useGoBack(home: string = paths.entry): () => void {
  const router = useRouter();
  return () => { const was = location.href; router.back(); window.setTimeout(() => { if (location.href === was) router.replace(home); }, 700); };
}
