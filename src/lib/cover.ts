// La portada del grup s'obre en pujar a dalt de tot de l'Inici i es torna a
// retallar en baixar (src/components/GroupCover.tsx). Aquí, només els números.

export type CoverStep = { at: number; y: number };
/** `open`: quant s'allarga (0 si no hi ha res per descobrir); `tall`: la foto sencera; `steps`: on ha de ser la foto segons el desplaçament. */
export type CoverMotion = { open: number; tall: number; steps: CoverStep[] };

const MIN_OPEN = 24; // per menys que això no val la pena
const GAP = 28; // a l'ordinador, l'aire que queda a sota del nom amb la foto oberta

/** L'alçada que pot arribar a tenir la portada oberta. Al mòbil, fins que la
 *  fitxa d'Equip comença a l'últim terç de la pantalla; a l'ordinador, fins que
 *  la foto, amb el logo i el nom, l'omple tota. `name` i `card`: el que hi ha
 *  des del final de la portada fins al final del nom i fins a la fitxa. */
export const coverRoom = ({ screen, head, name, card, phone }: { screen: number; head: number; name: number; card?: number; phone: boolean }) =>
  phone && card !== undefined ? (screen * 2) / 3 - head - card : screen - head - name - GAP;

/** El punt vertical (0–1) triat en enquadrar la portada: "50% 34%" → 0,34. */
export const coverFocus = (pos?: string) => {
  const y = parseFloat((pos || "").split(" ")[1]);
  return Number.isFinite(y) ? Math.min(1, Math.max(0, y / 100)) : 0.5;
};

// La finestra per on es veu la foto creix sempre des del centre del tros triat;
// quan arriba a una vora de la foto, continua només cap a l'altra banda. Amb la
// pàgina a `open` queda exactament el retall de sempre. `ratio` és alt/ample.
// Una foto més baixa que el retall (panoràmica) no té res per moure: null.
export function coverMotion({ width, ratio, closed, room, focus }: { width: number; ratio: number; closed: number; room: number; focus: number }): CoverMotion | null {
  const tall = width * ratio, more = Math.floor(Math.min(tall, room) - closed), open = more >= MIN_OPEN ? more : 0;
  if (!(tall >= closed)) return null;
  const mid = (tall - closed) * focus + closed / 2;
  const y = (at: number) => {
    const h = closed + open - at;
    return at - Math.min(tall - h, Math.max(0, mid - h / 2));
  };
  const edge = closed + open - 2 * Math.min(mid, tall - mid); // on toca una vora
  return { open, tall, steps: [...new Set([0, ...(edge > 0 && edge < open ? [edge] : []), open])].map((at) => ({ at, y: y(at) })) };
}

/** La posició de la foto a mig camí, per als navegadors que no ho saben fer sols. */
export function coverY(steps: CoverStep[], at: number) {
  const i = steps.findIndex((s) => s.at >= at);
  if (i <= 0) return steps[i === 0 ? 0 : steps.length - 1].y;
  const a = steps[i - 1], b = steps[i];
  return a.y + ((b.y - a.y) * (at - a.at)) / (b.at - a.at);
}
