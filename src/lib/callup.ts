import { bandRoster } from "./roster";
import { instrumentBaseName, instrumentsFor } from "./tags";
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
  const placed = (p: Person) => inSlots.some((s) => same(s.name, p.name));
  const called = members.filter((p) => !out[p.name] && (!places || placed(p) || (excluded || {})[p.name] === false)).length;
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
  c: { attendance?: Record<string, string> | null; substitutes?: Record<string, string> | null; convocatoriaExcluded?: Excluded | null },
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
  [...(team?.members || []).filter((m) => !inSlots.some((s) => same(s.name, m.name))), ...(team?.crew || [])].forEach((p) => {
    // El càrrec de crew d'algú que ja hi va com a músic s'hi suma.
    addPerson(p.name, p.instruments?.length ? p.instruments.join(", ") : p.role || "");
  });
  return list;
}

// Què fa més cadascú al grup: torna la llista amb el que ha fet més vegades al
// davant, i els empats com al perfil. Compta un cop per convocatòria el que se'n
// sap del cert: la plaça que té a la formació i a qui cobreix quan fa de suplent.
// No hi entren les cancel·lades ni qui ha dit que no.
type Callup = Pick<Concert, "status" | "attendance" | "substitutes" | "convocatoriaExcluded" | "formationId" | "formationAssignments">;
export function mostDone(team: Team, callups: Callup[], formations: { id: string; slots: Slots }[]): (name: string, does: string[]) => string[] {
  const people = [...(team?.members || []), ...(team?.crew || [])];
  const times = new Map<string, number>(), key = (name: string, what: string) => normalize(name) + "\n" + normalize(instrumentBaseName(what));
  callups.forEach((c) => {
    if (c.status === "cancel·lat") return;
    const did = new Set<string>(), placed = slotPeople(formations.find((f) => f.id === c.formationId)?.slots, c.formationAssignments);
    const add = (person: string, does: string[]) => {
      const name = people.find((p) => same(p.name, person))?.name || person;
      if ((c.convocatoriaExcluded || {})[name]) return;
      const who = (c.attendance || {})[name] === "no" ? ((c.substitutes || {})[name] || "").trim() : name;
      if (who) does.forEach((x) => did.add(key(who, x)));
    };
    placed.forEach((s) => add(s.name, [s.instrument]));
    people.filter((p) => (c.attendance || {})[p.name] === "no" && !placed.some((s) => same(s.name, p.name))).forEach((p) => add(p.name, instrumentsFor(p)));
    did.forEach((k) => times.set(k, (times.get(k) || 0) + 1));
  });
  return (name, does) => {
    const n = new Map(does.map((x) => [x, times.get(key(name, x)) || 0]));
    return [...does].sort((a, b) => n.get(b)! - n.get(a)!);
  };
}
