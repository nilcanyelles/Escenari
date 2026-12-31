import { shownHour } from "./event-hour";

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
// Sense ser admin del grup, el formulari no té la pestanya dels diners.
export const formTabs = (admin: boolean) => CONCERT_TABS.filter(([k]) => admin || k !== "facturacio");

// Els apartats del formulari on porta cada llapis de la pantalla de l'esdeveniment:
// «…/editar#ruta/horaris» obre el Full de ruta amb només «Horaris» desplegat. El
// nom és el títol de l'apartat, tal com surt al formulari (components/FoldTitle.tsx). Si
// només se'n vol una part, les caselles porten data-part="info/anunci".
export const FORM_PARTS = {
  "info/lloc": "Informació general", "info/anunci": "Informació general", "info/riders": "Riders",
  "ruta/lloc": "Lloc", "ruta/horaris": "Horaris", "ruta/hospitalitat": "Hospitalitat", "ruta/tecnic": "Detalls tècnics", "ruta/contactes": "Contactes", "ruta/detalls": "Detalls",
} as const;
export type FormPart = keyof typeof FORM_PARTS;
// El llapis de la capçalera obre la pestanya del formulari que toca a la que s'està mirant.
export const FORM_TAB = { informacio: "info", ubicacions: "viatges", convocatoria: "assistencia", balanc: "facturacio" } as const;
// Quins apartats pot canviar cadascú, d'entre qui pot obrir el formulari.
export const canEditPart = (can: { form: boolean; riders: boolean }, at: FormPart) => can.form && (at !== "info/riders" || can.riders);

// Què demana l'adreça del formulari: la pestanya i, si n'hi ha, l'apartat.
export function formPlace(hash: string): { tab: string; part: string } {
  const at = hash.replace(/^#/, "");
  return { tab: at.split("/")[0], part: (FORM_PARTS as Record<string, string>)[at] || "" };
}

export type EventPreview = {
  bandId: string;
  bandName: string;
  kind?: string;
  status: string;
  date: string;
  time: string;
  exactTime?: string;
  routeSheet?: unknown;
  hour?: string; // la que surt a la capçalera, si ja se sap
  city: string;
  venue: string;
  festaEntitat: string;
  noMoney?: boolean; // el formulari, sense la pestanya dels diners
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
  const [href, at = ""] = to.split("#"), { tab } = formPlace(at);
  cancelled = "";
  set({
    href, tab, from: window.location.pathname,
    bandId: e.bandId, bandName: e.bandName, kind: e.kind, status: e.status, date: e.date, time: e.time,
    hour: e.hour ?? shownHour(e), city: e.city, venue: e.venue, festaEntitat: e.festaEntitat, noMoney: e.noMoney,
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
