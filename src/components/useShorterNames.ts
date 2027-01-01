import { useLayoutEffect, type RefObject } from "react";
import { shorterInstrument } from "@/lib/names";

// Noms d'instruments i funcions en una sola línia («rows», cada fila amb el nom dins d'un span):
// sencers i, només si no hi caben, més curts («Saxo b.»). «names»: tots, un per línia, en el mateix ordre.
export function useShorterNames(box: RefObject<HTMLElement | null>, rows: string, names: string) {
  useLayoutEffect(() => {
    const el = box.current, all = names.split("\n");
    if (!el || !names) return;
    const place = () => el.querySelectorAll(rows).forEach((row, i) => {
      const text = row.querySelector("span")!;
      if (all[i]) for (const n of [all[i], ...shorterInstrument(all[i], all)]) {
        text.textContent = n;
        if (row.scrollWidth <= row.clientWidth) break;
      }
    });
    place();
    let here = true, last = el.clientWidth;
    document.fonts?.ready.then(() => { if (here) place(); });
    const ro = new ResizeObserver(() => { if (el.clientWidth !== last) { last = el.clientWidth; place(); } });
    ro.observe(el);
    return () => { here = false; ro.disconnect(); };
  }, [box, rows, names]);
}
