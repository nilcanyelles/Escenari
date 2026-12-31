import { dietesIndex, keepHidden, mergeMeals } from "./meals";
import { isVehicleCount, packLloc, rsItemHasContent, type HospitalitatItem, type LlocItem, type RouteSheet, type ScheduleItem, type TecnicItem } from "./route-sheet";
import { mainPhaseIndex } from "./event-hour";

// Què pot canviar el promotor des del formulari compartit. El que hi ha desat
// mana i, a sobre, s'hi posa només el que li toca:
//  - Lloc: les files i els noms els decideix el grup; ell hi posa l'adreça i
//    quants vehicles.
//  - Horaris: noms i hores. El que el grup ha ressaltat o comentat es conserva.
//  - Hospitalitat i Detalls tècnics: noms, sí/no i detalls. Les matrícules i
//    l'estat del contrarider són cosa de l'agència; l'allotjament i els
//    restaurants a càrrec del grup, també (vegeu keepHidden).
// Les seccions que no arriben es queden com estan.
export function mergePromoterSheet(current: RouteSheet, sent: Partial<RouteSheet>, allowed: string[]): RouteSheet {
  const out: RouteSheet = { ...current };
  const can = (k: string) => allowed.includes(k);
  if (can("lloc") && Array.isArray(sent.lloc)) {
    const from = pair(current.lloc, sent.lloc, (it) => it.label);
    out.lloc = packLloc(current.lloc.map((it, i) => {
      const s = from.back[i] === undefined ? undefined : sent.lloc![from.back[i]];
      if (!s) return it;
      if (isVehicleCount(it)) return { ...it, value: String(s.value ?? "") };
      const place: Partial<LlocItem> = { address: s.address, lat: s.lat, lon: s.lon, placeId: s.placeId };
      return { ...it, ...place };
    }));
  }
  if (can("contacts") && Array.isArray(sent.contacts)) out.contacts = sent.contacts;
  if (can("schedule") && Array.isArray(sent.schedule)) {
    const own = pair(current.schedule, sent.schedule, (it) => it.phase, true).to;
    const main = mainPhaseIndex(current.schedule, {}); // si li canvia el nom, continua sent la de l'esdeveniment
    out.schedule = sent.schedule.map(({ highlight: _, notes: __, main: ___, ...ph }, i): ScheduleItem => {
      const cur = current.schedule[own[i] ?? -1];
      return { ...ph, ...(cur?.highlight ? { highlight: true } : {}), ...(cur?.notes ? { notes: cur.notes } : {}), ...(cur && own[i] === main && (cur.main || cur.phase !== ph.phase) ? { main: true } : {}) };
    });
  }
  const named = <T extends { label: string }>(key: "hospitalitat" | "tecnic", items: T[]) =>
    items.filter((it) => (it.label || "").trim() || rsItemHasContent(key, it)); // una fila sense nom ni res no es guarda
  if (can("hospitalitat") && Array.isArray(sent.hospitalitat)) {
    // Dietes es reconeix per la marca, encara que li hagi canviat el nom.
    const dCur = current.hospitalitat[dietesIndex(current.hospitalitat)], dSent = sent.hospitalitat[dietesIndex(sent.hospitalitat)];
    const own = pair(current.hospitalitat, sent.hospitalitat, (it) => (it === dCur || it === dSent ? "\0dietes" : it.label)).to;
    out.hospitalitat = named("hospitalitat", sent.hospitalitat.map((raw, i): HospitalitatItem => {
      const cur = current.hospitalitat[own[i] ?? -1];
      const { dietes: _, meals: __, ...it } = keepHidden(cur, raw, "hotel");
      return {
        ...it, ...(it.parkingPlates || cur?.parkingPlates ? { parkingPlates: cur?.parkingPlates || "" } : {}),
        ...(cur?.dietes !== undefined ? { dietes: cur.dietes } : {}),
        ...(raw === dSent && Array.isArray(raw.meals) ? { meals: mergeMeals(cur?.meals, raw.meals) } : cur?.meals ? { meals: cur.meals } : {}),
      };
    }));
    // Si hi ha restaurants del grup, no es pot quedar sense la fila.
    const kept = dCur && !own.includes(current.hospitalitat.indexOf(dCur)) ? (dCur.meals || []).filter((m) => m.arrangedBy === "grup") : [];
    if (kept.length) out.hospitalitat.splice(Math.min(current.hospitalitat.indexOf(dCur), out.hospitalitat.length), 0, { ...dCur, meals: kept });
  }
  if (can("tecnic") && Array.isArray(sent.tecnic)) {
    const own = pair(current.tecnic, sent.tecnic, (it) => it.label).to;
    out.tecnic = named("tecnic", sent.tecnic.map((it, i): TecnicItem => {
      const cur = current.tecnic[own[i] ?? -1];
      return (it.label || "").trim().toLowerCase() === "contra rider" && cur ? { ...it, value: cur.value, status: cur.status } : it;
    }));
  }
  if (can("tecnic") && typeof sent.llocNotes === "string") out.llocNotes = sent.llocNotes;
  // Els camps per defecte que ha tret expressament (vegeu normalizeRouteSheet).
  if (sent.removedDefaults) {
    const removed = { ...(current.removedDefaults || {}) } as Record<string, string[]>;
    for (const [k, v] of Object.entries(sent.removedDefaults)) if (k !== "lloc" && can(k) && Array.isArray(v)) removed[k] = [...new Set([...(removed[k] || []), ...v])];
    out.removedDefaults = removed as RouteSheet["removedDefaults"];
  }
  return out;
}

// Quina fila desada és cada fila que arriba: la del mateix nom i, si se li ha
// canviat ("byPlace"), la que era al mateix lloc.
function pair<A, B>(current: A[], sent: B[], name: (it: A | B) => string | undefined, byPlace = false): { to: (number | undefined)[]; back: (number | undefined)[] } {
  const key = (it: A | B) => (name(it) || "").trim().toLowerCase();
  const to: (number | undefined)[] = sent.map(() => undefined), back: (number | undefined)[] = current.map(() => undefined);
  const link = (i: number, j: number) => { to[i] = j; back[j] = i; };
  sent.forEach((it, i) => { const j = current.findIndex((c, n) => back[n] === undefined && key(c) === key(it)); if (j >= 0) link(i, j); });
  if (byPlace) sent.forEach((_, i) => { if (to[i] === undefined && i < current.length && back[i] === undefined) link(i, i); });
  return { to, back };
}
