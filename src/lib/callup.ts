import { bandRoster } from "./roster";
import { normalize } from "./text";
import type { FormationSlot, Person } from "./types";

// Qui està convocat a un bolo. Quan hi ha una formació triada i algú
// assignat a alguna plaça, els músics que no en tenen cap queden fora de la
// convocatòria; el crew no va per places i no es toca. Tot el que depèn de
// qui hi va (recomptes, desplaçaments, repartiment...) surt d'aquí.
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

// Els noms que queden fora de la convocatòria.
export function excludedNames(team: Team, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): Excluded {
  const out: Excluded = {};
  Object.entries(excluded || {}).forEach(([n, v]) => { if (v) out[n] = true; });
  const inSlots = slotPeople(slots, assignments);
  if (inSlots.length) {
    (team?.members || []).forEach((m) => {
      if ((excluded || {})[m.name] === undefined && !inSlots.some((s) => same(s.name, m.name))) out[m.name] = true;
    });
  }
  return out;
}

// El que s'ha de desar quan canvia la formació o qui hi toca. En quedar-se
// sense ningú assignat, tots els músics tornen a estar convocats.
export function excludedAfterFormation(team: Team, excluded: Excluded, slots: Slots, before: Assignments, after: Assignments): Excluded {
  const next = { ...excluded };
  const inSlots = slotPeople(slots, after);
  const had = Object.values(before || {}).some(Boolean);
  (team?.members || []).forEach((m) => {
    if (inSlots.length) {
      if (inSlots.some((s) => same(s.name, m.name))) delete next[m.name];
      else if (next[m.name] !== false) next[m.name] = true;
    } else if (had) delete next[m.name];
  });
  return next;
}

// Quanta gent és la convocatòria: els convocats, els de fora del grup que
// ocupen una plaça i les places que encara són buides. Mentre no s'ha triat
// ningú per a la formació, encara hi són tots.
export function callupSize(team: Team, excluded: Excluded | null | undefined, slots: Slots, assignments: Assignments): { music: number; crew: number; total: number } {
  const members = bandRoster({ members: team?.members || [], crew: [] });
  const roster = bandRoster({ members: team?.members || [], crew: team?.crew || [] });
  const out = excludedNames(team, excluded, slots, assignments);
  const inSlots = slotPeople(slots, assignments);
  const outsiders = new Set(inSlots.filter((s) => !roster.some((p) => same(p.name, s.name))).map((s) => normalize(s.name))).size;
  const crew = roster.slice(members.length).filter((p) => !out[p.name]).length;
  const empty = inSlots.length ? (slots || []).length - inSlots.length : 0;
  const music = members.filter((p) => !out[p.name]).length + outsiders + empty;
  return { music, crew, total: music + crew };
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
