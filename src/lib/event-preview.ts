// Obertura instantània d'un esdeveniment, o del seu formulari: en clicar-lo, la
// finestra s'obre de seguida amb el que la llista ja sap (grup, data, lloc)
// i la de debò la substitueix quan arriba del servidor. Aquí només hi
// ha l'estat; ho pinta components/EventPreviewLayer.tsx.

// Pestanyes del formulari — compartides amb ConcertDetailView
// perquè la finestra provisional i la definitiva siguin idèntiques.
export const CONCERT_TABS = [
  ["info", "Informació"], ["ruta", "Full de ruta"], ["assistencia", "Convocatòria"],
  ["viatges", "Desplaçaments"], ["facturacio", "Balanç econòmic"],
] as const;

export type EventPreview = {
  bandId: string;
  bandName: string;
  kind?: string;
  status: string;
  date: string;
  time: string;
  exactTime?: string;
  city: string;
  venue: string;
  festaEntitat: string;
};
type Open = EventPreview & { href: string; tab: string; from: string }; // tab: la pestanya («…/editar#ruta»), si se'n demana una

let open: Open | null = null;
// Fitxa que s'ha tancat abans que arribés: quan arribi, no s'ha d'obrir.
let cancelled = "";
const listeners = new Set<() => void>();

function set(next: Open | null) {
  if (open === next) return;
  open = next;
  listeners.forEach((l) => l());
}

export function subscribeEventPreview(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
export const getEventPreview = () => open;

export function showEventPreview(to: string, e: EventPreview) {
  const [href, tab = ""] = to.split("#");
  cancelled = "";
  set({
    href, tab, from: window.location.pathname,
    bandId: e.bandId, bandName: e.bandName, kind: e.kind, status: e.status, date: e.date, time: e.time,
    exactTime: e.exactTime, city: e.city, venue: e.venue, festaEntitat: e.festaEntitat,
  });
}
export const clearEventPreview = () => set(null);

export function cancelEventPreview() {
  if (open) cancelled = open.href;
  set(null);
}
// Diu si aquesta fitxa s'havia tancat abans d'arribar, i ho oblida.
export function takeCancelledEvent(href: string): boolean {
  if (!cancelled || cancelled !== href) return false;
  cancelled = "";
  return true;
}

// El mateix, per a l'onClick d'un enllaç: si s'obre en una altra pestanya, no cal.
export const previewOnClick = (href: string, e: EventPreview) => (ev: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }) => {
  if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey) showEventPreview(href, e);
};
// Obre una fitxa: primer la finestra provisional, després la navegació.
export function openEvent(router: { push: (href: string) => void }, href: string, e: EventPreview) {
  showEventPreview(href, e);
  router.push(href);
}
