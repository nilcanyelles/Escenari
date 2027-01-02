import type { CSSProperties } from "react";

// La forma del logo d'un grup («amplada:alçada», a bands.logo_aspect): es detecta sola en
// pujar-lo (src/lib/logo-fit.ts). Allà on el logo es mostra gran (capçalera del grup, targetes
// d'agència) es respecta; a les miniatures petites es continua retallant a quadrat amb
// object-fit: cover. De quadrat a tres vegades més ample que alt.
export const LOGO_ASPECT = /^([1-9]\d{0,3}):([1-9]\d{0,3})$/;
/** El logo que arriba del navegador; "" si no n'hi ha, no és cap imatge o pesa massa. */
export const safeLogo = (dataUrl?: string): string => (dataUrl && dataUrl.startsWith("data:image/") && dataUrl.length < 400_000 ? dataUrl : "");
export function logoRatio(aspect?: string | null): number {
  const m = LOGO_ASPECT.exec(aspect || "");
  return m ? Math.min(3, Math.max(1, +m[1] / +m[2])) : 1;
}

// La mida que ha de tenir la imatge perquè un dibuix de w × h hi càpiga sencer dins d'aquestes formes.
export function logoShape(w: number, h: number): { w: number; h: number } {
  return { w: Math.max(w, h), h: Math.max(h, Math.ceil(w / 3)) };
}

// Estil inline per a un logo d'alçada fixa que respecti la proporció
// triada (l'amplada s'ajusta sola).
export function logoBox(aspect: string | undefined | null, height: number): CSSProperties {
  return { width: Math.round(height * logoRatio(aspect)), height };
}

// Sobre quina placa es llegeix el logo a la pàgina del grup: «clara» si és fosc
// o de color, «fosca» si és gairebé tot blanc, i «plena» si ja porta el seu
// propi fons (llavors omple la placa sencera). px: els píxels en RGBA.
export type LogoPlate = "clara" | "fosca" | "plena";
export function logoPlate(px: ArrayLike<number>): LogoPlate {
  let seen = 0, pale = 0, dark = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    seen++;
    const light = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    if (light > 0.78) pale++; else if (light < 0.25) dark++;
  }
  if (seen >= (px.length / 4) * 0.97) return "plena";
  return pale > dark && pale > seen * 0.35 ? "fosca" : "clara";
}

// On és el dibuix dins de la imatge, sense el marge transparent del voltant (en
// tant per u). Deixa un píxel de coll perquè no es mengi cap vora suau.
export type LogoBox = { x: number; y: number; w: number; h: number };
export function logoBounds(px: ArrayLike<number>, width: number, height: number): LogoBox {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (px[(y * width + x) * 4 + 3] < 32) continue;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  if (right < 0) return { x: 0, y: 0, w: 1, h: 1 };
  left = Math.max(0, left - 1); top = Math.max(0, top - 1);
  right = Math.min(width, right + 2); bottom = Math.min(height, bottom + 2);
  return { x: left / width, y: top / height, w: (right - left) / width, h: (bottom - top) / height };
}

// Un dibuix negre (o gris fosc) sense fons: sobre un fons fosc no es veuria.
// Els de color, els que ja són clars i els que porten fons propi, no. El blanc
// que hi pugui quedar entremig de les línies no compta si n'hi ha poc.
export function logoIsInk(px: ArrayLike<number>): boolean {
  let seen = 0, light = 0, pale = 0, colour = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 40) continue;
    seen++;
    const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    light += l;
    if (l > 0.78) pale++;
    if (Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) > 60) colour++;
  }
  return seen > 0 && seen < (px.length / 4) * 0.97 && light < seen * 0.5 && pale < seen * 0.2 && colour < seen * 0.05;
}

// El passa a blanc, píxel a píxel: el negre queda blanc, els grisos es
// conserven (una mica més clars) i el que era transparent ho continua sent.
export function inkToWhite(px: Uint8ClampedArray | number[]): void {
  for (let i = 0; i < px.length; i += 4) {
    const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
    px[i] = px[i + 1] = px[i + 2] = Math.round(255 * Math.pow(Math.max(0, 1 - l), 0.6));
  }
}

// El mateix per als logos amb més colors: el negre que toca el buit del voltant (un marge, unes
// lletres) es perd sobre un fons fosc i passa a blanc. Les peces de color no es toquen, ni el
// negre que hi ha a dins d'una, que ja es llegeix. Per al mode clar és igual a l'inrevés: el
// blanc passa a negre. Canvia els píxels i diu si ha calgut tocar res.
const LUM = (px: ArrayLike<number>, i: number) => (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
const flip = (px: Uint8ClampedArray | number[]) => { for (let i = 0; i < px.length; i++) if (i % 4 < 3) px[i] = 255 - px[i]; };
export function adaptLogo(px: Uint8ClampedArray, width: number, height: number, dark: boolean): boolean {
  if (!dark) flip(px);
  const done = logoIsInk(px) ? (inkToWhite(px), true) : whitenEdges(px, width, height);
  if (!dark) flip(px);
  return done;
}

function whitenEdges(px: Uint8ClampedArray, W: number, H: number): boolean {
  const N = W * H, part = new Int32Array(N), stack = new Int32Array(N), turn: boolean[] = [false];
  let solid = 0, minX = W, maxX = 0, minY = H, maxY = 0;
  const grey = (p: number) => { const i = p * 4; return px[i + 3] >= 40 && Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) <= 60; };
  for (let p = 0; p < N; p++) if (px[p * 4 + 3] >= 40) { const x = p % W, y = (p - x) / W; solid++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const whole = (maxX - minX + 1) * (maxY - minY + 1);
  if (!solid || solid >= N * 0.97) return false; // buida, o amb el seu propi fons
  // El buit de debò: els foradets que deixa retallar el fons d'una foto no compten.
  const gap = new Uint8Array(N); // 1: buit, 2: foradet
  for (let s = 0; s < N; s++) {
    if (gap[s] || px[s * 4 + 3] >= 40) continue;
    let end = 0;
    stack[end++] = s; gap[s] = 1;
    for (let at = 0; at < end; at++) {
      const p = stack[at], x = p % W;
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) if (q >= 0 && q < N && !gap[q] && px[q * 4 + 3] < 40) { gap[q] = 1; stack[end++] = q; }
    }
    if (end < N * 0.002) for (let k = 0; k < end; k++) gap[stack[k]] = 2;
  }
  // Un negre a tocar, comptant que la vora pot tenir un fil clar de quan se li va treure el fons.
  const blackBy = (x: number, y: number) => {
    for (let b = Math.max(0, y - 2); b <= Math.min(H - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(W - 1, x + 2); a++) {
      const q = b * W + a;
      if (grey(q) && LUM(px, q * 4) < 0.3) return true;
    }
    return false;
  };
  // Cada taca sense color (negre, gris o blanc que es toquen) es mira sencera.
  for (let s = 0; s < N; s++) {
    if (part[s] || !grey(s)) continue;
    const id = turn.length;
    let top = 0, size = 0, black = 0, deep = 0, pale = 0, edge = 0, lost = 0, l0 = W, r0 = 0, t0 = H, b0 = 0;
    stack[top++] = s; part[s] = id;
    while (top) {
      const p = stack[--top], x = p % W, y = (p - x) / W, l = LUM(px, p * 4);
      let open = false;
      size++; l0 = Math.min(l0, x); r0 = Math.max(r0, x); t0 = Math.min(t0, y); b0 = Math.max(b0, y);
      if (l < 0.15) deep++;
      if (l < 0.3) black++; else if (l > 0.6) pale++;
      for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
        if (q < 0 || q >= N) continue;
        if (gap[q] === 1) open = true;
        else if (!part[q] && grey(q)) { part[q] = id; stack[top++] = q; }
      }
      if (open) { edge++; if (blackBy(x, y)) lost++; }
    }
    // Es gira si el que toca el buit és negre, tret que ja es llegeixi: amb prou blanc a dins,
    // o una placa negra que fa de fons a la resta del logo. I si és ple de mitjos tons, és
    // una foto i no un dibuix: tal com és.
    const box = (r0 - l0 + 1) * (b0 - t0 + 1), plate = box > whole * 0.6 && black > box * 0.5 && solid - size > whole * 0.04;
    turn.push(edge > 0 && lost > edge * 0.6 && pale < size * 0.35 && deep > size * 0.4 && !plate);
  }
  if (!turn.includes(true)) return false;
  const was = px.slice();
  for (let p = 0; p < N; p++) {
    const i = p * 4;
    if (turn[part[p]]) { const v = Math.round(255 * Math.pow(Math.max(0, 1 - LUM(was, i)), 0.6)); px[i] = px[i + 1] = px[i + 2] = v; continue; }
    if (part[p] || px[i + 3] < 40) continue;
    // La vora suau entre el negre i un color: la part de negre que hi ha barrejada, també en blanc.
    let near = false, most = 0;
    const x = p % W, y = (p - x) / W;
    for (let b = Math.max(0, y - 2); b <= Math.min(H - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(W - 1, x + 2); a++) {
      const q = b * W + a;
      if (turn[part[q]]) near = true;
      else if (was[q * 4 + 3] >= 40) most = Math.max(most, was[q * 4], was[q * 4 + 1], was[q * 4 + 2]);
    }
    if (!near || !most) continue;
    const k = 255 * (1 - Math.max(was[i], was[i + 1], was[i + 2]) / most);
    for (let n = 0; n < 3; n++) px[i + n] = was[i + n] + k;
  }
  return true;
}

/** Com surt un grup o una agència a les pantalles dels enllaços d'invitació: un grup sense colors, amb els d'Escenari. */
export type Place = { name: string; logo: string; colors?: [string, string] };
export const placeOf = (g: { name: string; logo: string; color1: string; color2: string }): Place => ({ name: g.name, logo: g.logo, colors: [g.color1 || "#8b7bff", g.color2 || "#e86bd0"] });
