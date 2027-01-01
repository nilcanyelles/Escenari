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

/** Què es pot moure enquadrant la portada, i entre quins punts (0–100). */
export type Framing = { axis: "x" | "y"; spare: number; min: number; max: number };
/** L'Inici només fa servir l'alçada triada; en una panoràmica, que hi surt retallada pels
 *  costats, l'amplada. `spare`, els píxels que en queden fora. null: no hi ha res per triar. */
export function framing({ width, ratio, closed, open }: { width: number; ratio: number; closed: number; open: number }): Framing | null {
  const tall = width * ratio, up = tall - closed, side = closed / ratio - width;
  if (up >= MIN_OPEN) {
    const min = ((0.2 * open) / up) * 100, max = 100 - ((0.4 * open) / up) * 100; // els mateixos topalls que coverMotion
    return max - min > 1 ? { axis: "y", spare: up, min, max } : null;
  }
  return side >= MIN_OPEN ? { axis: "x", spare: side, min: 0, max: 100 } : null;
}
