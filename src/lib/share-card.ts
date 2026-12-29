import type { ShareCard } from "./person-card";

// La imatge del perfil per compartir (1080 × 1920, com una story), amb la mateixa composició
// que la fitxa: foto, nom, què fa, xifres i grups. La foto s'emmotlla al que ocupa la resta;
// amb molts grups, primer en marxen els noms i després els logos es fan més petits.

export const SHARE_W = 1080, SHARE_H = 1920;
const M = 80, TOP = 130, BOTTOM = 150, GAP = 50, WIDE = SHARE_W - 2 * M;
const BG = "#0d0b16", DARK = "#10141f", DIM = "rgba(255,255,255,0.68)", LILAC = "#b7a9ff";
const title = (px: number) => `700 ${px}px "Space Grotesk", Inter, sans-serif`, text = (px: number, w = 600) => `${w} ${px}px Inter, sans-serif`;

export type ShareImages = { photo?: HTMLImageElement; art?: HTMLImageElement; does: (HTMLImageElement | undefined)[]; logos: (HTMLImageElement | undefined)[]; mark?: HTMLImageElement };
export type ShareInput = { name: string; username: string; card: ShareCard; color1: string; color2: string; groupColors: [string, string][] };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
type Ctx = CanvasRenderingContext2D;

const box = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
function fit(c: Ctx, img: HTMLImageElement, x: number, y: number, w: number, h: number, cover = false) {
  const iw = img.naturalWidth || w, ih = img.naturalHeight || h, k = (cover ? Math.max : Math.min)(w / iw, h / ih);
  c.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
}
/** En línies senceres i semblants, sense tallar mai cap paraula: si una no hi cap, la lletra es fa més petita. */
function lines(c: Ctx, value: string, font: (px: number) => string, px: number, max: number): { px: number; rows: string[] } {
  const words = value.split(/\s+/).filter(Boolean);
  c.font = font(px);
  while (px > 14 && words.some((w) => c.measureText(w).width > max)) c.font = font(--px);
  const wrap = (w: number) => words.reduce<string[]>((l, x) => { const last = l[l.length - 1]; if (last && c.measureText(last + " " + x).width <= w) l[l.length - 1] = last + " " + x; else l.push(x); return l; }, []);
  let rows = wrap(max);
  for (let w = max - 20; w > max * 0.45; w -= 20) { const next = wrap(w); if (next.length > rows.length || next.some((r) => c.measureText(r).width > max)) break; rows = next; }
  return { px, rows };
}

type Block = { h: number; draw: (y: number) => void };
function blocks(c: Ctx, d: ShareInput, img: ShareImages, tight: number): Block[] {
  const out: Block[] = [], mid = SHARE_W / 2;
  const say = (value: string, x: number, y: number, font: string, color: string) => { c.font = font; c.fillStyle = color; c.fillText(value, x, y); };

  const name = lines(c, d.name, title, d.name.length > 24 ? 76 : 108, WIDE), step = Math.round(name.px * 1.04);
  out.push({ h: name.rows.length * step + (d.username ? 52 : 0), draw: (y) => {
    name.rows.forEach((r, i) => say(r, mid, y + step * i + name.px * 0.86, title(name.px), "#fff"));
    if (d.username) say("@" + d.username, mid, y + name.rows.length * step + 40, text(38, 500), DIM);
  } });

  if (d.card.does.length) {
    const H = 76, chips = d.card.does.map((x, i) => {
      let px = 36; c.font = text(px);
      while (px > 20 && c.measureText(x.name).width > WIDE - 120) c.font = text(--px);
      return { ...x, i, px, w: c.measureText(x.name).width + (img.does[i] ? 104 : 56) };
    });
    const rows = chips.reduce<(typeof chips)[]>((l, x) => { const r = l[l.length - 1]; if (r && r.reduce((n, y) => n + y.w + 16, 0) + x.w <= WIDE) r.push(x); else l.push([x]); return l; }, []);
    out.push({ h: rows.length * (H + 16) - 16, draw: (y) => rows.forEach((row, k) => {
      let x = mid - (row.reduce((n, r) => n + r.w, 0) + 16 * (row.length - 1)) / 2;
      const top = y + k * (H + 16);
      row.forEach((r) => {
        box(c, x, top, r.w, H, H / 2); c.fillStyle = "rgba(255,255,255,0.1)"; c.fill();
        const icon = img.does[r.i], size = r.crew ? 40 : 54;
        if (icon) fit(c, icon, x + 18 + (54 - size) / 2, top + (H - size) / 2, size, size);
        c.textAlign = "left"; say(r.name, x + (icon ? 80 : 28), top + H / 2 + r.px * 0.35, text(r.px), "#fff"); c.textAlign = "center";
        x += r.w + 16;
      });
    }) });
  }

  const one = (n: number, un: string, molts: string) => (n === 1 ? un : molts);
  const nums = ([[d.card.done, one(d.card.done, "bolo fet", "bolos fets"), 168], [d.card.rehearsals, one(d.card.rehearsals, "assaig fet", "assajos fets"), 84], [d.card.since, "primer bolo", 84]] as [number | string | null, string, number][])
    .filter(([n]) => n && (d.card.done || d.card.rehearsals)).map(([n, label, px]) => { c.font = title(px); const a = c.measureText(String(n)).width; c.font = text(34, 500); return { n: String(n), label, px, w: Math.max(a, c.measureText(label).width) }; });
  if (nums.length) {
    const high = Math.max(...nums.map((x) => x.px)), H = Math.round(high * 0.76) + 56, all = nums.reduce((n, x) => n + x.w, 0) + 64 * (nums.length - 1);
    out.push({ h: H, draw: (y) => {
      let x = mid - all / 2;
      nums.forEach((f) => { say(f.n, x + f.w / 2, y + H - 56, title(f.px), f.px > 100 ? LILAC : "#fff"); say(f.label, x + f.w / 2, y + H - 8, text(34, 500), DIM); x += f.w + 64; });
    } });
  }

  const groups = d.card.groups, k = groups.length;
  if (k) {
    const face = (i: number, x: number, y: number, s: number) => {
      const logo = img.logos[i];
      c.save(); box(c, x, y, s, s, s * 0.28); c.clip();
      if (logo) fit(c, logo, x, y, s, s);
      else {
        const g = c.createLinearGradient(x, y, x + s, y + s); g.addColorStop(0, d.groupColors[i][0]); g.addColorStop(1, d.groupColors[i][1]);
        c.fillStyle = g; c.fillRect(x, y, s, s); say(initials(groups[i].name), x + s / 2, y + s * 0.62, title(s * 0.36), "#fff");
      }
      c.restore();
    };
    if (tight === 0) {
      const cols = k > 3 ? 4 : k, W = Math.min(330, (WIDE - 18 * (cols - 1)) / cols), s = k > 3 ? 100 : 132, size = k > 3 ? 27 : 32;
      const cells = groups.map((g) => ({ g, label: lines(c, g.name, (px) => text(px, 650), size, W - 24) })), rows = Math.ceil(k / cols);
      const tall = Array.from({ length: rows }, (_, r) => Math.max(...cells.slice(r * cols, (r + 1) * cols).map((x) => 24 + s + 16 + x.label.rows.length * size * 1.2 + (x.g.done ? 38 : 0) + 18)));
      out.push({ h: tall.reduce((a, b) => a + b, 0) + 18 * (rows - 1), draw: (y) => {
        let top = y;
        tall.forEach((H, r) => {
          const row = cells.slice(r * cols, (r + 1) * cols); let x = mid - (row.length * W + 18 * (row.length - 1)) / 2;
          row.forEach(({ g, label }, j) => {
            box(c, x, top, W, H, 40); c.fillStyle = "rgba(255,255,255,0.07)"; c.fill();
            face(r * cols + j, x + (W - s) / 2, top + 24, s);
            const base = top + 24 + s + 16 + size * 0.9;
            label.rows.forEach((t, n) => say(t, x + W / 2, base + n * size * 1.2, text(label.px, 650), "#fff"));
            if (g.done) say(`${g.done} ${one(g.done, "bolo", "bolos")}`, x + W / 2, base + label.rows.length * size * 1.2 + 2, text(27, 500), DIM);
            x += W + 18;
          });
          top += H + 18;
        });
      } });
    } else {
      const s = tight === 1 ? 112 : 78, per = Math.floor((WIDE + 18) / (s + 18)), rows = Math.ceil(k / per);
      out.push({ h: rows * (s + 18) - 18, draw: (y) => groups.forEach((_, i) => {
        const r = Math.floor(i / per), n = Math.min(per, k - r * per);
        face(i, mid - (n * s + 18 * (n - 1)) / 2 + (i % per) * (s + 18), y + r * (s + 18), s);
      }) });
    }
  }
  return out;
}

export function drawShareCard(c: Ctx, d: ShareInput, img: ShareImages) {
  c.textAlign = "center"; c.textBaseline = "alphabetic";
  const room = (list: Block[]) => SHARE_H - TOP - BOTTOM - list.reduce((n, b) => n + b.h + GAP, 0);
  let list = blocks(c, d, img, 0);
  for (let tight = 1; tight < 3 && room(list) < 400; tight++) list = blocks(c, d, img, tight);
  const side = Math.max(220, Math.min(720, room(list)));

  c.fillStyle = BG; c.fillRect(0, 0, SHARE_W, SHARE_H);
  const glow = c.createLinearGradient(0, 0, 0, 1250); glow.addColorStop(0, d.color1); glow.addColorStop(1, BG);
  c.globalAlpha = 0.42; c.fillStyle = glow; c.fillRect(0, 0, SHARE_W, 1250); c.globalAlpha = 1;

  // Si en sobra, queda repartit a dalt i a baix.
  let y = TOP + Math.max(0, room(list) - side) / 2;
  const x = (SHARE_W - side) / 2;
  c.save(); box(c, x, y, side, side, side * 0.2); c.clip();
  if (img.photo) fit(c, img.photo, x, y, side, side, true);
  else {
    c.fillStyle = DARK; c.fillRect(x, y, side, side);
    const g = c.createLinearGradient(x, y, x + side, y + side); g.addColorStop(0, d.color1); g.addColorStop(1, d.color2);
    c.globalAlpha = 0.72; c.fillStyle = g; c.fillRect(x, y, side, side); c.globalAlpha = 1;
    if (img.art) fit(c, img.art, x + side * 0.13, y + side * 0.13, side * 0.74, side * 0.74);
    else { c.font = title(side * 0.38); c.fillStyle = "#fff"; c.fillText(initials(d.name), SHARE_W / 2, y + side * 0.635); }
  }
  c.restore();
  y += side + GAP;
  list.forEach((b) => { b.draw(y); y += b.h + GAP; });

  const foot = "escenari.app"; c.font = title(38);
  const w = c.measureText(foot).width, mark = img.mark ? 58 : 0;
  if (img.mark) fit(c, img.mark, SHARE_W / 2 - (w + mark) / 2, SHARE_H - 107, 42, 46);
  c.fillStyle = "rgba(255,255,255,0.85)"; c.fillText(foot, SHARE_W / 2 + mark / 2, SHARE_H - 70);
}
