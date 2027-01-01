import { bandRoster } from "./roster";
import { instrumentBaseName, instrumentsFor, splitInstruments } from "./tags";
import { normalize } from "./text";
import type { Concert, FormationSlot, Person } from "./types";

// Qui està convocat a un bolo. Amb una formació triada, un músic hi és mentre
// tingui plaça o en pugui ocupar alguna de lliure: d'entrada queden fora els
// que no toquen cap instrument de la formació i, a mesura que s'omple, els que
// sobren. El crew no va per places i no es toca. Tot el que depèn de qui hi va
// (recomptes, desplaçaments, repartiment...) surt d'aquí.
//
// convocatoriaExcluded: true = fora; false = tornat a posar a mà encara que no
// tingui plaça; sense valor = el que toqui segons la formació.

type Excluded = Record<string, boolean>;
type Slots = Pick<FormationSlot, "id" | "instrument">[] | null | undefined;
type Assignments = Record<string, string> | null | undefined;
type Team = { members?: Person[]; crew?: Person[] } | null | undefined;

const same = (a: string, b: string) => normalize(a) === normalize(b);

// El que s'ha marcat que algú farà en un bolo, d'entre el que fa al grup («all»).
// Buit si no s'hi ha dit res.
type Marks = Record<string, string[]> | null | undefined;
export function markedOf(name: string, all: string[], marks: Marks): string[] {
  const on = (marks || {})[name] || [];
  return all.filter((x) => on.some((y) => same(x, y)));
}
// Què toca un músic en un bolo: les places que té a la formació o, si no n'hi ha
// cap de triada, el que s'hi ha marcat. Si no se sap, tot el que toca.
export function playsAt(m: Person, slots: Slots, assignments: Assignments, marks: Marks): string[] {
  const all = instrumentsFor(m);
  const here = slots?.length ? [...new Set(slotPeople(slots, assignments).filter((s) => same(s.name, m.name)).map((s) => s.instrument))] : markedOf(m.name, all, marks);
  return here.length ? here : all;
}

// El que se sap del cert que algú farà en un bolo, per ensenyar-ho amb el nom. Amb una
// formació, les seves places (i, si no en té cap, res); sense, el que s'hi ha marcat o, si
// només sap fer una cosa, aquella. El crew no va per places.
export function doesThere(m: Person, crew: boolean, slots: Slots, assignments: Assignments, marks: Marks): string[] {
  if (!crew && slots?.length) return [...new Set(slotPeople(slots, assignments).filter((s) => same(s.name, m.name)).map((s) => s.instrument))];
  const all = crew ? splitInstruments(m.role) : instrumentsFor(m), marked = markedOf(m.name, all, marks);
  return marked.length || all.length !== 1 ? marked : all;
}
// Si un músic convocat ja ha estat triat per anar-hi. Amb una formació, si hi té plaça o se
// l'ha convocat a mà encara que no en tingui; els altres encara podrien ocupar-ne una.
export function isChosen(name: string, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): boolean {
  return !slots?.length || slotPeople(slots, assignments).some((s) => same(s.name, name)) || (excluded || {})[name] === false;
}

// Qui ocupa cada plaça (només les plenes, i només places que encara existeixen).
export function slotPeople(slots: Slots, assignments: Assignments): { name: string; instrument: string }[] {
  return (slots || []).map((s) => ({ name: ((assignments || {})[s.id] || "").trim(), instrument: s.instrument })).filter((s) => s.name);
}

// Si la formació deixa fora aquest músic: no hi té plaça ni en queda cap de
// lliure d'un instrument seu.
export function leftOut(m: Person, slots: Slots, assignments: Assignments): boolean {
  if (!slots?.length || slotPeople(slots, assignments).some((s) => same(s.name, m.name))) return false;
  const open = slots.filter((s) => !((assignments || {})[s.id] || "").trim());
  return !instrumentsFor(m).some((i) => open.some((s) => same(s.instrument, i)));
}

// Si ja no queda ningú del grup per a un instrument: tots els que el toquen tenen
// plaça o han dit que no hi van. És quan toca recomanar suplents.
export function noOneLeft(team: Team, instrument: string, slots: Slots, assignments: Assignments, attendance: Record<string, string> | null | undefined): boolean {
  const placed = slotPeople(slots, assignments);
  return (team?.members || []).filter((m) => instrumentsFor(m).some((i) => same(i, instrument))).every((m) => (attendance || {})[m.name] === "no" || placed.some((s) => same(s.name, m.name)));
}

// Els noms que queden fora de la convocatòria.
export function excludedNames(team: Team, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): Excluded {
  const out: Excluded = {};
  Object.entries(excluded || {}).forEach(([n, v]) => { if (v) out[n] = true; });
  (team?.members || []).forEach((m) => { if ((excluded || {})[m.name] === undefined && leftOut(m, slots, assignments)) out[m.name] = true; });
  return out;
}

// Posa algú en una plaça i torna com queden totes. En pot tenir més d'una si són
// d'instruments diferents; si en canvia (ve de la plaça «from» o ja en té una del
// mateix instrument), a la que deixa hi va qui hi havia aquí, si la toca.
export function seatPerson(slots: NonNullable<Slots>, assignments: Record<string, string>, slot: string, name: string, plays: (name: string, instrument: string) => boolean, from?: string | null): Record<string, string> {
  const next = { ...assignments }, old = (next[slot] || "").trim(), mine = slots.filter((s) => next[s.id] && same(next[s.id], name));
  if (mine.some((s) => s.id === slot)) return assignments;
  const here = slots.find((s) => s.id === slot), was = mine.find((s) => (from ? s.id === from : !!here && same(s.instrument, here.instrument)));
  if (was) { if (old && plays(old, was.instrument)) next[was.id] = old; else delete next[was.id]; }
  next[slot] = name;
  return next;
}

// El que s'ha de desar quan canvia la formació o qui hi toca. Qui havia quedat
// fora perquè no hi cabia torna si s'allibera una plaça seva; qui s'ha tret a
// mà (n'hi hauria hagut lloc) continua fora. En treure la formació, tothom torna.
type Formation = { slots: Slots; assignments: Assignments };
export function excludedAfterFormation(team: Team, excluded: Excluded, before: Formation, after: Formation): Excluded {
  const next = { ...excluded };
  const inSlots = slotPeople(after.slots, after.assignments);
  const had = slotPeople(before.slots, before.assignments).length > 0;
  (team?.members || []).forEach((m) => {
    const was = leftOut(m, before.slots, before.assignments), now = leftOut(m, after.slots, after.assignments);
    if (inSlots.some((s) => same(s.name, m.name)) || (!after.slots?.length && (had || was))) delete next[m.name];
    else if (next[m.name] === undefined) { if (now) next[m.name] = true; }
    else if (next[m.name] && was && !now) delete next[m.name];
  });
  return next;
}

// Un canvi a la convocatòria: quina formació, qui ocupa unes places («was»: qui hi
// havia, perquè no es trepitgi el que hagi fet algú altre mentrestant) o treure o
// tornar a convocar algú. El navegador l'ensenya a l'acte i el servidor el desa.
export type CallupState = { formationId: string | null; assignments: Record<string, string>; excluded: Excluded };
// «slots»: la formació s'acaba de desar i té aquestes places; qui en tenia una que encara hi és, la conserva.
export type CallupChange = { formation: string | null; slots?: Slots } | { places: { slot: string; was: string; name: string }[] } | { out: string } | { back: string };
export function applyCallup(team: Team, slotsOf: (id: string) => Slots, s: CallupState, change: CallupChange): CallupState | { error: string } {
  const slots = (s.formationId && slotsOf(s.formationId)) || null, before = { slots, assignments: s.assignments };
  const settle = (assignments: Record<string, string>) => excludedAfterFormation(team, s.excluded, before, { slots, assignments });
  if ("formation" in change) {
    if (change.formation === s.formationId && !change.slots) return s;
    const next = change.slots || (change.formation ? slotsOf(change.formation) : null);
    if (change.formation && !next) return { error: "Aquesta formació ja no hi és." };
    const assignments = change.slots ? Object.fromEntries(Object.entries(s.assignments).filter(([id]) => change.slots!.some((x) => x.id === id))) : {};
    return { formationId: change.formation, assignments, excluded: excludedAfterFormation(team, s.excluded, before, { slots: next, assignments }) };
  }
  if ("places" in change) {
    const assignments = { ...s.assignments };
    for (const p of change.places) {
      if (!slots?.some((x) => x.id === p.slot)) return { error: "Aquesta plaça ja no hi és." };
      if (!same(s.assignments[p.slot] || "", p.was)) return { error: "Algú altre acaba de canviar aquesta plaça." };
      if (p.name.trim()) assignments[p.slot] = p.name.trim(); else delete assignments[p.slot];
    }
    return { ...s, assignments, excluded: settle(assignments) };
  }
  if ("out" in change) {
    const assignments = Object.fromEntries(Object.entries(s.assignments).filter(([, n]) => !same(n, change.out)));
    const moved = Object.keys(assignments).length !== Object.keys(s.assignments).length;
    return { ...s, assignments, excluded: { ...(moved ? settle(assignments) : s.excluded), [change.out]: true } };
  }
  const excluded = { ...s.excluded }, m = (team?.members || []).find((x) => same(x.name, change.back));
  if (m && leftOut(m, slots, s.assignments)) excluded[change.back] = false; else delete excluded[change.back];
  return { ...s, excluded };
}

// Quanta gent és la convocatòria. Amb una formació triada, dels músics són les
// seves places, plenes o buides (no tots els que encara en podrien ocupar una),
// i qui s'hi ha tornat a posar a mà sense tenir-ne.
export function callupSize(team: Team, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): { music: number; crew: number; total: number } {
  const members = bandRoster({ members: team?.members || [], crew: [] });
  const roster = bandRoster({ members: team?.members || [], crew: team?.crew || [] });
  const out = excludedNames(team, excluded, slots, assignments);
  const inSlots = slotPeople(slots, assignments);
  const outsiders = new Set(inSlots.filter((s) => !roster.some((p) => same(p.name, s.name))).map((s) => normalize(s.name))).size;
  const crew = roster.slice(members.length).filter((p) => !out[p.name]).length;
  const places = (slots || []).length;
  const called = members.filter((p) => !out[p.name] && isChosen(p.name, excluded, slots, assignments)).length;
  const music = called + outsiders + (places - inSlots.length);
  return { music, crew, total: music + crew };
}

// Qui ha dit que hi va, només dels convocats. Mentre queden places buides hi
// compten tots els que encara en poden ocupar una, i per això poden ser més que
// la convocatòria («6/5»); qui queda desconvocat deixa de comptar.
export function confirmedPeople(team: Team, attendance: Record<string, string> | null | undefined, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): { music: string[]; crew: string[]; all: string[] } {
  const members = bandRoster({ members: team?.members || [], crew: [] });
  const out = excludedNames(team, excluded, slots, assignments);
  const yes = (name: string) => (attendance || {})[name] === "yes";
  const music = members.filter((p) => yes(p.name) && !out[p.name]).map((p) => p.name);
  const crew = bandRoster({ members: team?.members || [], crew: team?.crew || [] }).slice(members.length).filter((p) => yes(p.name) && !out[p.name]).map((p) => p.name);
  return { music, crew, all: [...music, ...crew] };
}

// Els comptadors de la convocatòria: quants han dit que sí i quants n'hi ha
// d'anar, dels músics («4/5») i del crew («0/3»). El de dalt és la suma («4/8»).
export function callupCount(team: Team, attendance: Record<string, string> | null | undefined, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): { yes: number; no: number; total: number; music: { yes: number; total: number }; crew: { yes: number; total: number } } {
  const size = callupSize(team, excluded, slots, assignments);
  const confirmed = confirmedPeople(team, attendance, excluded, slots, assignments);
  const out = excludedNames(team, excluded, slots, assignments);
  const roster = bandRoster({ members: team?.members || [], crew: team?.crew || [] });
  return {
    yes: confirmed.all.length,
    no: roster.filter((p) => !out[p.name] && (attendance || {})[p.name] === "no").length,
    total: size.total,
    music: { yes: confirmed.music.length, total: size.music },
    crew: { yes: confirmed.crew.length, total: size.crew },
  };
}

// Qui hi va de veritat, amb què hi fa: primer els de la formació, després la
// resta de convocats i el crew. Qui ha dit que no hi surt amb el seu suplent,
// i sense suplent no hi surt.
export function calledPeople(
  team: Team,
  c: { attendance?: Record<string, string> | null; substitutes?: Record<string, string> | null; convocatoriaExcluded?: Excluded | null; personRoles?: Marks },
  slots?: Slots, assignments?: Assignments,
): { name: string; roles: string[] }[] {
  const list: { name: string; roles: string[] }[] = [];
  const add = (name: string, role: string) => {
    if (!name) return;
    let row = list.find((p) => same(p.name, name));
    if (!row) { row = { name, roles: [] }; list.push(row); }
    if (role && !row.roles.includes(role)) row.roles.push(role);
  };
  const out = excludedNames(team, c.convocatoriaExcluded, slots, assignments);
  const addPerson = (name: string, role: string) => {
    if (out[name]) return;
    if ((c.attendance || {})[name] !== "no") { add(name, role); return; }
    const sub = ((c.substitutes || {})[name] || "").trim();
    if (sub) { add(sub, role); add(sub, `substitut de ${name}`); }
  };
  const roster = bandRoster({ members: team?.members || [], crew: team?.crew || [] });
  const inSlots = slotPeople(slots, assignments);
  inSlots.forEach((s) => {
    const p = roster.find((x) => same(x.name, s.name));
    if (p) addPerson(p.name, s.instrument); else add(s.name, s.instrument);
  });
  const profile = (p: Person) => (p.instruments?.length ? p.instruments.join(", ") : p.role || "");
  (team?.members || []).filter((m) => !inSlots.some((s) => same(s.name, m.name))).forEach((m) =>
    addPerson(m.name, (slots?.length ? "" : markedOf(m.name, instrumentsFor(m), c.personRoles).join(", ")) || profile(m)));
  // El càrrec de crew d'algú que ja hi va com a músic s'hi suma.
  (team?.crew || []).forEach((p) => addPerson(p.name, markedOf(p.name, splitInstruments(p.role), c.personRoles).join(", ") || profile(p)));
  return list;
}

// Què fa més cadascú al grup: torna la llista amb el que ha fet més vegades al
// davant, i els empats com al perfil. Compta un cop per convocatòria el que se'n
// sap del cert: les places que té a la formació, el que s'hi ha marcat i a qui
// cobreix quan fa de suplent. No hi entren les cancel·lades ni qui ha dit que no.
type Callup = Pick<Concert, "status" | "attendance" | "substitutes" | "convocatoriaExcluded" | "formationId" | "formationAssignments" | "personRoles">;
export function mostDone(team: Team, callups: Callup[], formations: { id: string; slots: Slots }[]): (name: string, does: string[]) => string[] {
  const people = [...(team?.members || []), ...(team?.crew || [])];
  const times = new Map<string, number>(), key = (name: string, what: string) => normalize(name) + "\n" + normalize(instrumentBaseName(what));
  callups.forEach((c) => {
    if (c.status === "cancel·lat") return;
    const did = new Set<string>(), slots = formations.find((f) => f.id === c.formationId)?.slots, placed = slotPeople(slots, c.formationAssignments);
    const add = (person: string, does: string[]) => {
      const name = people.find((p) => same(p.name, person))?.name || person;
      if ((c.convocatoriaExcluded || {})[name]) return;
      const who = (c.attendance || {})[name] === "no" ? ((c.substitutes || {})[name] || "").trim() : name;
      if (who) does.forEach((x) => did.add(key(who, x)));
    };
    placed.forEach((s) => add(s.name, [s.instrument]));
    // Sense res marcat no se sap; però qui cobreix algú fa el que faria aquell.
    const known = (p: Person, all: string[], marks: Marks) => {
      const on = markedOf(p.name, all, marks);
      if (on.length || (c.attendance || {})[p.name] === "no") add(p.name, on.length ? on : all);
    };
    (team?.members || []).filter((m) => !placed.some((s) => same(s.name, m.name))).forEach((m) => known(m, instrumentsFor(m), slots?.length ? null : c.personRoles));
    (team?.crew || []).forEach((p) => known(p, splitInstruments(p.role), c.personRoles));
    did.forEach((k) => times.set(k, (times.get(k) || 0) + 1));
  });
  return (name, does) => {
    const n = new Map(does.map((x) => [x, times.get(key(name, x)) || 0]));
    return [...does].sort((a, b) => n.get(b)! - n.get(a)!);
  };
}

/** A quants esdeveniments ja passats (bolos, assajos, reunions...) ha dit que sí cadascú, per nom normalitzat. */
export function timesAttended(events: { date: string; status?: string; attendance?: Record<string, string> | null }[], today: string): Record<string, number> {
  const n: Record<string, number> = {};
  for (const e of events) {
    if (e.date >= today || e.status === "cancel·lat") continue;
    for (const [name, said] of Object.entries(e.attendance || {})) if (said === "yes") n[normalize(name)] = (n[normalize(name)] || 0) + 1;
  }
  return n;
}

/** Fins on baixa la pantalla en tocar una plaça: la gent que hi pot anar («people»: fins a baix de les
 * primeres files) surt a sota, amb tota la formació a la vista a dalt. Tot, en píxels de la pantalla.
 * «stage»: el requadre; «first» i «last»: de la plaça de més amunt a la de més avall;
 * «list»: on comença la llista; «top» i «bottom»: el tros de pantalla que no tapa res. El que torna és
 * quant s'ha de moure (0: ja es veu tot). */
export function stageMove(at: { stage: number; first: number; last: number; list: number; people: number; top: number; bottom: number }): number {
  // Si la formació i algú de la llista no hi caben alhora (un mòbil de costat), es queda a dalt la línia que diu quina plaça s'ha triat.
  const fits = at.last - at.first <= at.bottom - at.top - 130;
  const most = (fits ? Math.min(at.first - 12, at.list) : at.list - 62) - at.top, whole = Math.min(at.stage - 10 - at.top, most), need = (fits ? Math.max(at.people, at.last) : at.people) - at.bottom;
  if (need <= 0 && most >= 0) return 0;
  return Math.round(Math.min(Math.max(need, whole), most));
}
