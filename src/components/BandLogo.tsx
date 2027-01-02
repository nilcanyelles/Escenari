"use client";

import { useEffect, useState, useSyncExternalStore, type ImgHTMLAttributes } from "react";
import { adaptLogo } from "@/lib/logo";

// El negre d'un logo sense fons (tot ell, un marge o unes lletres) no es veuria en mode fosc, i
// el blanc no es veuria en mode clar: surten a l'inrevés. Només canvia el que es veu, mai el
// fitxer. Els colors i els logos amb fons propi no es toquen (vegeu adaptLogo).
// Surt sempre sencer, mai retallat a quadrat (.blogo): les cantonades només s'arrodoneixen si porta
// fons propi a totes quatre («bare»: no en porta).

const onTheme = (changed: () => void) => {
  const o = new MutationObserver(changed);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
export const useDark = () => useSyncExternalStore(onTheme, () => document.documentElement.dataset.theme !== "light", () => false);

/** El que hi ha dibuixat, a punt per a un fons fosc o clar; "" si ja s'hi llegeix. */
export function fitOf(c: HTMLCanvasElement, g: CanvasRenderingContext2D, dark: boolean): string {
  const px = g.getImageData(0, 0, c.width, c.height);
  if (!adaptLogo(px.data, c.width, c.height, dark)) return "";
  const out = document.createElement("canvas");
  out.width = c.width; out.height = c.height;
  out.getContext("2d")!.putImageData(px, 0, 0);
  return out.toDataURL("image/png");
}

const seen = new Map<string, Promise<string>>(), ready = new Map<string, string>(); // cada logo es mira un sol cop per mode
const bare = new Set<string>();
const clearCorner = (c: HTMLCanvasElement, g: CanvasRenderingContext2D) => [[0, 0], [c.width - 1, 0], [0, c.height - 1], [c.width - 1, c.height - 1]].some(([x, y]) => g.getImageData(x, y, 1, 1).data[3] < 250);
const keyOf = (src: string, dark: boolean) => (dark ? "fosc " : "clar ") + src;
/** El logo a punt per al fons d'ara; "" si no cal o no es pot mirar. */
export function fitLogo(src: string, dark: boolean): Promise<string> {
  if (!src || src.startsWith("data:image/svg")) return Promise.resolve(""); // els dibuixos de l'app ja porten fons
  const key = keyOf(src, dark);
  let p = seen.get(key);
  if (!p) {
    p = new Promise<string>((done) => {
      const img = new Image();
      img.onload = () => {
        try {
          const k = Math.min(1, 400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0, c.width, c.height);
          if (clearCorner(c, g)) bare.add(src);
          done(fitOf(c, g, dark));
        } catch { done(""); } // el navegador no el deixa mirar: tal com és
      };
      img.onerror = () => done("");
      img.src = src;
    }).then((w) => { ready.set(key, w); return w; });
    seen.set(key, p);
  }
  return p;
}

// «cover»: una imatge que passa davant del logo (la portada d'una cançó).
export default function BandLogo({ src = "", cover, alt = "", className = "", ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src?: string; cover?: string }) {
  const dark = useDark(), [, redraw] = useState(0), key = keyOf(src, dark), look = !cover;
  useEffect(() => {
    if (!look || !src || ready.has(key)) return;
    let here = true;
    fitLogo(src, dark).then((w) => { if (here && (w || bare.has(src))) redraw((x) => x + 1); });
    return () => { here = false; };
  }, [look, src, dark, key]);
  return <img {...rest} className={look ? [className, "blogo", bare.has(src) && "bare"].filter(Boolean).join(" ") : className || undefined} src={cover || (look && ready.get(key)) || src || undefined} alt={alt} />;
}
