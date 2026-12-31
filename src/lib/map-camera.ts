// On ha de mirar el mapa dels viatges: comptes de posició i zoom, sense la
// biblioteca de mapes (vegeu TripMap i tests/mapa.test.mjs).

// Durades i espera del mapa, en mil·lisegons.
export const FLY_MS = 2000; // d'un lloc de la llegenda a un altre que és lluny
export const NEAR_MS = 800; // i a un que és al costat (vegeu planMove)
export const HOME_MS = 1200; // tornar a tota la ruta
export const IDLE_MS = 30000; // sense tocar-lo, el mapa petit torna sol a tota la ruta

export type LonLat = [number, number];
export type Size = { width: number; height: number };
export type Insets = { top: number; right: number; bottom: number; left: number };
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Camera = { center: LonLat; zoom: number };

const TILE = 512; // costat del món, en píxels, a zoom 0
const mx = (lon: number) => (180 + lon) / 360;
const my = (lat: number) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;
const lonOf = (x: number) => x * 360 - 180;
const latOf = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(((180 - y * 360) * Math.PI) / 180)) - 90;

export const evenInsets = (n: number): Insets => ({ top: n, right: n, bottom: n, left: n });
export const growInsets = (i: Insets, n: number): Insets => ({ top: i.top + n, right: i.right + n, bottom: i.bottom + n, left: i.left + n });

// La vista més propera on tots els punts caben a la zona que deixen els marges.
// El centre és el del mig d'aquesta zona (com el «padding» del mapa).
export function cameraFor(points: LonLat[], size: Size, insets: Insets, maxZoom: number): Camera {
  const xs = points.map((p) => mx(p[0])), ys = points.map((p) => my(p[1]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = Math.max(40, size.width - insets.left - insets.right), h = Math.max(40, size.height - insets.top - insets.bottom);
  const zoom = Math.log2(Math.min(w / ((x1 - x0) * TILE), h / ((y1 - y0) * TILE)));
  return { center: [lonOf((x0 + x1) / 2), latOf((y0 + y1) / 2)], zoom: Math.max(0, Math.min(maxZoom, zoom)) };
}

// On cau un punt a la pantalla del mapa.
export function onScreen(p: LonLat, cam: Camera, size: Size, insets: Insets): [number, number] {
  const k = TILE * 2 ** cam.zoom;
  return [
    insets.left + (size.width - insets.left - insets.right) / 2 + (mx(p[0]) - mx(cam.center[0])) * k,
    insets.top + (size.height - insets.top - insets.bottom) / 2 + (my(p[1]) - my(cam.center[1])) * k,
  ];
}

// Com cameraFor, però fent lloc al que hi ha a sobre del mapa: la ruta no passa
// per sota dels panells i cap punt no queda tapat per un botó. Prova les zones
// lliures que deixen (a sobre, a sota o al costat) i es queda la que fa la ruta
// més gran.
export function fitAround({ pins, path, size, edge, panels, buttons, maxZoom, gap = 18 }: {
  pins: LonLat[]; path: LonLat[]; size: Size; edge: Insets; panels: Rect[]; buttons: Rect[]; maxZoom: number;
  gap?: number; // la meitat d'un punt, i una mica d'aire
}): { camera: Camera; insets: Insets } {
  const all = [...pins, ...path], step = Math.max(1, Math.ceil(path.length / 300)), some = [...pins, ...path.filter((_, i) => i % step === 0)];
  const blocks = [...panels, ...buttons];
  const side = (min: number, others: number[], full: number) => [...new Set([min, ...others.filter((v) => v > min && v < full - 80)])];
  const tops = side(edge.top, blocks.map((b) => b.bottom + gap), size.height), bottoms = side(edge.bottom, blocks.map((b) => size.height - b.top + gap), size.height);
  const lefts = side(edge.left, blocks.map((b) => b.right + gap), size.width), rights = side(edge.right, blocks.map((b) => size.width - b.left + gap), size.width);
  // Un punt just al límit no hi és a sota: mig píxel de marge, pels arrodoniments.
  const near = gap - 0.5, under = (p: [number, number], b: Rect) => p[0] > b.left - near && p[0] < b.right + near && p[1] > b.top - near && p[1] < b.bottom + near;
  let best: { camera: Camera; insets: Insets; used: number } | null = null;
  for (const top of tops) for (const bottom of bottoms) for (const left of lefts) for (const right of rights) {
    if (size.width - left - right < 80 || size.height - top - bottom < 80) continue;
    const insets = { top, right, bottom, left }, camera = cameraFor(all, size, insets, maxZoom), used = top + right + bottom + left;
    if (best && (camera.zoom < best.camera.zoom - 0.001 || (camera.zoom < best.camera.zoom + 0.001 && used >= best.used))) continue;
    const at = (p: LonLat) => onScreen(p, camera, size, insets);
    if (panels.some((b) => some.some((p) => under(at(p), b))) || buttons.some((b) => pins.some((p) => under(at(p), b)))) continue;
    best = { camera, insets, used };
  }
  return best || { camera: cameraFor(all, size, edge, maxZoom), insets: edge };
}

// Els marges perquè el centre sigui el de la zona que queda per sobre dels panells
// (al mòbil, la llegenda desplegada). Si a sobre no hi queda prou lloc, null.
export function insetsAbove(size: Size, edge: Insets, panels: Rect[], gap = 18): Insets | null {
  const bottom = Math.max(edge.bottom, ...panels.map((b) => size.height - b.top + gap));
  return size.height - edge.top - bottom < 120 ? null : { ...edge, bottom };
}

// Ritme dels moviments: arrenca i arriba suau, i no frena mai pel mig.
export const smooth = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

// El «minZoom» del vol del mapa perquè al punt més alt es vegi just el zoom
// «top»: el vol sempre s'allunya una mica més del que se li demana (surt d'un
// zoom i en fa una corba), i aquí es descompta.
export function flyMinZoom(from: number, top: number): number {
  const out = 2 ** (from - top + 0.03);
  return from - Math.log2(Math.sqrt(out * out - 1));
}

// Com s'hi va, d'on s'és («here») a un lloc («to», centrat a la zona que deixen
// els marges). Dret, si el lloc ja es veu («seen») o si amb el zoom d'ara hi caben
// tots dos; si no, allunyant-se fins a «top», on ja hi caben. La durada depèn del
// que s'ha de moure la pantalla, no dels quilòmetres: el que es desplaça (vist
// des de dalt de tot) i el que canvia el zoom.
export function planMove(here: Camera, at: LonLat, to: { camera: Camera; insets: Insets }, size: Size, seen: boolean): { straight: boolean; top: number; ms: number } {
  const both = cameraFor([here.center, at], size, growInsets(to.insets, -14), 18).zoom, straight = seen || both >= here.zoom;
  const top = straight ? Math.min(here.zoom, to.camera.zoom) : both;
  const px = Math.hypot(mx(here.center[0]) - mx(at[0]), my(here.center[1]) - my(at[1])) * TILE * 2 ** top;
  const shift = px / Math.max(1, Math.min(size.width, size.height)), levels = here.zoom + to.camera.zoom - 2 * top;
  return { straight, top, ms: Math.round(NEAR_MS + (FLY_MS - NEAR_MS) * Math.min(1, shift * 0.4 + levels / 8)) };
}

// El camí dret: on ha de mirar el mapa a cada zoom perquè el lloc vagi en línia
// recta cap al centre de la pantalla. Primer pesa el desplaçament i després el
// zoom: si tots dos anessin al mateix ritme, el lloc sortiria de la pantalla.
// Sense canvi de zoom no cal: el moviment del mapa ja és recte (null).
export function straightPath(from: Camera, to: Camera): ((zoom: number) => LonLat) | null {
  const x = mx(to.center[0]), y = my(to.center[1]), dx = mx(from.center[0]) - x, dy = my(from.center[1]) - y, rise = to.zoom - from.zoom;
  if (Math.abs(rise) < 0.01) return null;
  return (zoom) => {
    const left = (1 - Math.min(1, Math.max(0, (zoom - from.zoom) / rise))) * 2 ** (from.zoom - zoom);
    return [lonOf(x + dx * left), latOf(y + dy * left)];
  };
}

// Al mòbil, un lloc es veu sempre a la mateixa escala, sigui com sigui la pantalla: ja
// hi surten els edificis i el nom dels carrers, i hi caben uns 600 metres.
export const PHONE_ZOOM = 15.2;

// Els quatre cantons de la zona d'uns 2 km al voltant d'un lloc.
export function around([lon, lat]: LonLat): LonLat[] {
  const dy = 1 / 111.32, dx = dy / Math.cos((lat * Math.PI) / 180);
  return [[lon - dx, lat - dy], [lon + dx, lat - dy], [lon - dx, lat + dy], [lon + dx, lat + dy]];
}
