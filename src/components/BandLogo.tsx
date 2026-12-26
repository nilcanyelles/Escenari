"use client";

import { useEffect, useState, useSyncExternalStore, type ImgHTMLAttributes } from "react";
import { inkToWhite, logoIsInk } from "@/lib/logo";

// Un logo negre i sense fons no es veuria sobre el fons fosc: en mode fosc
// surt en blanc i en mode clar, tal com és. Només canvia el que es veu, mai el
// fitxer. Els altres logos (de color, blancs o amb fons propi) no es toquen.

const onTheme = (changed: () => void) => {
  const o = new MutationObserver(changed);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
export const useDark = () => useSyncExternalStore(onTheme, () => document.documentElement.dataset.theme !== "light", () => false);

/** La versió en blanc del que hi ha dibuixat, o "" si no és un dibuix negre sense fons. */
export function whiteOf(c: HTMLCanvasElement, g: CanvasRenderingContext2D): string {
  const px = g.getImageData(0, 0, c.width, c.height);
  if (!logoIsInk(px.data)) return "";
  inkToWhite(px.data);
  const out = document.createElement("canvas");
  out.width = c.width; out.height = c.height;
  out.getContext("2d")!.putImageData(px, 0, 0);
  return out.toDataURL("image/png");
}

const seen = new Map<string, Promise<string>>(), ready = new Map<string, string>(); // cada logo es mira un sol cop
/** El logo en blanc, per posar-lo sobre un fons fosc; "" si no cal o no es pot mirar. */
export function whiteLogo(src: string): Promise<string> {
  if (!src || src.startsWith("data:image/svg")) return Promise.resolve(""); // els dibuixos de l'app ja porten fons
  let p = seen.get(src);
  if (!p) {
    p = new Promise<string>((done) => {
      const img = new Image();
      img.onload = () => {
        try {
          const k = Math.min(1, 700 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
          const g = c.getContext("2d", { willReadFrequently: true })!;
          g.drawImage(img, 0, 0, c.width, c.height);
          done(whiteOf(c, g));
        } catch { done(""); } // el navegador no el deixa mirar: tal com és
      };
      img.onerror = () => done("");
      img.src = src;
    }).then((w) => { ready.set(src, w); return w; });
    seen.set(src, p);
  }
  return p;
}

// «cover»: una imatge que passa davant del logo (la portada d'una cançó).
export default function BandLogo({ src = "", cover, alt = "", ...rest }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src?: string; cover?: string }) {
  const dark = useDark(), [, redraw] = useState(0), look = dark && !cover;
  useEffect(() => {
    if (!look || !src || ready.has(src)) return;
    let here = true;
    whiteLogo(src).then((w) => { if (here && w) redraw((x) => x + 1); });
    return () => { here = false; };
  }, [look, src]);
  return <img {...rest} src={cover || (look && ready.get(src)) || src || undefined} alt={alt} />;
}
