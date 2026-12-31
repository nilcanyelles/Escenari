import { EVENT_TAB, FORM_PARTS, type FormPart, type FormTab } from "./event-preview";
import type { EventTab } from "./event-screen";

// D'on s'ha sortit en obrir el formulari d'un esdeveniment i què s'hi ha fet, per saber on
// s'ha de tornar: on es veu l'última cosa que la persona hi ha tocat; si no ha tocat res i ha
// canviat de pestanya, a l'equivalent; i si no, exactament on era.

export type Left = {
  id: string; tab: EventTab; y: number; // la pestanya que es mirava i l'alçada
  edited?: { part: FormPart; place: string }; // «place»: quin dels llocs
  formTab?: FormTab; // a quina pestanya del formulari ha acabat, si no és la que s'ha obert
};
export type Landing = { tab: EventTab; part: FormPart | ""; place: string; y: number };

let left: Left | null = null;
export const leaveEvent = (l: Left) => { left = l; };
export const leftFrom = (id: string): Left | null => (left?.id === id ? left : null);
export const forgetLeft = (l: Left | null) => { if (left === l) left = null; };
export function noteEdit(id: string, part: FormPart, place = "") { const l = leftFrom(id); if (l) l.edited = { part, place }; }
export function noteFormTab(id: string, tab: FormTab | undefined) { const l = leftFrom(id); if (l) l.formTab = tab; }

/** On s'ha d'anar en tornar del formulari, d'entre les pestanyes que té l'esdeveniment. */
export function landingOf(l: Left, tabs: EventTab[]): Landing {
  const top: Landing = { tab: tabs[0], part: "", place: "", y: 0 };
  if (l.edited) {
    const { tab } = FORM_PARTS[l.edited.part];
    return tabs.includes(tab) ? { tab, ...l.edited, y: 0 } : { ...top, part: "info/dades" };
  }
  if (l.formTab) { const tab = EVENT_TAB[l.formTab]; return tabs.includes(tab) ? { ...top, tab } : top; }
  return tabs.includes(l.tab) ? { ...top, tab: l.tab, y: l.y } : top;
}
