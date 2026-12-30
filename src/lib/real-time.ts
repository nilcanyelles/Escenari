// L'hora de debò. El rellotge d'un mòbil o d'un ordinador pot anar uns segons
// endavant o endarrere: es compara amb el del servidor, que va sincronitzat, i
// se'n guarda la diferència. Sense connexió, l'última que se sap (o cap).

let off = 0, checked = 0, asking: Promise<void> | null = null;
const EVERY = 30 * 60000;

export const realNow = () => Date.now() + off;

// La diferència segons unes quantes respostes: la que ha trigat menys és la més
// exacta, i es dona per fet que l'hora és la de mig camí.
export function clockOffset(samples: { sent: number; got: number; server: number }[]): number | null {
  const best = samples.filter((s) => Number.isFinite(s.server) && s.got >= s.sent && s.got - s.sent < 3000).sort((a, b) => (a.got - a.sent) - (b.got - b.sent))[0];
  return best ? Math.round(best.server - (best.sent + best.got) / 2) : null;
}
// Quant falta per al proper minut: l'hora ha de canviar just llavors.
export const toNextMinute = (now: number) => 60000 - (((now % 60000) + 60000) % 60000);

export function syncClock(): Promise<void> {
  if (checked && Math.abs(Date.now() - checked) < EVERY) return Promise.resolve();
  return (asking ||= (async () => {
    const samples = [];
    try {
      for (let i = 0; i < 4; i++) { // la primera sovint és més lenta: ha d'obrir la connexió
        const sent = Date.now(), server = Number(await fetch("/api/hora", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "x")));
        samples.push({ sent, got: Date.now(), server });
      }
    } catch { /* sense connexió */ }
    const d = clockOffset(samples);
    if (d !== null) { off = d; checked = Date.now(); }
  })().finally(() => { asking = null; }));
}
