// Com es posa una partitura a la pantalla i què passa en avançar, en ampliar i en
// girar l'aparell. Tot són comptes: no toca la pantalla, i així es pot provar sol.
import type { ScoreLine } from "@/lib/score-lines";

export type ScorePageSize = { w: number; h: number; lines: ScoreLine[] | null };
// `phone`: pantalla petita. Un aparell està girat quan és més ample que alt.
export type Screen = { w: number; h: number; phone: boolean };
export type Score = { pages: ScorePageSize[]; screen: Screen; format: 0 | 1 | 2 };
// On som: el full que toca (en una o dues pàgines), l'ampliació, si les pàgines van
// seguides pel scroll, la pàgina que s'està llegint i si el que no hi cap sencer es tapa.
export type Spot = { turn: number; zoom: number; stacked: boolean; reading: number; clean: boolean; x: number; y: number };

export type Box = { p: number; x: number; y: number; w: number; h: number };
export type Look = { kind: "one" | "two" | "strip"; boxes: Box[]; width: number; height: number };
// `a` és on comença, amb el títol si és el primer de la pàgina; `s`, on comença el pentagrama.
export type Line = { p: number; k: number; a: number; s: number; b: number; blind: boolean };
export type Cover = { p: number; top: number; height: number };

const READABLE = 500; // l'amplada perquè una pàgina es llegeixi bé
const WIDEST = 1080;
const AIR = 10;
export const MAX_ZOOM = 4;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
export const START: Spot = { turn: 0, zoom: 1, stacked: false, reading: 0, clean: true, x: 0, y: 0 };

export const isUpright = (s: Screen) => s.w <= s.h;
const tall = (p: { w: number; h: number }) => p.w <= p.h;

// Quan hi ha format de dues pàgines: aparell girat i partitura vertical, de costat; tauleta
// dreta i partitura apaïsada, una a sobre de l'altra. Al mòbil, mai.
function sizes({ pages, screen: s }: Score) {
  const ratio = Math.min(...pages.map((p) => p.w / p.h));
  const two = s.phone || !pages.length ? "" : isUpright(s) ? (pages.every((p) => !tall(p)) ? "over" : "") : pages.every(tall) ? "beside" : "";
  return {
    ratio, two,
    one: two === "beside" ? Math.min(s.w, WIDEST) : Math.min(s.w, s.h * ratio),
    half: two === "beside" ? Math.min((s.w - AIR) / 2, s.h * ratio) : Math.min(s.w, ((s.h - AIR) / 2) * ratio),
  };
}
// Es pot triar entre una i dues. Amb una sola pàgina, només si es veu diferent.
export function canChoose(score: Score): boolean {
  const m = sizes(score);
  return !!m.two && (score.pages.length > 1 || m.one - m.half > m.one * 0.04);
}
function plan(score: Score): { kind: Look["kind"]; w: number; middle?: boolean; over?: boolean } {
  const { pages, screen: s, format } = score, m = sizes(score);
  // Aparell dret i partitura vertical: una pàgina sota l'altra, cada una centrada a la pantalla.
  const one = isUpright(s) && pages.every(tall) ? { kind: "strip" as const, middle: true } : { kind: "one" as const };
  if (s.phone) return { ...one, w: s.w };
  if (canChoose(score)) {
    if (format === 2 || (format !== 1 && m.half >= READABLE)) return { kind: "two", w: m.half, over: m.two === "over" };
    if (m.two === "beside") return { kind: "strip", w: m.one };
  }
  // Una de vertical que, sencera, hi quedaria massa petita va a tota l'amplada.
  if (!isUpright(s) && pages.some(tall) && s.h * m.ratio < READABLE) return { kind: "strip", w: Math.min(s.w, WIDEST) };
  return { ...one, w: Math.min(s.w, s.h * m.ratio) };
}

export function lastTurn(score: Score, kind: Look["kind"]): number {
  const n = score.pages.length;
  return kind === "strip" ? 0 : kind === "one" ? n - 1 : n - 1 - ((n - 1) % 2);
}

// Fins on es pot allunyar: la pàgina sencera, quan a la mida justa no hi cap (el mòbil girat).
export function minZoom(score: Score): number {
  if (!score.pages.length || !score.screen.h) return 1;
  const { w } = plan(score);
  return Math.min(1, ...score.pages.map((p) => (score.screen.h * p.w) / (w * p.h)));
}

export function lookOf(score: Score, at: Pick<Spot, "turn" | "zoom" | "stacked">): Look {
  const { pages, screen: s } = score;
  if (!pages.length) return { kind: "one", boxes: [], width: s.w, height: s.h };
  const base = plan(score);
  // Amb el scroll, les pàgines van seguides, a la mateixa mida i al mateix lloc on eren.
  const { kind, w: width, middle, over } = at.stacked && base.kind === "one" ? { ...base, kind: "strip" as const, middle: true, over: false } : base;
  const turn = kind === "strip" ? 0 : clamp(at.turn, 0, lastTurn(score, kind));
  const which = kind === "strip" ? pages.map((_, i) => i) : kind === "one" ? [turn] : [turn, turn + 1].filter((i) => i < pages.length);
  // Les dues pàgines es veuen sempre senceres: no s'amplien.
  const w = kind === "two" ? width : width * at.zoom, size = which.map((p) => ({ p, w, h: (w * pages[p].h) / pages[p].w }));
  const column = kind === "strip" || over, gap = kind === "strip" ? (middle ? 14 : 7) : AIR;
  if (!column) {
    const total = size.reduce((n, b) => n + b.w, gap * (size.length - 1)), high = Math.max(...size.map((b) => b.h));
    const W = Math.max(s.w, total), H = Math.max(s.h, high);
    let x = (W - total) / 2;
    return { kind, width: W, height: H, boxes: size.map((b) => { const r = { ...b, x, y: (H - b.h) / 2 }; x += b.w + gap; return r; }) };
  }
  const total = size.reduce((n, b) => n + b.h, gap * (size.length - 1)), last = size[size.length - 1], W = Math.max(s.w, w);
  const half = (b: { h: number }) => Math.max(0, (s.h - b.h) / 2);
  const tail = kind !== "strip" ? 0 : middle ? Math.max(last.h <= s.h + 2 ? 0 : 38, half(last)) : 38;
  const head = middle ? half(size[0]) : Math.max(0, (s.h - total - tail) / 2);
  let y = head;
  const boxes = size.map((b) => { const r = { ...b, x: (W - b.w) / 2, y }; y += b.h + gap; return r; });
  return { kind, width: W, height: Math.max(s.h, head + total + tail), boxes };
}

const fits = (b: Box, s: Screen) => b.h <= s.h + 2;
const middleOf = (b: Box, s: Screen) => b.y + (b.h - s.h) / 2;
const inColumn = (boxes: Box[]) => boxes.every((b, i) => !i || b.y >= boxes[i - 1].y + boxes[i - 1].h - 2);
const isWide = (look: Look, s: Screen) => look.width > s.w + 2;
const boxAt = (look: Look, p: number) => look.boxes.find((b) => b.p === p) || look.boxes[0];

// Els pentagrames (o els renglons), en ordre de lectura i amb el lloc que ocupen. Un
// sistema que no hi cap sencer (una partitura de banda ampliada) va pentagrama a pentagrama.
export function linesIn(score: Score, boxes: Box[]): Line[] {
  const H = score.screen.h, out: Line[] = [];
  for (const g of boxes) {
    const found = score.pages[g.p].lines, blind = !found?.length;
    const parts = blind ? [[0, 0.34], [0.34, 0.67], [0.67, 1]].map(([a, b], k) => ({ a, b, k }))
      : found.flatMap((l, k) => ((l.b - l.a) * g.h > H - 2 && l.staves ? l.staves.map(([a, b], i) => ({ a, b, k: k + i / 100 })) : [{ a: l.a, b: l.b, k }]));
    // El primer va amb el títol. Si tot junt no hi cap, mana el pentagrama.
    parts.forEach(({ a, b, k }, i) => out.push({ p: g.p, k, blind, b: g.y + b * g.h, s: g.y + a * g.h, a: i ? g.y + a * g.h : Math.min(Math.max(g.y, g.y + b * g.h + AIR - H), g.y + a * g.h) }));
  }
  return out;
}

// On ha d'anar la pantalla perquè hi surtin sencers els que toquen ara. Si ja no en queda cap, null.
export function windowFor(dir: 1 | -1, lines: Pick<Line, "a" | "b">[], y: number, H: number): number | null {
  if (dir > 0) {
    const q = lines.find((l) => l.b > y + H + 1);
    if (!q) return null;
    const a = q.a - clamp(H - (q.b - q.a), 0, AIR);
    return a > y + 2 ? a : Math.min(y + H * 0.8, q.b + AIR - H); // un de més alt que la pantalla: a trossos
  }
  const n = lines.filter((l) => l.a < y - 1).length - 1, q = lines[n];
  if (!q) return null;
  if (q.b - q.a > H - 2) return q.b <= y + AIR ? q.b + AIR - H : Math.max(q.a, y - H * 0.8);
  const c = lines.slice(0, n + 1).find((l) => l.a - AIR >= q.b + 2 - H);
  return !c ? q.a : c === lines[0] ? c.a : c.a - AIR;
}

// Pujant, n'hi ha prou d'arribar al pentagrama: anar fins al títol en tallaria un de baix.
const going = (dir: 1 | -1, lines: Line[]) => (dir > 0 ? lines : lines.map((l) => ({ ...l, a: l.s })));
// En passar, els sistemes que es veuen queden centrats, i si n'hi cap un altre de sencer també
// hi surt: al final de la pàgina, el de dalt no s'ha d'amagar per un marge de no res.
function balance(dir: 1 | -1, all: Line[], from: number, y: number, H: number): number {
  const lines = going(dir, all);
  let i = lines.findIndex((l) => l.a >= y - 1 && l.b <= y + H + 1), j = i;
  if (i < 0 || lines[i].blind) return y;
  while (j + 1 < lines.length && lines[j + 1].b <= y + H + 1) j++;
  const hold = (p: number, q: number) => p >= 0 && q < lines.length && lines[q].b - lines[p].a <= H - 2;
  const down = () => { while (hold(i, j + 1)) j++; }, up = () => { while (hold(i - 1, j)) i--; };
  if (dir > 0) { down(); up(); } else { up(); down(); }
  // Ha de sortir alguna cosa que abans no es veia sencera.
  if (dir > 0 ? lines[j].b <= from + H + 1 : lines[i].a >= from - 1) return y;
  // El títol també hi surt, si hi cap sense treure'n cap.
  const top = lines[j].b - all[i].a <= H - 2 ? all[i].a : lines[i].a;
  return (top + lines[j].b - H) / 2;
}

const limit = (look: Look, s: Screen, at: Spot): Spot => ({ ...at, x: clamp(at.x, 0, look.width - s.w), y: clamp(at.y, 0, look.height - s.h) });
const across = (b: Box, s: Screen, keep: number) => (b.w <= s.w + 2 ? b.x - (s.w - b.w) / 2 : b.x + keep);
// El començament o el final d'una pàgina: centrada si hi cap; si no, el primer o l'últim pentagrama.
function edgeOf(score: Score, look: Look, b: Box, dir: 1 | -1): number {
  if (fits(b, score.screen)) return middleOf(b, score.screen);
  if (dir > 0) return linesIn(score, [b])[0].a;
  const lines = linesIn(score, inColumn(look.boxes) ? look.boxes.filter((q) => q.p <= b.p) : [b]), end = b.y + b.h, H = score.screen.h, y = windowFor(-1, going(-1, lines), end, H);
  return y === null ? b.y : balance(-1, lines, end, Math.min(y, Math.max(0, look.height - H)), H);
}

// Entrar a la partitura pel començament o, venint de la cançó següent, pel final.
export function enter(score: Score, zoom = 1, dir: 1 | -1 = 1): Spot {
  const at = { ...START, zoom: plan(score).kind === "two" ? 1 : Math.max(zoom, minZoom(score)) }, first = lookOf(score, at);
  if (!first.boxes.length) return at;
  if (dir > 0) return limit(first, score.screen, { ...at, x: across(first.boxes[0], score.screen, 0), y: edgeOf(score, first, first.boxes[0], 1) });
  const turn = lastTurn(score, first.kind), look = lookOf(score, { ...at, turn }), b = look.boxes[look.boxes.length - 1];
  return limit(look, score.screen, { ...at, turn, reading: b.p, x: across(b, score.screen, 0), y: edgeOf(score, look, b, -1) });
}

// Avançar o tornar enrere: el que queda de la pàgina, després la pàgina i, quan
// ja no en queda cap (null), la cançó.
export function step(score: Score, at: Spot, dir: 1 | -1): Spot | null {
  const s = score.screen, look = lookOf(score, at), { boxes } = look;
  if (!boxes.length) return null;
  if (look.kind === "strip" && boxes.every((b) => fits(b, s))) return wholePage(score, at, dir);
  // Amb dues pàgines de costat i ampliades, primer tota l'esquerra i després la dreta.
  const column = inColumn(boxes), g = boxAt(look, at.reading), lines = linesIn(score, column ? boxes : [g]), aim = windowFor(dir, going(dir, lines), at.y, s.h);
  if (aim !== null) {
    const y = balance(dir, lines, at.y, clamp(aim, 0, look.height - s.h), s.h);
    const to = limit(look, s, { ...at, clean: true, y, x: column ? at.x : across(g, s, at.x - g.x) });
    return column ? { ...to, reading: readingAt(score, to, false) } : to;
  }
  const big = isWide(look, s) || !boxes.every((b) => fits(b, s)), other = !column && big && boxes.find((b) => b.p === g.p + dir);
  if (other) return limit(look, s, { ...at, clean: true, reading: other.p, x: across(other, s, at.x - g.x), y: edgeOf(score, look, other, dir) });
  if (look.kind === "strip") return null;
  const turn = Math.min(at.turn, lastTurn(score, look.kind)) + dir * (look.kind === "two" ? 2 : 1);
  if (turn < 0 || turn > lastTurn(score, look.kind)) return null;
  const next = lookOf(score, { ...at, turn }), b = next.boxes[big && dir < 0 ? next.boxes.length - 1 : 0];
  return limit(next, s, { ...at, turn, clean: true, reading: b.p, x: big ? across(b, s, at.x - g.x) : 0, y: edgeOf(score, next, b, dir) });
}
// Pàgines seguides que hi caben senceres: la següent, centrada.
function wholePage(score: Score, at: Spot, dir: 1 | -1): Spot | null {
  const s = score.screen, look = lookOf(score, at), tops = look.boxes.map((b) => clamp(middleOf(b, s), 0, look.height - s.h));
  const i = dir > 0 ? tops.findIndex((v) => v > at.y + 4) : tops.filter((v) => v < at.y - 4).length - 1;
  if (i < 0) return null;
  if (at.stacked && at.zoom <= 1) { const one = { ...at, stacked: false, turn: i, reading: i }; return { ...one, clean: true, x: 0, y: limit(lookOf(score, one), s, { ...one, y: 0 }).y }; }
  return { ...at, clean: true, reading: look.boxes[i].p, y: tops[i] };
}
// Lliscar amb el dit va directament a la pàgina del costat, encara que en quedi un tros per llegir.
export function swipe(score: Score, at: Spot, dir: 1 | -1, vertical = false): Spot | null {
  const s = score.screen, look = lookOf(score, at), { boxes } = look;
  if (look.kind === "two" || !boxes.length) return step(score, at, dir);
  if (look.kind === "one") {
    const turn = at.turn + dir;
    if (turn < 0 || turn > lastTurn(score, "one")) return null;
    const next = lookOf(score, { ...at, turn });
    return limit(next, s, { ...at, turn, clean: true, reading: turn, y: edgeOf(score, next, next.boxes[0], dir < 0 && vertical ? -1 : 1) });
  }
  if (boxes.every((b) => fits(b, s))) return wholePage(score, at, dir);
  const b = dir > 0 ? boxes.find((q) => q.y > at.y + 4) : boxes.filter((q) => q.y < at.y - 4).pop();
  if (!b || (dir > 0 && at.y >= look.height - s.h - 3)) return null;
  const y = clamp(b.y, 0, look.height - s.h);
  return limit(look, s, { ...at, clean: true, reading: b.p, y: y < b.y - 1 ? balance(1, linesIn(score, boxes), at.y, y, s.h) : y });
}

// La pàgina que s'està llegint, quan s'ha mogut amb el dit.
export function readingAt(score: Score, at: Spot, byHand: boolean): number {
  const s = score.screen, look = lookOf(score, at), { boxes } = look;
  if (!boxes.length) return 0;
  if (inColumn(boxes)) return (at.y <= 2 ? boxes[0] : boxes.filter((b) => b.y <= at.y + s.h * 0.4).pop() || boxes[0]).p;
  let g = boxAt(look, at.reading);
  const seen = (b: Box) => Math.min(b.x + b.w, at.x + s.w) - Math.max(b.x, at.x);
  if (byHand && isWide(look, s)) boxes.forEach((b) => { if (seen(b) > seen(g) + 20) g = b; });
  return g.p;
}

// Els pentagrames que quedarien a mitges es veuen translúcids: surten sencers al pas següent.
export function coversAt(score: Score, at: Spot): Cover[] {
  if (!at.clean) return [];
  const { h: H } = score.screen, look = lookOf(score, at), lines = linesIn(score, look.boxes);
  const whole = (l: Line) => l.s >= at.y - 1 && l.b <= at.y + H + 1;
  if (!firstWhole(score, at)) return [];
  return look.boxes.flatMap((g) => {
    const own = lines.filter((l) => l.p === g.p), seen = own.filter(whole);
    if (!own.length || own[0].blind || g.y > at.y + H || g.y + g.h < at.y) return [];
    if (!seen.length) return [{ p: g.p, top: 0, height: g.h }];
    // D'un sistema a qui només li queda tallat un pentagrama, s'amaga aquell i prou.
    const parts = (l?: Line) => (l && Number.isInteger(l.k) && score.pages[g.p].lines?.[l.k].staves?.map(([a, b]) => [a * g.h, b * g.h])) || [];
    const n = own.indexOf(seen[0]), before = parts(own[n - 1]), after = parts(own[n + seen.length]);
    const start = before.length > 1 && before[1][0] >= at.y - g.y - 1 ? before[1][0] : (seen[0].a >= at.y - 1 ? seen[0].a : seen[0].s) - g.y;
    const end = after.length > 1 && after[after.length - 2][1] <= at.y + H - g.y + 1 ? after[after.length - 2][1] : seen[seen.length - 1].b - g.y;
    const out: Cover[] = [];
    if (g.y < at.y - 1) out.push({ p: g.p, top: 0, height: start });
    if (g.y + g.h > at.y + H + 1) out.push({ p: g.p, top: end, height: g.h - end });
    return out;
  });
}
// El primer pentagrama sencer que es veu. Si la pàgina que es llegeix hi cap tota, el seu.
function firstWhole(score: Score, at: Spot): Line | undefined {
  const { h: H } = score.screen, look = lookOf(score, at), column = inColumn(look.boxes);
  const whole = linesIn(score, look.boxes).filter((l) => l.s >= at.y - 1 && l.b <= at.y + H + 1), p = readingAt(score, at, false);
  const own = whole.find((l) => l.p === p);
  return column && !(own && fits(boxAt(look, p), score.screen)) ? whole[0] : own;
}

// Quan canvia la pantalla (es gira l'aparell), el format, la veu o la mida: es queda al
// mateix pentagrama.
export function resettle(before: Score, at: Spot, after: Score, zoom = sameZoom(before, at, after)): Spot {
  const s = before.screen, look = lookOf(before, at);
  if (!look.boxes.length || !after.pages.length) return enter(after, zoom);
  const first = at.clean ? firstWhole(before, at) : undefined, p = Math.min(first ? first.p : readingAt(before, at, false), after.pages.length - 1), g = boxAt(look, p);
  const start = fits(g, s) ? !inColumn(look.boxes) || Math.abs(at.y - middleOf(g, s)) < 14 : Math.abs(at.y - edgeOf(before, look, g, 1)) < 14;
  const middle = (at.y + s.h / 2 - g.y) / g.h;
  const kind = lookOf(after, { ...at, zoom }).kind;
  if (kind === "two") zoom = 1;
  const turn = kind === "strip" ? 0 : kind === "two" ? p - (p % 2) : p;
  const next = { ...at, zoom, turn, reading: p, clean: at.clean && (!!first || start) }, now = lookOf(after, next), b = boxAt(now, p), H = after.screen.h;
  const lines = linesIn(after, now.boxes), same = first && lines.filter((l) => l.p === first.p && l.k <= first.k + 0.001).pop();
  const y = fits(b, after.screen) && (start || next.clean) ? middleOf(b, after.screen)
    : same ? same.a - (same.k ? AIR : 0) : start ? edgeOf(after, now, b, 1) : b.y + middle * b.h - H / 2;
  return limit(now, after.screen, { ...next, y, x: across(b, after.screen, 0) });
}

// Qui la tenia sencera la continua tenint sencera, encara que canviï la pantalla.
const sameZoom = (before: Score, { zoom }: Spot, after: Score) => (zoom < 1 && zoom < minZoom(before) * 1.01 ? minZoom(after) : Math.max(zoom, minZoom(after)));

// Ampliar les dues pàgines és passar a veure'n una. La mida d'una pàgina i la de dues no es
// mesuren igual: `onePageZoom` diu quina tenen ara, comptada com si se'n veiés una.
const alone = (score: Score): Score => ({ ...score, format: 1 });
export const onePageZoom = (score: Score) => plan(score).w / plan(alone(score)).w;
export function forZoom(score: Score, at: Spot, zoom: number): Score {
  return zoom > 1.04 && lookOf(score, at).kind === "two" ? alone(score) : score;
}
// Ampliar amb els dits: sota (x, y) de la pantalla hi continua havent el mateix punt de la música.
export function zoomAt(score: Score, at: Spot, zoom: number, x: number, y: number, toX = x, toY = y): Spot {
  const s = score.screen, look = lookOf(score, at), after = forZoom(score, at, zoom), single = after !== score;
  if (look.kind === "two" && !single) return at;
  const z = roundZoom(after, single ? zoom * onePageZoom(score) : zoom);
  const g = look.boxes.find((b) => y + at.y <= b.y + b.h && x + at.x <= b.x + b.w) || look.boxes[look.boxes.length - 1];
  if (!g) return at;
  const fx = (x + at.x - g.x) / g.w, fy = (y + at.y - g.y) / g.h, next = { ...at, zoom: z, clean: false, reading: g.p, turn: single ? turnFor(after, g.p) : at.turn }, now = lookOf(after, next), b = boxAt(now, g.p);
  const out = limit(now, s, { ...next, x: b.x + fx * b.w - toX, y: b.y + fy * b.h - toY });
  return z <= 1 && now.kind === "strip" && fits(b, s) ? limit(now, s, { ...out, clean: true, y: middleOf(b, s) }) : out;
}
const turnFor = (score: Score, p: number) => (plan(score).kind === "strip" ? 0 : p);
// Ampliar amb els botons: es queda al mateix pentagrama i, de costat, al mateix punt.
export function zoomStep(score: Score, at: Spot, zoom: number, after = score): Spot {
  const s = score.screen, look = lookOf(score, at), g = boxAt(look, at.reading), z = roundZoom(after, zoom);
  if (!g) return at;
  const k = isWide(look, s) ? (at.x + s.w / 2 - g.x) / g.w : 0.5, next = resettle(score, at, after, z), now = lookOf(after, next), b = boxAt(now, next.reading);
  return limit(now, s, { ...next, x: b.w <= s.w + 2 ? across(b, s, 0) : clamp(b.x + k * b.w - s.w / 2, b.x, b.x + b.w - s.w) });
}
// Els botons van de 5 en 5: des de 112 %, a 115 o a 110.
export const zoomNotch = (z: number, dir: 1 | -1) => (dir > 0 ? Math.floor(z * 20 + 0.05) + 1 : Math.ceil(z * 20 - 0.05) - 1) / 20;
// El que fan els botons: +, − i la mida justa (0). Amb dues pàgines, ampliar en deixa una.
export function zoomPress(score: Score, at: Spot, dir: 1 | -1 | 0): { score: Score; at: Spot } {
  const two = lookOf(score, at).kind === "two";
  if (two && dir < 0) return { score, at };
  const after = two ? alone(score) : score, now = two ? onePageZoom(score) : at.zoom;
  let z = dir ? zoomNotch(now, dir) : 1;
  while (dir > 0 && z < minZoom(after) * 1.04) z = zoomNotch(z, 1); // de sencera, un pas que es noti
  return { score: after, at: zoomStep(score, at, z, after) };
}
function roundZoom(score: Score, z: number): number {
  const min = minZoom(score);
  return z < min * 1.04 ? min : Math.abs(z - 1) < 0.04 ? 1 : Math.min(MAX_ZOOM, z);
}

// Ja no queda res per veure: el pas següent és una altra cançó.
export function isEnd(score: Score, at: Spot): boolean {
  const look = lookOf(score, at);
  return !look.boxes.length || step(score, limit(look, score.screen, at), 1) === null;
}

// ---- El scroll que baixa sol ----
// Una pàgina sola que en té més al darrere passa a anar seguida, sense moure's de lloc.
export function stackUp(score: Score, at: Spot): Spot {
  const look = lookOf(score, at);
  if (look.kind !== "one" || score.pages.length < 2) return { ...at, clean: false };
  const g = look.boxes[0], next = { ...at, stacked: true, clean: false }, b = boxAt(lookOf(score, next), g.p);
  return { ...next, turn: 0, reading: g.p, y: at.y + b.y - g.y };
}
// Amb dues pàgines: on cau el que es llegeix quan se n'han llegit `done` píxels.
export function readingTop(score: Score, at: Spot, done: number): number {
  const g = boxAt(lookOf(score, at), at.reading), H = score.screen.h;
  return fits(g, score.screen) ? at.y : clamp(g.y + done - H * 0.4, g.y, g.y + g.h - H);
}
// S'ha acabat de llegir una de les dues: va a l'altra o passa de full. Null si era l'última.
export function readOn(score: Score, at: Spot): Spot | null {
  const s = score.screen, look = lookOf(score, at), g = boxAt(look, at.reading), p = g.p + 1;
  if (p >= score.pages.length) return null;
  const turn = look.boxes.some((b) => b.p === p) ? at.turn : at.turn + 2, now = lookOf(score, { ...at, turn }), b = boxAt(now, p);
  return limit(now, s, { ...at, turn, reading: p, x: across(b, s, at.x - g.x), y: edgeOf(score, now, b, 1) });
}
// Quant se n'ha llegit, de les dues que es veuen (de 0 a 1).
export function readShare(score: Score, at: Spot, done: number): number {
  const { boxes } = lookOf(score, at), total = boxes.reduce((n, b) => n + b.h, 0);
  return total ? clamp(boxes.reduce((n, b) => n + (b.p < at.reading ? b.h : b.p === at.reading ? done : 0), 0) / total, 0, 1) : 0;
}
