"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { logoBounds, logoPlate } from "@/lib/logo";
import { openPdf } from "@/lib/score-docs";
import { setlistPdf, type SetlistPdfData, type TextPainter } from "@/lib/setlist-pdf";

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return [c, c.getContext("2d", { willReadFrequently: true })!];
}

// El logo tal com és, sencer i sense el marge buit del voltant. Si és blanc i sense fons, sobre
// una placa fosca, perquè al paper es vegi.
async function logoPicture(src: string) {
  if (!src) return null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    await img.decode();
    const iw = img.naturalWidth || 600, ih = img.naturalHeight || 600, most = 900 / Math.max(iw, ih), k = src.startsWith("data:image/svg") ? most : Math.min(1, most);
    const [all, g] = canvasOf(iw * k, ih * k);
    g.drawImage(img, 0, 0, all.width, all.height);
    const px = g.getImageData(0, 0, all.width, all.height).data, b = logoBounds(px, all.width, all.height);
    const w = b.w * all.width, h = b.h * all.height, pad = logoPlate(px) === "fosca" ? Math.min(w, h) * 0.16 : 0;
    const [out, o] = canvasOf(w + pad * 2, h + pad * 2);
    if (pad) { o.fillStyle = "#17141f"; o.beginPath(); o.roundRect(0, 0, out.width, out.height, pad); o.fill(); }
    o.drawImage(all, b.x * all.width, b.y * all.height, w, h, pad, pad, w, h);
    return { png: out.toDataURL("image/png"), w: out.width, h: out.height };
  } catch { return null; } // no es pot llegir: el PDF surt sense logo
}

const fontOf = (size: number, bold: boolean) => `${bold ? 700 : 400} ${size}px Helvetica, Arial, sans-serif`;
const painter: TextPainter = {
  width(text, size, bold) { const [, g] = canvasOf(1, 1); g.font = fontOf(size, bold); return g.measureText(text).width; },
  paint(text, size, bold, color) {
    const w = painter.width(text, size, bold), h = size * 1.4, k = 4, [c, g] = canvasOf(w * k, h * k);
    g.scale(k, k); g.font = fontOf(size, bold); g.fillStyle = color; g.fillText(text, 0, h - size * 0.3);
    return { png: c.toDataURL("image/png"), w, h };
  },
};

// La setlist en PDF: es veuen els fulls A4 tal com sortiran, i d'aquí es baixa o s'imprimeix.
export default function SetlistPdfView({ data, logo }: { data: SetlistPdfData; logo: string }) {
  const [url, setUrl] = useState("");
  const [sheets, setSheets] = useState<string[]>([]);
  const [bad, setBad] = useState(false);
  const [round, setRound] = useState(0);
  const first = useRef(data);
  useEffect(() => {
    let here = true, link = "";
    (async () => {
      const { bytes } = await setlistPdf(first.current, await logoPicture(logo), painter);
      if (!here) return;
      link = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      setUrl(link);
      const pdf = await openPdf(bytes.slice()), seen: string[] = [];
      try {
        for (let p = 0; here && p < pdf.pages.length; p++) {
          const [c] = canvasOf(1654, 2339); // un A4 a 200 punts per polzada
          await pdf.paint(p, c);
          seen.push(c.toDataURL("image/png"));
          c.width = c.height = 0;
          if (here) setSheets([...seen]);
        }
      } finally { pdf.close(); }
    })().catch(() => { if (here) setBad(true); });
    return () => { here = false; if (link) URL.revokeObjectURL(link); };
  }, [logo, round]);

  const again = () => { setBad(false); setSheets([]); setUrl(""); setRound(round + 1); };
  return (
    <div className="a4-screen me">
      <header className="a4-top no-print">
        <div><h1>{data.name}</h1><p>{data.bandName}</p></div>
        <button type="button" className="me-btn soft" aria-label="Imprimeix" title="Imprimeix" disabled={!sheets.length} onClick={() => window.print()}><Icon name="printer" size={18} /><span>Imprimeix</span></button>
        {url ? <a className="me-btn main" aria-label="Descarrega el PDF" title="Descarrega el PDF" href={url} download={`${data.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Setlist"}.pdf`}><Icon name="download" size={18} /><span>Descarrega</span></a>
          : <button type="button" className="me-btn main" aria-label="Descarrega el PDF" disabled><Icon name="download" size={18} /><span>Descarrega</span></button>}
      </header>
      <main className="a4-sheets">
        {sheets.map((s, i) => <img key={i} src={s} alt={`Full ${i + 1} de la setlist: ${data.songs.map((x) => x.title).join(", ")}`} />)}
        {!sheets.length && !bad && <div className="a4-blank" role="status" aria-label="Preparant el PDF"><i className="me-spin" /></div>}
        {bad && <p className="me-empty"><Icon name="alert" size={28} />{url ? "No es pot ensenyar aquí, però el pots descarregar" : "No s'ha pogut fer el PDF"}<button type="button" className="me-btn soft" onClick={again}>Torna-ho a provar</button></p>}
      </main>
    </div>
  );
}
