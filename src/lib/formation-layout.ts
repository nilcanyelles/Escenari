import type { FormationSlot } from "./types";

// On es posa cadascú a l'escenari d'una formació. Hi ha dues maneres: en files
// (cada plaça porta la seva fila i com de corbada és; la posició surt d'aquí) o
// lliure (la x i la y que s'hagin triat). La x i la y es desen sempre, també en
// files: són les que fan servir els llocs que no en saben res, de files.

export type StageItem = { id: string; instrument: string };
// La fila 0 és la de davant. bend: 0 = recta, 1 = ben corbada.
export type StageRow = { bend: number; items: StageItem[] };
export type StageBox = { w: number; h: number };
type Point = { x: number; y: number };
export type StageLayout = { at: Record<string, Point & { row: number }>; rows: { half: number; reach: number; y: (x: number) => number }[]; size: number };

export const MAX_ROWS = 6;
export const START_BEND = 0.5;
// L'escenari en petit, com es veu a Equip: amb aquestes mides es desen les posicions.
export const SMALL_STAGE: StageBox = { w: 600, h: 400 };
const WIDTH = 80, DEPTH = 32, MIDDLE = 48, MIN = 20;

const round = (n: number) => Math.round(n * 10) / 10;
const biggest = (box: StageBox) => 37 + box.w * 0.022;
// La separació còmoda entre dos músics, en píxels.
const roomyPx = (box: StageBox) => 40 + box.w * 0.058;

// Cada fila és un arc: el centre va enrere i les puntes cap al públic.
export function layRows(rows: StageRow[], box: StageBox): StageLayout {
  const n = rows.length, span = Math.min(46, 32 * (n - 1)), roomy = (roomyPx(box) / box.w) * 100;
  const at: StageLayout["at"] = {}, out: StageLayout["rows"] = [], gaps: number[] = [];
  rows.forEach((r, row) => {
    const k = r.items.length, gap = k > 1 ? Math.min(roomy, WIDTH / (k - 1)) : 0, half = (gap * (k - 1)) / 2;
    const base = n === 1 ? 50 : MIDDLE + span / 2 - (span * row) / (n - 1);
    // Les files curtes també es corben de manera que es noti.
    const wide = 23 + 0.45 * Math.max(half, 8), end = half / wide;
    const y = (x: number) => base + DEPTH * r.bend * (((x - 50) / wide) ** 2 - (end * end) / 2);
    r.items.forEach((it, i) => { const x = 50 - half + gap * i; at[it.id] = { x, y: y(x), row }; });
    if (gap) gaps.push((gap / 100) * box.w);
    out.push({ half, reach: Math.min(47, Math.max(half, 6) + 7.5), y });
  });
  const deep = n > 1 ? (span / (n - 1) / 100) * box.h : Infinity;
  return { at, rows: out, size: Math.round(Math.max(MIN, Math.min(biggest(box), Math.min(...gaps, Infinity) * 0.92, deep * 0.72))) };
}

// Les files d'una formació desada, o null si està col·locada lliurement.
export function rowsOf(slots: FormationSlot[]): StageRow[] | null {
  if (!slots.length || !slots.every((s) => Number.isInteger(s.row) && s.row! >= 0)) return null;
  const rows = new Map<number, FormationSlot[]>();
  slots.forEach((s) => rows.set(s.row!, [...(rows.get(s.row!) || []), s]));
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, list]) => ({
    bend: Math.min(1, Math.max(0, Number(list[0].bend) || 0)),
    items: [...list].sort((a, b) => a.x - b.x).map(({ id, instrument }) => ({ id, instrument })),
  }));
}

export function slotsFromRows(rows: StageRow[]): FormationSlot[] {
  const full = rows.filter((r) => r.items.length), { at } = layRows(full, SMALL_STAGE);
  return full.flatMap((r, row) => r.items.map((it) => ({ ...it, x: round(at[it.id].x), y: round(at[it.id].y), row, bend: Math.round(r.bend * 100) / 100 })));
}

// D'una col·locació lliure a files: els que són a la mateixa alçada, junts.
export function guessRows(slots: FormationSlot[]): StageRow[] {
  const list = [...slots].sort((a, b) => b.y - a.y), cuts: { i: number; by: number }[] = [];
  list.forEach((s, i) => { if (i && list[i - 1].y - s.y > 9) cuts.push({ i, by: list[i - 1].y - s.y }); });
  const at = cuts.sort((a, b) => b.by - a.by).slice(0, MAX_ROWS - 1).map((c) => c.i).sort((a, b) => a - b);
  return [0, ...at].map((from, k, all) => ({
    bend: 0,
    items: list.slice(from, all[k + 1] ?? list.length).sort((a, b) => a.x - b.x).map(({ id, instrument }) => ({ id, instrument })),
  }));
}

// La fila que passa més a prop d'un punt (més enllà de les puntes, compta la punta).
export function nearestRow(lay: StageLayout, p: Point): number {
  const off = (r: StageLayout["rows"][number]) => Math.abs(r.y(Math.min(50 + r.reach, Math.max(50 - r.reach, p.x))) - p.y);
  let best = 0;
  lay.rows.forEach((r, i) => { if (off(r) < off(lay.rows[best])) best = i; });
  return best;
}

// Torna cadascú a la fila que li queda més a prop, mantenint-ne les corbes.
export function snapRows(rows: StageRow[], spots: Record<string, Point>, box: StageBox): StageRow[] {
  const lay = layRows(rows, box), out: StageRow[] = rows.map((r) => ({ bend: r.bend, items: [] }));
  rows.flatMap((r) => r.items).filter((i) => spots[i.id]).sort((a, b) => spots[a.id].x - spots[b.id].x).forEach((i) => out[nearestRow(lay, spots[i.id])].items.push(i));
  return out;
}

// Porta algú a un altre lloc: a la fila més propera, entre els que hi té al costat.
export function moveTo(rows: StageRow[], id: string, p: Point, box: StageBox): { rows: StageRow[]; row: number } {
  const item = rows.flatMap((r) => r.items).find((i) => i.id === id);
  if (!item) return { rows, row: 0 };
  const rest = rows.map((r) => ({ ...r, items: r.items.filter((i) => i.id !== id) })), lay = layRows(rest, box), row = nearestRow(lay, p);
  const before = rest[row].items.filter((i) => lay.at[i.id].x < p.x).length;
  rest[row] = { ...rest[row], items: [...rest[row].items.slice(0, before), item, ...rest[row].items.slice(before)] };
  return { rows: rest, row };
}

// Com de grans poden ser les icones sense tapar-se, en una col·locació lliure.
const nearest = (points: Point[], box: StageBox) => {
  let near = Infinity;
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => { near = Math.min(near, Math.hypot(((a.x - b.x) / 100) * box.w, ((a.y - b.y) / 100) * box.h)); }));
  return near;
};
export function freeSize(points: Point[], box: StageBox): number {
  return Math.round(Math.max(MIN, Math.min(biggest(box), nearest(points, box) * 0.92)));
}

// Una colla molt junta s'eixampla (tothom igual, sense canviar com estan posats)
// fins que els noms hi caben o fins a les vores de l'escenari.
export function spread<T extends Point>(points: T[], box: StageBox): Record<"x" | "y", number>[] {
  const near = nearest(points, box), want = Math.min(64, roomyPx(box)), k = near > 0 && near < want ? want / near : 1;
  const wider = (key: "x" | "y", from: number, to: number) => {
    const all = points.map((p) => p[key]), a = Math.min(...all), b = Math.max(...all), by = Math.max(1, Math.min(k, b > a ? (to - from) / (b - a) : k));
    if (by === 1) return all;
    const half = ((b - a) * by) / 2, mid = Math.min(to - half, Math.max(from + half, (a + b) / 2));
    return all.map((n) => mid + (n - (a + b) / 2) * by);
  };
  const xs = wider("x", 9, 91), ys = wider("y", 14, 80);
  return points.map((_, i) => ({ x: xs[i], y: ys[i] }));
}

// Una formació desada, a punt per pintar-la en un escenari d'aquestes mides.
export function layFormation(slots: FormationSlot[], box: StageBox): { at: Record<string, Point>; lines: string; size: number; widest: number; deep: number } {
  const rows = rowsOf(slots);
  if (!rows) {
    const spots = spread(slots, box);
    return { at: Object.fromEntries(slots.map((s, i) => [s.id, spots[i]])), lines: "", size: freeSize(spots, box), widest: 0, deep: 0 };
  }
  const lay = layRows(rows, box);
  return { at: lay.at, lines: lay.rows.map(arc).join(""), size: lay.size, widest: Math.max(...rows.map((r) => r.items.length)), deep: rows.length };
}

// La línia d'una fila, en un dibuix de 100 × 100.
export function arc(row: StageLayout["rows"][number]): string {
  const a = 50 - row.reach, y = row.y(a);
  return `M${round(a)} ${round(y)}Q50 ${round(2 * row.y(50) - y)} ${round(100 - a)} ${round(y)}`;
}

// Els noms, al primer lloc on no tapin ningú: a sota de la colla, a sota d'algun
// dels seus o, si es deixa, a sobre. Si enlloc no hi caben, no surten.
export type StageLabel = { key: string; text: string; x: number; y: number };
export function placeLabels(groups: { key: string; texts: string[]; at: Point[]; above?: boolean; always?: boolean }[], discs: Point[], size: number, box: StageBox, char = 6): StageLabel[] {
  const ux = 100 / box.w, uy = 100 / box.h, out: StageLabel[] = [], under = (size / 2 + 2) * uy, over = (size / 2 + 15) * uy;
  const busy = discs.map((p) => [p.x - size * 0.4 * ux, p.y - size * 0.44 * uy, p.x + size * 0.4 * ux, p.y + size * 0.44 * uy]);
  groups.forEach((g) => {
    if (!g.at.length) return;
    const mid = (k: "x" | "y") => g.at.reduce((n, p) => n + p[k], 0) / g.at.length, x = mid("x");
    const near = [...g.at].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    const tries: Point[] = [{ x, y: mid("y") + under }, ...near.map((p) => ({ x: p.x, y: p.y + under })), { x, y: Math.max(...g.at.map((p) => p.y)) + under }];
    if (g.above) tries.push(...near.map((p) => ({ x: p.x, y: p.y - over })));
    for (const text of g.texts) for (const t of tries) {
      const half = (text.length * char * ux) / 2, tx = Math.min(99 - half, Math.max(1 + half, t.x)), r = [tx - half, t.y, tx + half, t.y + 12 * uy];
      if (t.y < 0 || t.y > 95 || busy.some((k) => r[0] < k[2] && r[2] > k[0] && r[1] < k[3] && r[3] > k[1])) continue;
      busy.push(r);
      out.push({ key: g.key, text, x: tx, y: t.y });
      return;
    }
    if (g.always) out.push({ key: g.key, text: g.texts[g.texts.length - 1], x, y: mid("y") + under });
  });
  return out;
}
