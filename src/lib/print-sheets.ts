import { PDFDocument, rgb, degrees } from "pdf-lib";

// A4 = 595.28 x 841.89pt. L'A5 i l'A6 no s'imprimeixen en paper propi: van uns quants per full
// d'A4 (el que la impressora té), amb el full posat perquè cada partitura es llegeixi dreta. Si
// són verticals: A5 -> full apaisat, 2 columnes; A6 -> full vertical, 2x2. Si totes són
// horitzontals: A5 -> full vertical, una sobre l'altra; A6 -> full apaisat, 2x2.
export type PaperSize = "A4" | "A5" | "A6";
type Layout = { sheetW: number; sheetH: number; cols: number; rows: number };
const A4 = { w: 595.28, h: 841.89 };
export function layoutFor(size: "A5" | "A6", lying: boolean): Layout {
  if (size === "A5") return lying ? { sheetW: A4.w, sheetH: A4.h, cols: 1, rows: 2 } : { sheetW: A4.h, sheetH: A4.w, cols: 2, rows: 1 };
  return lying ? { sheetW: A4.h, sheetH: A4.w, cols: 2, rows: 2 } : { sheetW: A4.w, sheetH: A4.h, cols: 2, rows: 2 };
}
const GAP = 12; // marge entre cel·les i vora del full (pt) — aquí viuen les línies de tall.
const MARK_LEN = 9; // llargada de cada traç de tall, sempre més curt que GAP.

type Turn = 0 | 90 | 180 | 270; // en el sentit de les agulles del rellotge
type Sized = { width: number; height: number };
const upright = (p: Sized, turn: Turn): [number, number] => (turn % 180 ? [p.height, p.width] : [p.width, p.height]);

/** Si totes les partitures són horitzontals (tal com es veuen, comptant el gir que ja portin). */
export const allLying = (pages: { page: Sized; turn: Turn }[]) => pages.length > 0 && pages.every(({ page, turn }) => { const [w, h] = upright(page, turn); return w > h; });

// Dibuixa una pàgina incrustada dins d'una cel·la, girant-la 90° si no va en el mateix sentit que
// la cel·la, perquè n'ocupi el màxim possible — tot en una sola crida de drawPage, en comptes
// d'incrustar-la dues vegades (un cop per redreçar-la i un altre per encaixar-la): fer-ho en dos
// passos creava un PDF amb un XObject dins d'un altre XObject que alguns lectors de PDF no sabien
// representar (sortien les pàgines en blanc, encara que el fitxer no estigués corromput).
function drawFitted(
  cell: { x: number; y: number; w: number; h: number },
  ep: Sized, turn: Turn,
  draw: (opts: { x: number; y: number; xScale: number; yScale: number; rotate?: ReturnType<typeof degrees> }) => void
) {
  const [w, h] = upright(ep, turn);
  if (w > h !== cell.w > cell.h && w !== h) turn = ((turn + 270) % 360) as Turn;
  const [effW, effH] = upright(ep, turn), scale = Math.min(cell.w / effW, cell.h / effH);
  const vw = effW * scale, vh = effH * scale, x = cell.x + (cell.w - vw) / 2, y = cell.y + (cell.h - vh) / 2;
  // pdf-lib gira al revés de les agulles i al voltant de (x, y), que cau a una cantonada diferent segons el gir.
  draw({
    x: turn === 270 || turn === 180 ? x + vw : x, y: turn === 90 || turn === 180 ? y + vh : y,
    xScale: scale, yScale: scale, rotate: turn ? degrees(360 - turn) : undefined,
  });
}

// Fusiona totes les pàgines (una per partitura) en l'aparença final triada:
// A4 és 1 pàgina per full, de la mateixa mida que la partitura un cop
// redreçada (sense requadre fix ni marges — ocupa tota la pàgina); els fulls són verticals, i
// horitzontals només si totes les partitures ho són; A5/A6
// imposen N còpies reduïdes per full A4 fix, amb línies de tall curtes
// només al marge entre cel·les — mai travessant el full pel mig. Un sol
// pas d'incrustació (embedPdf) sobre el document ja fusionat, cap
// document intermedi — incrustar-lo dues vegades (un cop per redreçar-lo i
// un altre per imposar-lo) encadenava un XObject dins d'un altre que
// alguns lectors de PDF no sabien representar (pàgines en blanc).
export async function sheetsPdf(srcDoc: PDFDocument, srcPageCount: number, paperSize: PaperSize): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  // embedPdf() només incorpora la pàgina 0 si no se li donen índexs
  // explícits — cal passar-los tots o es perden totes les partitures
  // menys la primera.
  const embedded = await out.embedPdf(srcDoc, Array.from({ length: srcPageCount }, (_, i) => i));

  const turns = embedded.map((_, i) => (((srcDoc.getPage(i).getRotation().angle % 360) + 360) % 360) as Turn);
  const lying = allLying(embedded.map((page, i) => ({ page, turn: turns[i] })));

  if (paperSize === "A4") {
    for (const [i, ep] of embedded.entries()) {
      const [short, long] = [Math.min(ep.width, ep.height), Math.max(ep.width, ep.height)], [w, h] = lying ? [long, short] : [short, long];
      const page = out.addPage([w, h]);
      drawFitted({ x: 0, y: 0, w, h }, ep, turns[i], (opts) => page.drawPage(ep, opts));
    }
    return out.save();
  }

  const layout = layoutFor(paperSize, lying);
  const perSheet = layout.cols * layout.rows;
  const cellW = (layout.sheetW - GAP * (layout.cols + 1)) / layout.cols;
  const cellH = (layout.sheetH - GAP * (layout.rows + 1)) / layout.rows;

  for (let s = 0; s < embedded.length; s += perSheet) {
    const sheet = out.addPage([layout.sheetW, layout.sheetH]);
    for (let i = 0; i < perSheet && s + i < embedded.length; i++) {
      const col = i % layout.cols, row = Math.floor(i / layout.cols);
      const cellX = GAP + col * (cellW + GAP);
      const cellY = layout.sheetH - GAP - (row + 1) * cellH - row * GAP;
      const ep = embedded[s + i];
      drawFitted({ x: cellX, y: cellY, w: cellW, h: cellH }, ep, turns[s + i], (opts) => sheet.drawPage(ep, opts));
    }
    // Línies de tall verticals (entre columnes): un traç curt a dalt i un a
    // baix del full, mai pel mig — just al gruix del marge entre cel·les.
    for (let col = 1; col < layout.cols; col++) {
      const xCut = GAP + col * cellW + (col - 0.5) * GAP;
      sheet.drawLine({ start: { x: xCut, y: layout.sheetH }, end: { x: xCut, y: layout.sheetH - MARK_LEN }, thickness: 0.75, color: rgb(0, 0, 0) });
      sheet.drawLine({ start: { x: xCut, y: 0 }, end: { x: xCut, y: MARK_LEN }, thickness: 0.75, color: rgb(0, 0, 0) });
    }
    // Línies de tall horitzontals (entre files): un traç curt a cada vora
    // lateral, alineat amb el tall — igual, mai creuant el full sencer.
    for (let row = 1; row < layout.rows; row++) {
      const yCut = layout.sheetH - (GAP + row * cellH + (row - 0.5) * GAP);
      sheet.drawLine({ start: { x: 0, y: yCut }, end: { x: MARK_LEN, y: yCut }, thickness: 0.75, color: rgb(0, 0, 0) });
      sheet.drawLine({ start: { x: layout.sheetW, y: yCut }, end: { x: layout.sheetW - MARK_LEN, y: yCut }, thickness: 0.75, color: rgb(0, 0, 0) });
    }
    // Creueta al mig de cada cruïlla (p. ex. DIN A6, on les 4 cel·les es
    // toquen): just al forat del marge entre cel·les, mai sobre cap
    // partitura — ajuda a encertar el punt exacte on s'han de trobar els
    // dos talls.
    const CROSS_LEN = 3.5;
    for (let col = 1; col < layout.cols; col++) {
      const xCut = GAP + col * cellW + (col - 0.5) * GAP;
      for (let row = 1; row < layout.rows; row++) {
        const yCut = layout.sheetH - (GAP + row * cellH + (row - 0.5) * GAP);
        sheet.drawLine({ start: { x: xCut - CROSS_LEN, y: yCut }, end: { x: xCut + CROSS_LEN, y: yCut }, thickness: 0.75, color: rgb(0, 0, 0) });
        sheet.drawLine({ start: { x: xCut, y: yCut - CROSS_LEN }, end: { x: xCut, y: yCut + CROSS_LEN }, thickness: 0.75, color: rgb(0, 0, 0) });
      }
    }
  }
  return out.save();
}
