import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { formatTotalDuration, songDurationSecs } from "@/lib/material-types";

// El PDF d'una setlist, en fulls A4: el logo i el nom a dalt i les cançons tan grosses com hi
// càpiguen, per llegir-les des de terra o des de l'atril.

export type SetlistPdfData = { name: string; bandName: string; color: string; songs: { title: string; duration: string; notes: string }[] };
type Picture = { png: string | Uint8Array; w: number; h: number };
// Els tipus de lletra del PDF no porten emojis ni altres alfabets: aquestes línies es dibuixen a part.
export type TextPainter = { width: (text: string, size: number, bold: boolean) => number; paint: (text: string, size: number, bold: boolean, color: string) => Picture };

const W = 595.28, H = 841.89, M = 42, FOOT = 34; // punts
const BIG = 25, SMALL = 13; // la lletra dels títols
const INK: Hue = [0.09, 0.08, 0.13], GREY: Hue = [0.42, 0.4, 0.49], HAIR: Hue = [0.89, 0.88, 0.92];
type Hue = [number, number, number];

/** El color del grup, prou fosc per llegir-se sobre paper blanc. */
export function inkOf(hex: string): Hue {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || "") || /^#?([0-9a-f]{6})/i.exec("8b7bff")!;
  let c = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255) as Hue;
  const lum = (x: Hue) => { const [r, g, b] = x.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  while (1.05 / (lum(c) + 0.05) < 4.5) c = c.map((v) => v * 0.94) as Hue;
  return c;
}

/** Quines files van a cada full, amb les alçades que fan i l'espai del primer full i dels altres. */
export function sheetsOf(heights: number[], first: number, rest: number): number[][] {
  const out: number[][] = [[]];
  let left = first;
  heights.forEach((h, i) => {
    if (h > left && out[out.length - 1].length) { out.push([]); left = rest; }
    out[out.length - 1].push(i);
    left -= h;
  });
  return out;
}

export async function setlistPdf({ name, bandName, color, songs }: SetlistPdfData, logo?: Picture | null, painter?: TextPainter): Promise<{ bytes: Uint8Array; sheets: number }> {
  const doc = await PDFDocument.create();
  const plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const known = new Set(bold.getCharacterSet());
  const clean = (s: string) => (s || "").normalize("NFC").replace(/\s+/g, " ").trim();
  const writes = (s: string) => [...s].every((ch) => known.has(ch.codePointAt(0)!));
  const strip = (s: string) => [...s].filter((ch) => known.has(ch.codePointAt(0)!)).join("");
  const width = (s: string, size: number, f: PDFFont) => (writes(s) ? f.widthOfTextAtSize(s, size) : painter ? painter.width(s, size, f === bold) : f.widthOfTextAtSize(strip(s), size));
  const wrap = (s: string, size: number, f: PDFFont, max: number) => {
    const lines: string[] = [];
    let line = "";
    for (let word of clean(s).split(" ").filter(Boolean)) {
      if (line && width(`${line} ${word}`, size, f) <= max) { line += ` ${word}`; continue; }
      if (line) lines.push(line);
      while (width(word, size, f) > max && [...word].length > 1) { // una paraula que sola no hi cap
        const all = [...word];
        let n = all.length - 1;
        while (n > 1 && width(all.slice(0, n).join(""), size, f) > max) n--;
        lines.push(all.slice(0, n).join(""));
        word = all.slice(n).join("");
      }
      line = word;
    }
    return line ? lines.concat(line) : lines;
  };
  const tone = (c: Hue): RGB => rgb(c[0], c[1], c[2]);
  const write = async (page: PDFPage, s: string, x: number, y: number, size: number, f: PDFFont, c: Hue) => {
    if (writes(s) || !painter) { page.drawText(strip(s), { x, y, size, font: f, color: tone(c) }); return; }
    const p = painter.paint(s, size, f === bold, `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`);
    page.drawImage(await doc.embedPng(p.png), { x, y: y - size * 0.3, width: p.w, height: p.h });
  };

  const accent = inkOf(color), rows = songs.map((s) => ({ title: clean(s.title), notes: clean(s.notes), duration: clean(s.duration) })).filter((s) => s.title);
  const total = songs.reduce((n, s) => n + songDurationSecs(s.duration), 0);
  const sum = `${rows.length} ${rows.length === 1 ? "cançó" : "cançons"}${total ? `  ·  ${formatTotalDuration(total)}` : ""}`;

  // ---- La capçalera: el logo, sencer i amb la seva proporció, i al costat el nom.
  const pic = logo && logo.w > 0 && logo.h > 0 ? await doc.embedPng(logo.png) : null;
  const k = logo ? Math.min(170 / logo.w, 84 / logo.h) : 0, lw = pic ? logo!.w * k : 0, lh = pic ? logo!.h * k : 0;
  const tx = M + (pic ? lw + 20 : 0), tw = W - M - tx;
  let head = 30;
  while (head > 18 && wrap(name, head, bold, tw).length > 2) head -= 1;
  const names = wrap(name, head, bold, tw), bands = wrap(bandName, 11.5, bold, tw);
  const textH = bands.length * 15 + names.length * head * 1.14 + 20, headH = Math.max(lh, textH);
  const top = H - M - headH - 18; // la ratlla de sota la capçalera
  const first = top - 8 - M - FOOT + 8, rest = H - M * 2 - 26 - FOOT + 8;

  // ---- La lletra: tants pocs fulls com es pugui i, dins d'aquests, tan grossa com hi càpiga.
  const plan = (size: number) => {
    const nw = bold.widthOfTextAtSize(String(rows.length), size) + size * 0.75, small = Math.max(9.5, size * 0.6);
    const dw = Math.max(0, ...rows.map((r) => (r.duration ? width(r.duration, small + 1, plain) + 14 : 0)));
    const laid = rows.map((r) => {
      const lines = wrap(r.title, size, bold, W - M * 2 - nw - dw), notes = wrap(r.notes, small, plain, W - M * 2 - nw - dw);
      return { ...r, lines, more: notes, h: lines.length * size * 1.18 + (notes.length ? notes.length * small * 1.3 + 1 : 0) + size * 0.66 };
    });
    return { size, small, nw, laid, sheets: sheetsOf(laid.map((r) => r.h), first, rest) };
  };
  let best = plan(SMALL);
  for (let size = BIG; size > SMALL; size -= 0.5) {
    const p = plan(size);
    if (p.sheets.length <= best.sheets.length) { best = p; break; }
  }

  for (const [n, sheet] of best.sheets.entries()) {
    const page = doc.addPage([W, H]);
    let y: number;
    if (!n) {
      const mid = H - M - headH / 2;
      if (pic) page.drawImage(pic, { x: M, y: mid - lh / 2, width: lw, height: lh });
      let t = mid + textH / 2;
      for (const l of bands) { t -= 15; await write(page, l, tx, t + 3, 11.5, bold, accent); }
      for (const l of names) { t -= head * 1.14; await write(page, l, tx, t + head * 0.24, head, bold, INK); }
      page.drawText(sum, { x: tx, y: t - 15, size: 11.5, font: plain, color: tone(GREY) });
      page.drawRectangle({ x: M, y: top, width: W - M * 2, height: 2.5, color: tone(accent) });
      y = top - 8;
    } else {
      const line = clean(`${name} · ${bandName}`), size = Math.min(10.5, (10.5 * (W - M * 2)) / width(line, 10.5, bold));
      await write(page, line, M, H - M - 9, size, bold, GREY);
      page.drawRectangle({ x: M, y: H - M - 20, width: W - M * 2, height: 1.2, color: tone(accent) });
      y = H - M - 26;
    }
    for (const [at, i] of sheet.entries()) {
      const r = best.laid[i], { size, small, nw } = best;
      if (at) page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: tone(HAIR) });
      let line = y - size * 0.33 - size * 0.88;
      const num = String(i + 1);
      page.drawText(num, { x: M + nw - size * 0.75 - bold.widthOfTextAtSize(num, size), y: line, size, font: bold, color: tone(accent) });
      if (r.duration) await write(page, r.duration, W - M - width(r.duration, small + 1, plain), line, small + 1, plain, GREY);
      for (const l of r.lines) { await write(page, l, M + nw, line, size, bold, INK); line -= size * 1.18; }
      line += size * 1.18 - size * 0.3 - small;
      for (const l of r.more) { await write(page, l, M + nw, line, small, plain, GREY); line -= small * 1.3; }
      y -= r.h;
    }
    page.drawText("Generat amb Escenari", { x: M, y: M - 12, size: 8.5, font: plain, color: tone(GREY) });
    if (best.sheets.length > 1) {
      const of = `${n + 1} / ${best.sheets.length}`;
      page.drawText(of, { x: W - M - plain.widthOfTextAtSize(of, 8.5), y: M - 12, size: 8.5, font: plain, color: tone(GREY) });
    }
  }
  doc.setTitle(strip(clean(`${name} · ${bandName}`)));
  return { bytes: await doc.save(), sheets: best.sheets.length };
}
