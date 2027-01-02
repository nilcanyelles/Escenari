"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Icon from "@/components/Icon";
import { COLOR_PAIRS, logoColors, toHex, toHsl, type Hsl, type Pair } from "@/lib/band-colors";

// Triar els dos colors d'un grup: a dalt, com queden junts; a sota, parelles ja fetes (la
// primera, treta del logo). Tocant un dels dos colors surten els mandos per afinar-lo. «pairsOnly»: només les parelles.
export default function BandColors({ colors, logo, pairsOnly = false, onChange }: { colors: Pair; logo?: string; pairsOnly?: boolean; onChange: (to: Pair) => void }) {
  const [open, setOpen] = useState<0 | 1 | null>(null), [own, setOwn] = useState<Pair | null>(null);
  // Mentre s'afina, es té el color tal com l'han deixat els mandos: un gris no sap quin color era.
  const [fine, setFine] = useState<Hsl>(toHsl(colors[0]));

  useEffect(() => {
    setOwn(null);
    if (!logo) return;
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas"), k = 80 / Math.max(img.naturalWidth || 80, img.naturalHeight || 80);
        c.width = Math.max(1, Math.round((img.naturalWidth || 80) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 80) * k));
        const g = c.getContext("2d", { willReadFrequently: true })!;
        g.drawImage(img, 0, 0, c.width, c.height);
        setOwn(logoColors(g.getImageData(0, 0, c.width, c.height).data));
      } catch { /* el navegador no el deixa mirar: només les parelles fetes */ }
    };
    img.src = logo;
    return () => { img.onload = null; };
  }, [logo]);

  const same = (p: Pair) => p[0].toLowerCase() === colors[0].toLowerCase() && p[1].toLowerCase() === colors[1].toLowerCase();
  const take = (p: Pair) => { onChange(p); if (open !== null) setFine(toHsl(p[open])); };
  const show = (i: 0 | 1) => { if (open === i) { setOpen(null); return; } setFine(toHsl(colors[i])); setOpen(i); };
  const tune = (part: Partial<Hsl>) => { const to = { ...fine, ...part }; setFine(to); onChange(open === 0 ? [toHex(to), colors[1]] : [colors[0], toHex(to)]); };
  const bars: { key: keyof Hsl; label: string; max: number; paint: string }[] = [
    { key: "h", label: "Color", max: 359, paint: [0, 60, 120, 180, 240, 300, 359].map((h) => toHex({ h, s: 85, l: 58 })).join(", ") },
    { key: "s", label: "Vivesa", max: 100, paint: [0, 50, 100].map((s) => toHex({ ...fine, s })).join(", ") },
    { key: "l", label: "Claror", max: 100, paint: [8, 30, 50, 70, 94].map((l) => toHex({ ...fine, l })).join(", ") },
  ];
  const chip = (p: Pair, name: string, fromLogo = false) => (
    <button key={name} type="button" className="bc-pair" aria-pressed={same(p)} aria-label={name} title={name} style={{ "--a": p[0], "--b": p[1] } as CSSProperties} onClick={() => take(p)}>
      <i>{same(p) ? <Icon name="check" size={17} /> : fromLogo && <Icon name="image" size={16} />}</i>
    </button>
  );

  return (
    <div className="bc">
      {!pairsOnly && <div className="bc-now" style={{ "--a": colors[0], "--b": colors[1] } as CSSProperties}>
        {([0, 1] as const).map((i) => (
          <button key={i} type="button" className="bc-dot" aria-expanded={open === i} aria-label={i ? "Afina el color secundari" : "Afina el color principal"} title={i ? "Color secundari" : "Color principal"} style={{ background: colors[i] }} onClick={() => show(i)} />
        ))}
        <button type="button" className="bc-swap" aria-label="Intercanvia els dos colors" title="Intercanvia'ls" onClick={() => take([colors[1], colors[0]])}><Icon name="swap" size={17} /></button>
      </div>}
      {open !== null && (
        <div className="bc-fine" role="group" aria-label={open ? "Color secundari" : "Color principal"}>
          {bars.map((b) => (
            <input key={b.key} type="range" min={0} max={b.max} value={fine[b.key]} aria-label={b.label} title={b.label}
              style={{ "--paint": `linear-gradient(90deg, ${b.paint})`, "--on": colors[open] } as CSSProperties} onChange={(e) => tune({ [b.key]: +e.target.value })} />
          ))}
        </div>
      )}
      <div className="bc-pairs" role="group" aria-label="Parelles de colors">
        {own && chip(own, "Els colors del logo", true)}
        {COLOR_PAIRS.slice(0, own ? 11 : 12).map((x) => chip(x.pair, x.name))}
      </div>
    </div>
  );
}
