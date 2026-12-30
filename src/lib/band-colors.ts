// Els colors d'un grup: parelles ja fetes, els que surten del seu logo i els tres mandos
// (color, vivesa i claror) per afinar-los. Es desen sempre com a #rrggbb.

export type Pair = [string, string];
/** Parelles que combinen, de noms curts perquè el lector de pantalla les digui. */
export const COLOR_PAIRS: { name: string; pair: Pair }[] = [
  { name: "Nit", pair: ["#8b7bff", "#e86bd0"] }, { name: "Festa", pair: ["#ff4d8d", "#ffb02e"] }, { name: "Posta de sol", pair: ["#ff7a45", "#c2378a"] },
  { name: "Foc", pair: ["#e5383b", "#ff9f1c"] }, { name: "Sol", pair: ["#ffc83d", "#f2711c"] }, { name: "Bosc", pair: ["#2f9e5b", "#b5cc3a"] },
  { name: "Menta", pair: ["#1fbf9c", "#3aa0ff"] }, { name: "Mar", pair: ["#1d8fe0", "#35d0ba"] }, { name: "Cel", pair: ["#4a7dff", "#9ad0ff"] },
  { name: "Raïm", pair: ["#6a3fc8", "#b0305c"] }, { name: "Vi i or", pair: ["#8f1d3f", "#d9a441"] }, { name: "Pissarra", pair: ["#46546b", "#a9b8cc"] },
];

export type Hsl = { h: number; s: number; l: number };
export function toHsl(hex: string): Hsl {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex), n = m ? parseInt(m[1], 16) : 0x8b7bff;
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h * 60) % 360, s: Math.round(d ? (d / (1 - Math.abs(2 * l - 1))) * 100 : 0), l: Math.round(l * 100) };
}
export function toHex({ h, s, l }: Hsl): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const part = (n: number) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return "#" + part(0) + part(8) + part(4);
}

/** Els dos colors que més es veuen en un logo (RGBA). Res, si és blanc, negre o gris. */
export function logoColors(px: ArrayLike<number>): Pair | null {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let seen = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    seen++;
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]], d = Math.max(r, g, b) - Math.min(r, g, b);
    if (d < 45) continue;
    const { h } = toHsl(hex(r, g, b)), bin = bins[Math.floor(((h + 7.5) % 360) / 15)];
    bin.w += d; bin.r += r * d; bin.g += g * d; bin.b += b * d;
  }
  const all = bins.map((x, at) => ({ ...x, at })).filter((x) => x.w > seen * 3).sort((a, b) => b.w - a.w);
  if (!all.length) return null;
  const say = (x: (typeof all)[number]) => hex(x.r / x.w, x.g / x.w, x.b / x.w), first = say(all[0]);
  const far = all.find((x) => { const d = Math.abs(x.at - all[0].at); return Math.min(d, 24 - d) > 1; });
  if (far) return [first, say(far)];
  // Un sol color: hi va amb ell mateix, més clar o més fosc.
  const one = toHsl(first);
  return [first, toHex({ ...one, l: one.l > 50 ? one.l - 22 : one.l + 22 })];
}
const hex = (r: number, g: number, b: number) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
