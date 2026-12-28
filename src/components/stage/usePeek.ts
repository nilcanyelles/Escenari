"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { StageViewer } from "@/components/ScoreViewer";

// L'avís de la cançó que ve. Si no tapa res, s'hi queda; si té notes o lletra a sota, surt
// un segon i se'n va, i torna a sortir cada cop que es toca la pantalla. `layout` canvia
// quan es mou alguna cosa de lloc.
export function usePeek(viewer: RefObject<StageViewer | null>, stage: RefObject<HTMLDivElement | null>, text: string, layout: string): boolean {
  const [over, setOver] = useState<boolean | null>(null), [peek, setPeek] = useState(false);
  const was = useRef<boolean | null>(null), ends = useRef(0);

  useEffect(() => () => { window.clearTimeout(ends.current); was.current = null; setOver(null); setPeek(false); }, [text]);

  useEffect(() => {
    const el = stage.current;
    if (!text || !el) return;
    let t = 0;
    const check = (touched: boolean) => {
      const pill = el.querySelector(".sv-pill"), all = el.getBoundingClientRect();
      if (!pill) return;
      // El que ocuparà quan surti: ara potser és buit.
      const most = all.width - 40, long = 28 + text.length * 7.5, w = Math.min(most, long), middle = all.left + all.width / 2, bottom = pill.getBoundingClientRect().bottom;
      const hides = viewer.current?.hides({ left: middle - w / 2, right: middle + w / 2, top: bottom - 12 - 18 * Math.ceil(long / most), bottom }) ?? false;
      if (hides && (touched || !was.current)) {
        window.clearTimeout(ends.current); setPeek(true);
        ends.current = window.setTimeout(() => setPeek(false), 1000);
      }
      was.current = hides; setOver(hides);
    };
    const later = (ms: number) => { window.clearTimeout(t); t = window.setTimeout(() => check(false), ms); };
    const touch = () => check(true), scroll = () => later(150);
    later(220); // quan ha acabat d'entrar la pàgina
    el.addEventListener("pointerdown", touch); el.addEventListener("scroll", scroll, true); window.addEventListener("resize", scroll);
    return () => { window.clearTimeout(t); el.removeEventListener("pointerdown", touch); el.removeEventListener("scroll", scroll, true); window.removeEventListener("resize", scroll); };
  }, [viewer, stage, text, layout]);

  return !!text && over !== null && (!over || peek);
}
