import type { MemberPerms, Person } from "./types";
import { normalize } from "./text";

// Permisos per membre, decidits pel gestor o per un admin del grup des de la
// configuració del grup («Membres i permisos»). Per defecte veuen i
// poden crear material (cançons, riders, setlists) però no tocar l'equip,
// crear esdeveniments ni gestionar permisos.
export const DEFAULT_PERMS: MemberPerms = {
  songs: true,
  riders: true,
  setlists: true,
  members: false,
  events: false,
  seeAllEvents: false,
  removeMembers: false,
  perms: false,
  admin: false,
  contacts: false,
  finances: false,
  drive: true,
};

// Tot permès — el gestor del workspace, i qualsevol membre marcat "Admin".
export const ALL_PERMS: MemberPerms = {
  songs: true,
  riders: true,
  setlists: true,
  members: true,
  events: true,
  seeAllEvents: true,
  removeMembers: true,
  perms: true,
  admin: true,
  contacts: true,
  finances: true,
  drive: true,
};

export const PERM_LABELS: { key: keyof MemberPerms; label: string }[] = [
  { key: "songs", label: "Cançons" },
  { key: "riders", label: "Riders" },
  { key: "setlists", label: "Setlists" },
  { key: "drive", label: "Pujar a Documents" },
  { key: "members", label: "Afegir gent" },
  { key: "removeMembers", label: "Treure gent" },
  { key: "events", label: "Editar esdeveniments" },
  { key: "seeAllEvents", label: "Veure tots els esdeveniments" },
  { key: "contacts", label: "Contactes" },
  { key: "finances", label: "Dades econòmiques" },
  { key: "admin", label: "Admin" },
];

// "Admin" ho inclou tot: encara que la resta d'interruptors estiguin
// apagats, un admin pot fer qualsevol cosa dins el grup. I els permisos
// només els toca un admin: "perms" sense "admin" (d'abans) ja no compta.
export function memberPerms(p?: Person | null): MemberPerms {
  const merged: MemberPerms = { ...DEFAULT_PERMS, ...(p?.perms || {}) };
  return merged.admin ? { ...ALL_PERMS } : { ...merged, perms: false };
}

// Els permisos es guarden a la llista on surt la persona: músics o crew.
export function permsIn(band: { members?: Person[] | null; crew?: Person[] | null } | null | undefined, name: string): MemberPerms {
  const is = (p: Person) => normalize(p.name) === normalize(name);
  return memberPerms((band?.members || []).find(is) || (band?.crew || []).find(is));
}

// Quines pestanyes de Grup veu cadascú: Inici i Equip, tothom; la resta, qui
// tingui algun dels permisos que hi toquen.
export type GroupTab = "inici" | "equip" | "cancons" | "documents" | "contactes" | "permisos";
const TAB_NEEDS: Record<GroupTab, (keyof MemberPerms)[]> = {
  inici: [], equip: [], cancons: ["songs", "setlists"], documents: ["riders"], contactes: ["contacts"], permisos: ["admin"],
};
export const groupTabs = (can: MemberPerms): GroupTab[] =>
  (Object.keys(TAB_NEEDS) as GroupTab[]).filter((t) => !TAB_NEEDS[t].length || TAB_NEEDS[t].some((k) => can[k]));
