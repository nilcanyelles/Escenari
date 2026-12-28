// Les partitures obertes: es baixen senceres, es guarden a la memòria mentre dura la
// setlist i es dibuixen a la mida que toca. Una foto fa de document d'una sola pàgina.
// De cada pàgina se'n busquen els pentagrames (score-lines.ts).
import type { PDFDocumentProxy, PDFPageProxy, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import { findLines } from "@/lib/score-lines";
import type { ScorePageSize } from "@/lib/score-layout";

export type ScoreFile = { url: string; photo: boolean };
export type ScoreDoc = {
  url: string;
  pages: ScorePageSize[];
  // Avisa quan s'han trobat els pentagrames de més pàgines.
  listeners: Set<() => void>;
  paint: (p: number, canvas: HTMLCanvasElement) => Promise<unknown>;
  close: () => void;
};
type GetToken = () => Promise<string | null>;

const KEEP = 6; // partitures obertes alhora
const LOOK = 1400; // la mida per buscar-hi els pentagrames
const MOST = 12e6; // el màxim de punts d'un dibuix: una tauleta no en pot fer més
type Entry = { doc?: ScoreDoc; wait: Promise<ScoreDoc>; closed?: boolean };
const docs = new Map<string, Entry>();

function blank(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

let sharedWorker: PDFWorker | null = null;
export async function openPdf(data: Uint8Array): Promise<Omit<ScoreDoc, "url" | "listeners">> {
  // Compilació "legacy" (no la moderna, ESM pur): el worker modern s'arrenca com a mòdul ES
  // i en tauletes i Safaris més vells això falla en silenci. El fitxer del worker es serveix
  // tal qual des de /public: el bundler no sempre en resol bé l'adreça.
  const lib = await import("pdfjs-dist/legacy/build/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  if (!sharedWorker || sharedWorker.destroyed) sharedWorker = new lib.PDFWorker();
  const pdf: PDFDocumentProxy = await lib.getDocument({ data, worker: sharedWorker }).promise;
  const pages: PDFPageProxy[] = [];
  for (let n = 1; n <= pdf.numPages; n++) pages.push(await pdf.getPage(n));
  return {
    pages: pages.map((p) => { const v = p.getViewport({ scale: 1 }); return { w: v.width, h: v.height, lines: null }; }),
    paint: (p, canvas) => pages[p].render({ canvas, viewport: pages[p].getViewport({ scale: canvas.width / pages[p].getViewport({ scale: 1 }).width }) }).promise,
    close: () => { pdf.loadingTask.destroy().catch(() => { /* ja tancat */ }); },
  };
}
async function openPhoto(blob: Blob): Promise<Omit<ScoreDoc, "url" | "listeners">> {
  const src = URL.createObjectURL(blob), img = new Image();
  img.src = src;
  try { await img.decode(); } catch (e) { URL.revokeObjectURL(src); throw e; }
  return {
    pages: [{ w: img.naturalWidth, h: img.naturalHeight, lines: null }],
    paint: async (_, canvas) => { const x = canvas.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, canvas.width, canvas.height); },
    close: () => URL.revokeObjectURL(src),
  };
}

async function look(doc: ScoreDoc, p: number, photo: boolean) {
  if (doc.pages[p].lines) return;
  const { w, h } = doc.pages[p], k = LOOK / Math.max(w, h), c = blank(w * k, h * k);
  let lines: ScorePageSize["lines"] = [];
  try {
    const x = c.getContext("2d", { willReadFrequently: true })!;
    await doc.paint(p, c);
    lines = findLines(x.getImageData(0, 0, c.width, c.height), photo);
  } catch (e) { console.error("No s'han pogut buscar els pentagrames", e); }
  c.width = c.height = 0; // torna la memòria de seguida
  doc.pages = doc.pages.map((q, i) => (i === p ? { ...q, lines } : q));
}

// Els fitxers baixats, sencers. Es guarden mentre dura la setlist: en passar de cançó, la
// partitura ja hi és encara que s'hagi perdut la cobertura.
const files = new Map<string, Promise<Blob>>();
const ROOM = 160e6;
let held = 0, full = false;
export function fetchScore(url: string, getToken: GetToken): Promise<Blob> {
  const had = files.get(url);
  if (had) return had;
  const wait = (async () => {
    // Amb un permís fresc, no només amb la galeta: si la pestanya ha estat en segon pla una
    // estona, pot haver caducat. I sencera d'un sol cop: el Safari s'encalla si es demana a trossos.
    const token = await getToken().catch(() => null);
    const res = await fetch(url, token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
    if (!res.ok) throw new Error(`La partitura no s'ha pogut baixar (${res.status})`);
    return res.blob();
  })();
  files.set(url, wait);
  const drop = () => { if (files.get(url) === wait) files.delete(url); };
  wait.then((b) => { if (files.get(url) !== wait) return; held += b.size; if (held > ROOM) { held -= b.size; drop(); full = true; } }, drop);
  return wait;
}
// Baixar-ne una que encara no toca. Quan ja n'hi ha prou de guardades, no en baixa més.
export async function fetchAhead(url: string, getToken: GetToken): Promise<void> {
  if (!full) await fetchScore(url, getToken).catch(() => null);
}

// Obre una partitura. Si ja és oberta, la mateixa. Se sap on són els pentagrames de la
// primera pàgina i de l'última abans de tornar-la; els altres arriben després.
export function openScore({ url, photo }: ScoreFile, getToken: GetToken): Promise<ScoreDoc> {
  const had = docs.get(url);
  if (had) { docs.delete(url); docs.set(url, had); return had.wait; }
  const entry = {} as Entry;
  const wait = entry.wait = (async () => {
    const file = await fetchScore(url, getToken), open = photo ? await openPhoto(file) : await openPdf(new Uint8Array(await file.arrayBuffer()));
    const doc: ScoreDoc = { ...open, url, listeners: new Set() };
    await look(doc, 0, photo);
    await look(doc, doc.pages.length - 1, photo);
    if (entry.closed) doc.close(); else entry.doc = doc;
    (async () => {
      for (let p = 1; p < doc.pages.length - 1 && !entry.closed; p++) { await look(doc, p, photo); doc.listeners.forEach((tell) => tell()); }
    })();
    return doc;
  })();
  docs.set(url, entry);
  wait.catch(() => { if (docs.get(url) === entry) docs.delete(url); });
  for (const [old, e] of docs) { if (docs.size <= KEEP) break; docs.delete(old); close(e); }
  return wait;
}
// La que ja és a punt. Compta com a acabada d'obrir: la que es veu no s'ha de descartar mai.
export function openedScore(url: string): ScoreDoc | null {
  const had = docs.get(url);
  if (!had?.doc) return null;
  docs.delete(url); docs.set(url, had);
  return had.doc;
}
function close(e: Entry) { e.closed = true; e.doc?.close(); }
export function closeScores() {
  docs.forEach(close); docs.clear(); files.clear(); held = 0; full = false;
  drawings.forEach((c) => { c.width = c.height = 0; }); drawings.clear();
}

// ---- Els dibuixos ----
const drawings = new Map<string, HTMLCanvasElement>(), drawing = new Map<string, Promise<HTMLCanvasElement>>();
// L'amplada en punts de pantalla, sense passar del que l'aparell pot dibuixar.
export function pixelsFor(width: number, height: number): number {
  const w = width * Math.min(3, window.devicePixelRatio || 1), h = (w * height) / width;
  return Math.round(w * Math.min(1, Math.sqrt(MOST / (w * h))));
}
const nameOf = (doc: ScoreDoc, p: number, px: number) => `${doc.url}|${p}|${px}`;
export const drawnPage = (doc: ScoreDoc, p: number, px: number) => drawings.get(nameOf(doc, p, px)) || null;
export function drawPage(doc: ScoreDoc, p: number, px: number): Promise<HTMLCanvasElement> {
  const name = nameOf(doc, p, px), done = drawings.get(name), going = drawing.get(name);
  if (done) { drawings.delete(name); drawings.set(name, done); return Promise.resolve(done); }
  if (going) return going;
  const c = blank(px, (px * doc.pages[p].h) / doc.pages[p].w);
  const work = doc.paint(p, c).then(() => {
    drawings.set(name, c);
    let total = 0;
    drawings.forEach((d) => { total += d.width * d.height; });
    for (const [old, d] of drawings) {
      if (total <= MOST * 3.5 && drawings.size <= 14) break;
      if (d === c || d.isConnected) continue;
      total -= d.width * d.height; drawings.delete(old); d.width = d.height = 0;
    }
    return c;
  }).finally(() => { drawing.delete(name); });
  drawing.set(name, work);
  return work;
}
