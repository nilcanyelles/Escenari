"use client";

import { useEffect, useRef } from "react";

// La pàgina fa l'alçada que es veu de debò: amb el teclat del mòbil obert, el que és a baix
// de tot (els acords) queda just a sobre del teclat.
export function useVisibleHeight() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport, el = ref.current;
    if (!vv || !el) return;
    const fit = () => {
      if (vv.scale > 1.01) return;
      el.style.setProperty("--me-h", `${vv.height}px`);
      el.style.setProperty("--me-y", `${vv.offsetTop}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
  }, []);
  return ref;
}
