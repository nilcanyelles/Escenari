// La portada del grup s'obre en pujar a dalt de tot de l'Inici i es torna a
// retallar en baixar (src/components/GroupCover.tsx). Aquí, només els números.

export type CoverStep = { at: number; y: number };
/** `open`: quant s'allarga (0 si no hi ha res per descobrir); `tall`: la foto sencera; `steps`: on ha de ser la foto segons el desplaçament. */
export type CoverMotion = { open: number; tall: number; steps: CoverStep[] };

const MIN_OPEN = 24; // per menys que això no val la pena
const GAP = 28; // si no hi ha fitxes, l'aire que queda a sota del nom amb la foto oberta

/** L'alçada que pot arribar a tenir la portada oberta: fins que la fitxa d'Equip
 *  comença a l'últim terç de la pantalla. `name` i `card`: el que hi ha des del
 *  final de la portada fins al final del nom i fins a la fitxa. */
export const coverRoom = ({ screen, head, name, card }: { screen: number; head: number; name: number; card?: number }) =>
  card !== undefined ? (screen * 2) / 3 - head - card : screen - head - name - GAP;

/** El punt vertical (0–1) triat en enquadrar la portada: "50% 34%" → 0,34. */
export const coverFocus = (pos?: string) => {
  const y = parseFloat((pos || "").split(" ")[1]);
  return Number.isFinite(y) ? Math.min(1, Math.max(0, y / 100)) : 0.5;
};

/** Quant es mou la foto a la pantalla per cada píxel que es mou la pàgina: és lluny, i va més a poc a poc. */
export const FAR = 0.3;

// Amb la pàgina a `open` es veu el retall de sempre. En pujar i en baixar, la foto es mou al
// ritme FAR, sense deixar veure mai més enllà d'ella: si no hi ha prou foto per dalt o per
// baix, obrint-la va entre 0,2 i 0,6. Per això, un retall enganxat a una vora se n'aparta una
// mica (si no, la foto es quedaria clavada a la pantalla o aniria igual que la pàgina). `ratio` és
// alt/ample; `past`, quant es continua baixant fins que ja no es veu (0: sense perspectiva).
// Una foto més baixa que el retall (panoràmica) no té res per moure: null.
export function coverMotion({ width, ratio, closed, room, focus, past = 0 }: { width: number; ratio: number; closed: number; room: number; focus: number; past?: number }): CoverMotion | null {
  const tall = width * ratio, more = Math.floor(Math.min(tall, room) - closed), open = more >= MIN_OPEN ? more : 0;
  if (!(tall >= closed)) return null;
  const cut = Math.max(0.2 * open, Math.min(tall - closed - 0.4 * open, (tall - closed) * focus));
  const shut = open - cut, top = Math.min(0, Math.max(closed + open - tall, shut - (1 - FAR) * open));
  return { open, tall, steps: [...(open ? [{ at: 0, y: top }] : []), { at: open, y: shut }, ...(past > 0 ? [{ at: open + past, y: shut + (1 - FAR) * past }] : [])] };
}

/** La posició de la foto a mig camí, per als navegadors que no ho saben fer sols. */
export function coverY(steps: CoverStep[], at: number) {
  const i = steps.findIndex((s) => s.at >= at);
  if (i <= 0) return steps[i === 0 ? 0 : steps.length - 1].y;
  const a = steps[i - 1], b = steps[i];
  return a.y + ((b.y - a.y) * (at - a.at)) / (b.at - a.at);
}

// ---------- El color de l'engranatge, segons el tros de foto que té al darrere ----------
type Rgb = [number, number, number];
/** Colors vius; el primer, el de l'app, guanya si queda gairebé tan bé com el millor. */
export const VIVID = ["#9a4dff", "#ffd60a", "#ff2d87", "#00d5ff", "#ff7a00", "#2be36b"];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
// OKLab: on la distància entre dos colors s'assembla a com de diferents es veuen.
function lab([r, g, b]: Rgb) {
  const [x, y, z] = [r, g, b].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * x + 0.5363 * y + 0.0515 * z), m = Math.cbrt(0.2119 * x + 0.6807 * y + 0.1074 * z), s = Math.cbrt(0.0883 * x + 0.2817 * y + 0.63 * z);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.026 * l + 0.7828 * m - 0.8087 * s];
}
/** El color viu que més es distingeix de tots aquests punts (compten sobretot els que més se li assemblen). */
export function vividOver(points: Rgb[]): string {
  if (!points.length) return VIVID[0];
  const seen = points.map(lab);
  const score = (hex: string) => {
    const c = lab(rgbOf(hex)), far = seen.map((p) => Math.hypot(1.4 * (p[0] - c[0]), p[1] - c[1], p[2] - c[2])).sort((a, b) => a - b);
    return far[Math.floor(far.length * 0.15)];
  };
  const all = VIVID.map(score), best = Math.max(...all);
  return all[0] >= best * 0.97 ? VIVID[0] : VIVID[all.indexOf(best)];
}

/** La vora fina que l'acaba de separar del fons: clara per als colors foscos i fosca per als clars. */
export const rimOf = (hex: string) => (lab(rgbOf(hex))[0] < 0.7 ? "#fff" : "#12121c");

/** Quant es veu la foto a cada alçada (`up`: del final cap amunt, en tant per u de la franja on s'esvaeix): com la --fade de .gr-view. */
export function coverFade(up: number) {
  const at = [0, 0.33, 0.55, 0.74, 0.9, 1], i = Math.min(4, Math.max(0, Math.floor(up * 5)));
  return up >= 1 ? 1 : up <= 0 ? 0 : at[i] + (at[i + 1] - at[i]) * (up * 5 - i);
}
