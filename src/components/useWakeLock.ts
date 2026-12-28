"use client";
import { useEffect } from "react";

// La pantalla no s'apaga mentre `on`. En sortir de l'app el navegador ho deixa anar
// sol, i en tornar-hi es torna a demanar. On no es pot, no passa res.
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, done = false;
    const ask = () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      navigator.wakeLock.request("screen").then((l) => { if (done) l.release(); else lock = l; }).catch(() => { /* bateria baixa o no permès */ });
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { done = true; document.removeEventListener("visibilitychange", ask); lock?.release().catch(() => { /* ja deixat */ }); };
  }, [on]);
}
