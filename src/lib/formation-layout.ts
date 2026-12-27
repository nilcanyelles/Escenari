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
export function spread<T extends Point>(points: T[], box: StageBox, least = 1): Record<"x" | "y", number>[] {
  const near = nearest(points, box), want = Math.min(64, roomyPx(box)), k = Math.max(least, near > 0 && near < want ? want / near : 1);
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

// Numera les places repetides del mateix instrument ("Gralla dolça 1", "Gralla
// dolça 2") i deixa sense número les úniques.
export function slotLabel(slots: { id: string; instrument: string }[], slot: { id: string; instrument: string }): string {
  const same = slots.filter((s) => s.instrument.toLowerCase() === slot.instrument.toLowerCase());
  return same.length > 1 ? `${slot.instrument} ${same.findIndex((s) => s.id === slot.id) + 1}` : slot.instrument;
}

// La convocatòria: a sota de cada icona, l'instrument i, a sota, qui hi toca. Els
// noms hi van sempre sencers: cada fila es reparteix segons el que ocupa cadascun;
// si no hi caben, l'instrument es parteix entre paraules (el número no se'n separa
// mai) i, si tampoc, l'escenari s'eixampla.
export type StageTag = { what: string; name: string };
export type TaggedStage = { at: Record<string, Point>; lines: string; size: number; deep: number; tags: Record<string, { lines: string[]; name: string; shift: number }>; need: StageBox };
// L'amplada aproximada d'un text, i l'alçada d'una línia i l'aire entre dues etiquetes.
const letter = (c: string) => (/[iljíìïI.,'’· ]/.test(c) ? 0.28 : /[ftr-]/.test(c) ? 0.38 : /[mwMW]/.test(c) ? 0.86 : /[A-ZÀ-Ý]/.test(c) ? 0.68 : /\d/.test(c) ? 0.62 : 0.58);
const long = (text: string, px: number) => [...text].reduce((n, c) => n + letter(c), 0) * px;
const wide = (text: string) => long(text, 10.7), called = (text: string) => long(text, 11.7), LINE = 13, APART = 6;
const words = (text: string) => text.trim().split(/\s+(?!\d+$)/);
const least = (t: StageTag) => Math.max(called(t.name), ...words(t.what).map(wide));
export function wrapTag(text: string, width: number): string[] {
  return words(text).reduce<string[]>((out, w) => {
    const last = out[out.length - 1];
    return last !== undefined && wide(`${last} ${w}`) <= width ? [...out.slice(0, -1), `${last} ${w}`] : [...out, w];
  }, []);
}

// base és el lloc que hi ha a la pantalla; box, l'escenari tal com és ara; need, el
// que ha de fer com a mínim perquè res no tapi res.
export function layTags(slots: FormationSlot[], tags: Record<string, StageTag>, box: StageBox, base: StageBox): TaggedStage {
  const rows = rowsOf(slots), min = (id: string) => least(tags[id]);
  // La placa d'un: les línies que hi caben, i què ocupa.
  const plate = (id: string, width: number) => {
    const lines = wrapTag(tags[id].what, Math.max(min(id), width));
    return { lines, w: Math.max(called(tags[id].name), ...lines.map(wide)), h: (lines.length + 1) * LINE + 3 };
  };
  // Fins on pot arribar una placa sense tocar les del costat (dx: on són, en píxels).
  const roomFor = (sides: { id: string; dx: number }[]) => Math.min(110, ...sides.map((o) => 2 * o.dx - 2 * APART + 2 - Math.max(min(o.id), o.dx - APART)));
  const shiftIn = (x: number, w: number) => (w + 6 > box.w ? 0 : Math.round(Math.min(box.w - w / 2 - 3, Math.max(w / 2 + 3, x)) - x));
  const at: TaggedStage["at"] = {}, out: TaggedStage["tags"] = {};

  if (!rows) {
    // Col·locació lliure: la colla s'eixampla fins que hi caben; si no n'hi ha prou, creix l'escenari.
    const big = biggest(base), high = (id: string) => big + plate(id, 80).h + 4;
    const clashes = (points: Point[], b: StageBox) => slots.flatMap((s, i) => slots.flatMap((o, j) => {
      const dy = ((points[j].y - points[i].y) / 100) * b.h, dx = (Math.abs(points[j].x - points[i].x) / 100) * b.w, broad = Math.max((min(s.id) + min(o.id)) / 2 + APART, (min(s.id) + big) / 2);
      return i === j || dy < 0 || (dy === 0 && j < i) || dy >= high(s.id) || dx >= broad ? [] : [{ x: dx ? broad / dx : Infinity, y: dy ? high(s.id) / dy : Infinity }];
    }));
    const place = (b: StageBox) => spread(slots, b, Math.min(6, Math.max(1, ...clashes(slots, b).map((c) => Math.min(c.x, c.y)))));
    const need = { w: 0, h: 0 };
    clashes(place(base), base).forEach((c) => { if (c.y < c.x) need.h = Math.max(need.h, Math.min(700, Math.ceil(base.h * c.y))); else need.w = Math.max(need.w, Math.min(900, Math.ceil(base.w * c.x))); });
    const spots = place(box), size = Math.min(Math.round(big), freeSize(spots, box));
    slots.forEach((s, i) => {
      const x = (spots[i].x / 100) * box.w, near = slots.map((o, j) => ({ id: o.id, dx: Math.abs((spots[j].x / 100) * box.w - x), dy: Math.abs(((spots[j].y - spots[i].y) / 100) * box.h) })).filter((o) => o.id !== s.id && o.dy < size + 3 * LINE && o.dx > size / 2);
      const p = plate(s.id, roomFor(near));
      out[s.id] = { lines: p.lines, name: tags[s.id].name, shift: shiftIn(x, p.w) };
      at[s.id] = { x: spots[i].x, y: Math.min(spots[i].y, 100 - ((size / 2 + p.h + 4) / box.h) * 100) };
    });
    return { at, lines: "", size, deep: 0, tags: out, need };
  }

  // En files, tot en píxels: primer on va cadascú d'esquerra a dreta.
  const size = Math.round(biggest(base)), need = { w: 0, h: 0 };
  const laid = rows.map((r) => {
    const w = r.items.map((i) => min(i.id)), k = w.length, ends = (w[0] + w[k - 1]) / 2 + 8;
    const tight = w.slice(1).map((n, i) => Math.max(size * 1.1, (n + w[i]) / 2 + APART)), sum = tight.reduce((a, b) => a + b, 0), even = Math.max(...tight, Math.min(roomyPx(base), (box.w * WIDTH) / 100 / Math.max(1, k - 1)));
    need.w = Math.max(need.w, Math.ceil(sum + ends));
    const gaps = even * (k - 1) + ends <= box.w ? tight.map(() => even) : tight.map((g) => g + Math.max(0, box.w - ends - sum) / (k - 1)), total = gaps.reduce((a, b) => a + b, 0);
    let x = Math.max((box.w - total) / 2, Math.min(w[0] / 2 + 4, box.w / 2));
    const xs = r.items.map((_, i) => (i ? (x += gaps[i - 1]) : x)), half = (total / 2 / box.w) * 100, arch = 23 + 0.45 * Math.max(half, 8), end = half / arch;
    // Com de corbada és, en píxels: les puntes, cap al públic.
    const bow = (px: number) => 120 * r.bend * ((((px / box.w) * 100 - 50) / arch) ** 2 - (end * end) / 2);
    const items = r.items.map((it, i) => ({ id: it.id, x: xs[i], bow: bow(xs[i]), ...plate(it.id, roomFor([i - 1, i + 1].filter((j) => xs[j] !== undefined).map((j) => ({ id: r.items[j].id, dx: Math.abs(xs[j] - xs[i]) })))) }));
    return { items, half, bow };
  });
  // I després, quant s'han de separar les files perquè cap placa no tapi qui té a sota.
  const apart = laid.slice(1).map((back, i) => Math.max(size * 1.5, ...back.items.flatMap((a) => laid[i].items.filter((b) => Math.abs(a.x - b.x) < Math.max(a.w + size, a.w + b.w) / 2 + 3).map((b) => size + a.h + 5 + a.bow - b.bow))));
  const stand = (extra: number) => laid.map((_, r) => -apart.slice(0, r).reduce((n, g) => n + g + extra, 0));
  const reach = (y: number[]) => ({ top: Math.min(...laid.flatMap((r, i) => r.items.map((it) => y[i] + it.bow - size / 2 - 14))), low: Math.max(...laid.flatMap((r, i) => r.items.map((it) => y[i] + it.bow + size / 2 + it.h + 16))) });
  const close = reach(stand(0));
  need.h = Math.ceil(close.low - close.top);
  const y = stand(Math.min(34, Math.max(0, box.h - need.h) / (rows.length + 1))), all = reach(y), from = (box.h - all.low - all.top) / 2;
  laid.forEach((r, i) => r.items.forEach((it) => {
    at[it.id] = { x: (it.x / box.w) * 100, y: ((from + y[i] + it.bow) / box.h) * 100 };
    out[it.id] = { lines: it.lines, name: tags[it.id].name, shift: shiftIn(it.x, it.w) };
  }));
  const lines = laid.map((r, i) => arc({ half: r.half, reach: Math.min(49, Math.max(r.half, 6) + (size / box.w) * 75), y: (x) => ((from + y[i] + r.bow((x / 100) * box.w)) / box.h) * 100 })).join("");
  return { at, lines, size, deep: rows.length, tags: out, need };
}

// Els noms, al primer lloc on no tapin ningú. El d'una colla («Tible ×3») va al
// punt mig de tots: a sota, baixant just el que calgui si la fila fa corba, o, si
// es deixa, a sobre. Si allà no hi cap, a sota o a sobre d'algun dels seus; i si
// enlloc no hi caben, no surten.
export type StageLabel = { key: string; text: string; x: number; y: number };
export function placeLabels(groups: { key: string; texts: string[]; at: Point[]; above?: boolean; always?: boolean }[], discs: Point[], size: number, box: StageBox, char = 6): StageLabel[] {
  const ux = 100 / box.w, uy = 100 / box.h, out: StageLabel[] = [], under = (size / 2 + 2) * uy, over = (size / 2 + 15) * uy;
  const busy = discs.map((p) => [p.x - size * 0.4 * ux, p.y - size * 0.44 * uy, p.x + size * 0.4 * ux, p.y + size * 0.44 * uy]);
  groups.forEach((g) => {
    if (!g.at.length) return;
    const mid = (k: "x" | "y") => g.at.reduce((n, p) => n + p[k], 0) / g.at.length, x = mid("x");
    const near = [...g.at].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
    const heart = near.slice(0, 2 - (g.at.length % 2)), from = heart.reduce((n, p) => n + p.y, 0) / heart.length; // l'alçada dels del mig
    const middle = (to: number, off: number) => { const n = Math.ceil(Math.abs(to - from) / (3 * uy)); return Array.from({ length: n + 1 }, (_, i) => ({ x, y: from + (n ? ((to - from) * i) / n : 0) + off })); };
    const ys = g.at.map((p) => p.y), tries: Point[] = middle(Math.max(...ys), under);
    if (g.above) tries.push(...middle(Math.min(...ys), -over));
    tries.push(...near.map((p) => ({ x: p.x, y: p.y + under })));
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
