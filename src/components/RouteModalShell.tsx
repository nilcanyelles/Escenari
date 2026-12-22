"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { takeCancelledEvent } from "@/lib/event-preview";
import { canLeave } from "@/lib/leave-guard";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Embolcall per a una ruta interceptada (p. ex. /concerts/[id] obert des
// de la llista): mostra exactament el mateix contingut que la pàgina
// sencera, però com a finestra emergent per sobre de la llista. Tancar-la
// (fons, tecla Esc, o el propi "Torna") fa history.back() — torna a la
// llista tal com estava, sense recarregar-la.
export default function RouteModalShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);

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
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (hidden) return null;

  // Sense ✕ propi: la pròpia fitxa ja té la fletxa de tornar (a dalt a
  // l'esquerra), que pregunta si es desen els canvis.
  return (
    <div className="route-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="route-modal-panel">
        {children}
      </div>
    </div>
  );
}
