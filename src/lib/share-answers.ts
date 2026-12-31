import { isActuacioItem, isPlaceItem, isVehicleCount, type RouteSheet } from "./route-sheet";
import { ALL_SHARE_SECTIONS, type ShareSection } from "./share-sections";
import { normalize } from "./text";
import { mainPhaseIndex, withMainStart } from "./event-hour";

// Què ha respost el promotor des del formulari: el camp i quan. Surt de comparar
// com era el bolo abans i després de cada desat: el que ja era a la fitxa, o el
// que hi posi el grup, no hi compta mai.
export type ShareAnswer = { section: ShareSection; label: string; at: string };

export type ShareGig = {
  date: string; time: string; venue: string; city: string; festaEntitat: string;
  kind?: string; canAnnounce: string; announceAfter: string; ticketType: string; address: string; exactTime: string;
  routeSheet: RouteSheet;
};
type Field = { section: ShareSection; label: string; has: Record<string, string> };

// El que hi ha escrit en un camp, sense el que és intern. Un restaurant, tot
// junt: treure'n un no fa que els altres semblin nous.
const INNER = ["id", "label", "phase", "role", "lat", "lon", "placeId", "asText", "noArrival", "hidden", "actuacio", "parking", "plates", "parkingPlates", "stay", "dietes", "status", "highlight", "main", "notes", "counterFileUrl", "counterFileMime"];
function written(item: object): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(item)) {
    if (INNER.includes(k) || v === null || v === undefined) continue;
    if (Array.isArray(v)) {
      for (const m of v) {
        const w = written(m as object);
        if (w.value || w.location || w.arrangedBy) out[k + ":" + JSON.stringify(Object.entries(w).sort())] = "1";
      }
    } else if (String(v).trim()) out[k] = String(v).trim();
  }
  return out;
}

// Tots els camps que el formulari pot omplir, amb els mateixos noms que hi surten.
// L'adreça i l'hora exacta hi són dos cops: compten un sol cop, a Informació general.
export function shareFields(c: ShareGig, sections: string[]): Field[] {
  const rs = c.routeSheet, info = sections.includes("info"), out: Field[] = [], used = new Set<string>();
  const add = (section: ShareSection, name: string, item: object) => {
    let label = name.trim(), n = 1;
    while (used.has(keyOf({ section, label }))) label = `${name.trim()} ${++n}`;
    used.add(keyOf({ section, label }));
    out.push({ section, label, has: written(item) });
  };
  if (info) {
    add("info", "Títol", { v: c.festaEntitat });
    add("info", "Data", { v: c.date });
    add("info", "Hora aproximada", { v: c.time });
    add("info", "Hora exacta", { v: c.exactTime });
    add("info", "Recinte", c.venue === "Sala per determinar" ? {} : { venue: c.venue, city: c.city });
    add("info", "Adreça", { v: c.address });
    add("info", "Es pot anunciar?", { v: c.canAnnounce });
    add("info", "Fins al dia", { v: c.announceAfter });
    add("info", "Tipus d'entrada", { v: c.ticketType });
  }
  for (const it of rs.lloc || []) {
    add("lloc", it.label || "Lloc", isVehicleCount(it) ? { value: it.value }
      : isActuacioItem(it) ? (info ? {} : { address: c.address })
      : isPlaceItem(it) ? { address: it.address, link: it.link } : { value: it.value });
  }
  for (const it of rs.contacts || []) add("contacts", it.role || it.name || "Contacte", { name: it.name, phone: it.phone, company: it.company });
  const times = withMainStart(rs.schedule, c), main = times[mainPhaseIndex(rs.schedule, c)];
  for (const it of times) {
    const own = info && it === main;
    add("schedule", it.phase || "Fase", (it.phase || "").trim() ? { start: own ? "" : it.start, end: it.end } : {});
  }
  for (const it of rs.hospitalitat || []) add("hospitalitat", it.label || "Hospitalitat", it);
  // Les notes del contrarider són de l'agència: hi compta el document.
  for (const it of rs.tecnic || []) add("tecnic", it.label || "Detall tècnic", normalize(it.label || "").trim() === "contra rider" ? { ...it, value: "" } : it);
  add("tecnic", "Detalls", { v: rs.llocNotes });
  return out;
}

const keyOf = (f: { section: string; label: string }) => f.section + "\n" + normalize(f.label).trim();

// Les respostes d'un enllaç després d'un desat. "added": si s'hi ha afegit alguna
// dada. Un camp que s'ha tornat a deixar buit deixa de comptar.
export function nextAnswers(prev: ShareAnswer[], before: Field[], after: Field[], at: string): { answers: ShareAnswer[]; added: boolean } {
  const was = new Map(before.map((f) => [keyOf(f), f.has])), is = new Map(after.map((f) => [keyOf(f), f.has]));
  const added = after.filter((f) => { const old = was.get(keyOf(f)) || {}; return Object.entries(f.has).some(([k, v]) => old[k] !== v); });
  const news = new Set(added.map(keyOf));
  const emptied = (a: ShareAnswer) => { const k = keyOf(a), old = was.get(k); return !!old && Object.keys(old).length > 0 && !Object.keys(is.get(k) || {}).length; };
  return { answers: [...prev.filter((a) => !news.has(keyOf(a)) && !emptied(a)), ...added.map((f) => ({ section: f.section, label: f.label, at }))], added: added.length > 0 };
}

// Com ve de la base de dades.
export function cleanAnswers(v: unknown): ShareAnswer[] {
  return Array.isArray(v) ? v.filter((a) => a && ALL_SHARE_SECTIONS.includes(a.section) && typeof a.label === "string" && typeof a.at === "string") : [];
}

// Per seccions, en l'ordre del formulari, i només les que tenen alguna resposta.
export function answersBySection(answers: ShareAnswer[]): { key: ShareSection; labels: string[] }[] {
  return ALL_SHARE_SECTIONS.map((key) => ({ key, labels: answers.filter((a) => a.section === key).map((a) => a.label) })).filter((s) => s.labels.length > 0);
}
