import { shownHour } from "./event-hour";
import { dayPending } from "./route-sheet";
import type { EventTab } from "./event-screen";

// Obertura instantània d'un esdeveniment, o del seu formulari: en clicar-lo, la
// finestra s'obre de seguida amb el que la llista ja sap (grup, data, lloc)
// i la de debò la substitueix quan arriba del servidor. Aquí només hi
// ha l'estat; ho pinta components/EventPreviewLayer.tsx.

// Pestanyes del formulari — compartides amb ConcertDetailView
// perquè la finestra provisional i la definitiva siguin idèntiques.
export const CONCERT_TABS = [
  ["info", "Informació"], ["ruta", "Full de ruta"], ["assistencia", "Convocatòria"], ["facturacio", "Balanç econòmic"],
] as const;
export type FormTab = (typeof CONCERT_TABS)[number][0];
// Sense ser admin del grup, el formulari no té la pestanya dels diners.
export const formTabs = (admin: boolean) => CONCERT_TABS.filter(([k]) => admin || k !== "facturacio");

// Els apartats del formulari i on es veu cadascun a la pantalla de l'esdeveniment. Serveix per
// anar-hi (mantenint premut un bloc s'obre «…/editar#ruta/horaris»: el Full de ruta amb només
// «Horaris» desplegat) i per tornar-ne (s'arriba al bloc del que s'acaba d'editar). «title»
// és el nom de l'apartat, tal com surt al formulari (components/FoldTitle.tsx). A totes dues
// pantalles, les peces porten data-part amb aquesta clau; si en serveix més d'una, separades amb espais.
export const FORM_PARTS = {
  "info/dades": { title: "Informació general", tab: "informacio" }, "info/lloc": { title: "Informació general", tab: "ubicacions" },
  "info/anunci": { title: "Informació general", tab: "informacio" }, "info/contacte": { title: "Contacte", tab: "informacio" }, "info/riders": { title: "Riders", tab: "informacio" },
  "ruta/lloc": { title: "Lloc", tab: "ubicacions" }, "ruta/horaris": { title: "Horaris", tab: "informacio" }, "ruta/hospitalitat": { title: "Hospitalitat", tab: "informacio" },
  "ruta/tecnic": { title: "Detalls tècnics", tab: "informacio" }, "ruta/contactes": { title: "Contactes", tab: "informacio" }, "ruta/detalls": { title: "Detalls", tab: "informacio" },
  "assistencia/formacio": { title: "Formació", tab: "convocatoria" }, "assistencia/musics": { title: "Qui hi va", tab: "convocatoria" }, "assistencia/crew": { title: "Qui hi va", tab: "convocatoria" },
  "facturacio/caixet": { title: "Repartiment", tab: "balanc" }, "facturacio/despeses": { title: "Despeses", tab: "balanc" }, "facturacio/repartiment": { title: "Repartiment", tab: "balanc" },
} as const satisfies Record<string, { title: string; tab: EventTab }>;
export type FormPart = keyof typeof FORM_PARTS;
export const isFormPart = (at: string | undefined): at is FormPart => !!at && Object.hasOwn(FORM_PARTS, at);
// La pestanya de l'esdeveniment que correspon a cada una del formulari.
export const EVENT_TAB: Record<FormTab, EventTab> = { info: "informacio", ruta: "informacio", assistencia: "convocatoria", facturacio: "balanc" };
// Quins apartats pot canviar cadascú, d'entre qui pot obrir el formulari.
export const canEditPart = (can: { form: boolean; riders: boolean; admin: boolean }, at: FormPart) =>
  can.form && (at !== "info/riders" || can.riders) && (!at.startsWith("facturacio/") || can.admin);

// Què demana l'adreça del formulari: la pestanya i, si n'hi ha, l'apartat.
export function formPlace(hash: string): { tab: string; part: string } {
  const at = hash.replace(/^#/, "");
  return { tab: at.split("/")[0], part: isFormPart(at) ? FORM_PARTS[at].title : "" };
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
  dayPending?: boolean; // encara no se n'ha triat el dia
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
    hour: e.hour ?? shownHour(e), city: e.city, venue: e.venue, festaEntitat: e.festaEntitat, noMoney: e.noMoney, dayPending: e.dayPending ?? dayPending(e),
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

// Un bolo que s'acaba de crear: la seva pantalla, el primer cop, diu com s'edita («hint») o, si
// s'ha demanat de continuar editant-lo, n'obre de seguida el formulari («edit»).
let made: { id: string; then: "hint" | "edit" } | null = null;
export const markNewEvent = (id: string, then: "hint" | "edit" = "hint") => { made = { id, then }; };
export function takeNewEvent(id: string): "hint" | "edit" | null { if (made?.id !== id) return null; const { then } = made; made = null; return then; }
