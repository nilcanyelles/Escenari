// On és cada pentagrama dins d'una pàgina de partitura, mirant-ne la imatge. El
// visor ho fa servir perquè, en passar, no en quedi mai cap tallat pel mig, ni la
// seva lletra ni els seus acords.
//
// Una línia és tot el que es toca alhora: un pentagrama o, si n'hi ha uns quants
// units per l'esquerra (piano, banda), tots junts. Hi van també els acords de sobre
// i la lletra de sota. Els números són fraccions de l'alçada de la pàgina.
export type ScoreLine = { a: number; b: number; staves?: [number, number][] };
export type PageImage = { data: Uint8ClampedArray; width: number; height: number };

type Staff = { top: number; bottom: number; left: number; right: number; strips: number; last: number; first: number; at: [number, number] };

const STRIPS = 16;

// Fosc respecte del paper que té al voltant: així també va amb una foto amb ombres.
function inkOf({ data, width: w, height: h }: PageImage): Uint8Array {
  const lum = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  const B = 40, bw = Math.ceil(w / B), bh = Math.ceil(h / B), paper = new Uint8Array(bw * bh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = ((y / B) | 0) * bw + ((x / B) | 0);
    if (lum[y * w + x] > paper[k]) paper[k] = lum[y * w + x];
  }
  const limit = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    let most = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(bh - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(bw - 1, x + 1); u++) most = Math.max(most, paper[v * bw + u]);
    limit[y * bw + x] = most * 0.8;
  }
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) ink[y * w + x] = lum[y * w + x] < limit[((y / B) | 0) * bw + ((x / B) | 0)] ? 1 : 0;
  return ink;
}

// Les cinc ratlles juntes i a la mateixa distància, buscades a trossos d'amplada
// perquè també surtin en un full escanejat una mica tort.
function findStaves(ink: Uint8Array, w: number, h: number): Staff[] {
  const sw = Math.floor(w / STRIPS), all: Staff[] = [];
  for (let s = 0; s < STRIPS; s++) {
    const count = new Uint16Array(h), pair = new Uint16Array(h);
    for (let y = 0; y < h; y++) {
      const r = y * w, q = y + 1 < h ? r + w : r;
      for (let x = s * sw; x < (s + 1) * sw; x++) { count[y] += ink[r + x]; pair[y] += ink[r + x] | ink[q + x]; }
    }
    const rules: number[] = [];
    for (let y = 0; y < h; y++) {
      if (pair[y] < sw * 0.75) continue;
      let sum = 0, at = 0, to = y;
      while (to < h && pair[to] >= sw * 0.75) to++;
      for (let v = y; v <= Math.min(h - 1, to); v++) { sum += count[v]; at += count[v] * v; }
      rules.push(at / sum);
      y = to;
    }
    for (let i = 0; i + 4 < rules.length; i++) {
      const gap = rules[i + 1] - rules[i];
      if (gap < 3 || gap > w / 25) continue;
      let j = i + 1;
      while (j + 1 < rules.length && Math.abs(rules[j + 1] - rules[j] - gap) <= Math.max(1.3, gap * 0.18)) j++;
      if (j - i < 4 || j - i > 6) continue;
      const top = rules[i], bottom = rules[j];
      const same = all.find((t) => Math.min(t.at[1], bottom) - Math.max(t.at[0], top) > (bottom - top) * 0.5);
      if (same) Object.assign(same, { top: Math.min(same.top, top), bottom: Math.max(same.bottom, bottom), right: (s + 1) * sw, strips: same.strips + (same.last === s ? 0 : 1), last: s, at: [top, bottom] });
      else all.push({ top, bottom, left: s * sw, right: (s + 1) * sw, strips: 1, last: s, first: top, at: [top, bottom] });
      i = j;
    }
  }
  const found = all.filter((t) => t.strips > 1).sort((a, b) => a.top - b.top);
  // On comencen i s'acaben de debò: resseguint la ratlla de sobre cap enfora.
  const on = (x: number, y: number) => { for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) if (ink[v * w + x]) return true; return false; };
  for (const t of found) {
    const y = Math.round(t.at[0]), y0 = Math.round(t.first);
    for (let x = t.left - 1; x >= Math.max(0, t.left - sw) && on(x, y0); x--) t.left = x;
    for (let x = t.right; x < Math.min(w, t.right + sw) && on(x, y); x++) t.right = x;
  }
  return found;
}

export function findLines(img: PageImage, photo = false): ScoreLine[] {
  const { width: w, height: h } = img, ink = inkOf(img), staves = findStaves(ink, w, h);
  const speck = photo ? w * 0.004 : w * 0.0015;
  // En una foto, només l'amplada de la música: a fora hi pot haver la taula o el faristol.
  const size = staves.reduce((n, s) => n + s.bottom - s.top, 0) / Math.max(1, staves.length);
  const x0 = photo && staves.length ? Math.max(0, Math.round(Math.min(...staves.map((s) => s.left)) - size)) : 0;
  const x1 = photo && staves.length ? Math.min(w, Math.round(Math.max(...staves.map((s) => s.right)) + size * 0.3)) : w;

  // Tinta de cada fila entre y0 i y1, sense comptar les ratlles que ho travessen tot de dalt a baix.
  function rows(y0: number, y1: number): number[] {
    const n = Math.max(1, y1 - y0), col = new Uint16Array(w);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) col[x] += ink[y * w + x];
    const skip = Array.from(col, (c) => c > n * 0.9), out: number[] = [];
    for (let y = y0; y < y1; y++) { let c = 0; for (let x = x0; x < x1; x++) if (!skip[x]) c += ink[y * w + x]; out.push(c); }
    return out;
  }
  // Els trossos amb tinta i els blancs que els separen.
  function blanks(y0: number, y1: number): [number, number][] {
    const out: [number, number][] = [], r = rows(y0, y1);
    for (let i = 0; i < r.length; i++) {
      if (r[i] > speck) continue;
      let j = i;
      while (j + 1 < r.length && r[j + 1] <= speck) j++;
      out.push([y0 + i, y0 + j + 1]);
      i = j + 1;
    }
    return out;
  }
  // Per on es parteix el que hi ha entre dos pentagrames: pel blanc més ample. Si al mig
  // hi ha text de tots dos (la lletra de l'un i els acords de l'altre), pel que els separa.
  function cut(y0: number, y1: number): [number, number] {
    const w0 = blanks(y0, y1), pieces = w0.length - 1;
    if (!w0.length) { const r = rows(y0, y1), at = y0 + r.indexOf(Math.min(...r)); return [at, at]; }
    const worth = ([a, b]: [number, number]) => (b - a) * (pieces > 1 && (a <= y0 + 1 || b >= y1 - 1) ? 0.6 : 1);
    return w0.reduce((best, g) => (worth(g) > worth(best) ? g : best));
  }
  // Units per l'esquerra (o per les barres de compàs): es toquen alhora. La ratlla ha de ser
  // prima: una franja fosca i ampla no és música.
  function joined(s: Staff, t: Staff): boolean {
    const y0 = Math.round(s.bottom) + 1, y1 = Math.round(t.top), to = Math.min(w - 1, Math.max(s.right, t.right) + size);
    if (y1 <= y0) return true;
    for (let x = Math.max(1, Math.round(Math.min(s.left, t.left) - size)), run = 0; x < to; x++) {
      let n = 0;
      for (let y = y0; y < y1; y++) if (ink[y * w + x] || ink[y * w + x - 1] || ink[y * w + x + 1]) n++; else if (y - y0 - n > (y1 - y0) * 0.03) break;
      if (n >= (y1 - y0) * 0.97) run++;
      else if (run && run < size * 0.6) return true;
      else run = 0;
    }
    return false;
  }
  // Els renglons de text que hi ha entre y0 i y1.
  function text(y0: number, y1: number): ScoreLine[] {
    const out: ScoreLine[] = [];
    let from = y0;
    blanks(y0, y1).filter(([a, b]) => b - a >= 4 || a <= y0 || b >= y1).concat([[y1, y1]]).forEach(([a, b]) => {
      if (a - from > 3) out.push({ a: from / h, b: a / h });
      from = b;
    });
    return out;
  }

  if (!staves.length) {
    // Un full de text: cada renglò. Si no s'hi distingeix res (una foto), no se sap.
    const t = photo ? [] : text(0, h);
    return t.some((l) => l.b - l.a > 0.25) ? [] : t;
  }

  // Cap amunt i cap avall, tot el que hi va enganxat; s'acaba al primer blanc de debò.
  const near = blanks(0, Math.round(staves[0].top)).filter(([a, b]) => b - a >= size * 0.75).pop();
  const tail = Math.round(staves[staves.length - 1].bottom) + 1;
  const after = blanks(tail, h).find(([a, b]) => b - a >= size || b >= h);
  const edges: [number, number][] = staves.map(() => [0, 0]);
  edges[0][0] = near ? near[1] : 0;
  edges[staves.length - 1][1] = after ? after[0] : h;
  const groups: number[][] = [[0]];
  for (let i = 1; i < staves.length; i++) {
    const [a, b] = cut(Math.round(staves[i - 1].bottom) + 1, Math.max(Math.round(staves[i - 1].bottom) + 2, Math.round(staves[i].top)));
    edges[i - 1][1] = a; edges[i][0] = b;
    if (joined(staves[i - 1], staves[i])) groups[groups.length - 1].push(i); else groups.push([i]);
  }
  const lines: ScoreLine[] = groups.map((g) => ({
    a: edges[g[0]][0] / h, b: edges[g[g.length - 1]][1] / h,
    ...(g.length > 1 ? { staves: g.map((i): [number, number] => [edges[i][0] / h, edges[i][1] / h]) } : {}),
  }));
  // Res del full no es pot quedar sense sortir: ni el que hi ha per sobre de tot, si és
  // molt, ni el text de sota (més estrofes), tret del peu de pàgina.
  const above = edges[0][0] > h * 0.3 ? text(0, near![0]) : [];
  const below = edges[staves.length - 1][1] < h * 0.9 ? text(edges[staves.length - 1][1], Math.round(h * 0.92)) : [];
  return [...above, ...lines, ...below];
}
