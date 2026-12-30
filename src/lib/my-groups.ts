import { groupTabs, type GroupTab } from "./perms";
import { instrumentsFor } from "./tags";
import { normalize } from "./text";
import type { MemberPerms, Person } from "./types";
import { SOON } from "./soon";
import { isConcertOver } from "./format";
import { kindOfEvent } from "./event-screen";
import type { IconName } from "@/components/Icon";

// Tots els grups d'un compte, tant si els gestiona (són de la seva agència) com
// si hi toca o en és crew, i les pestanyes que hi té a cadascun. Lògica pura:
// la consulta és a my-groups-data.ts i qui ho pinta, a components/shell.

// «manager»: l'agència del grup és la seva, i hi entra amb les pantalles de gestor
// encara que també hi toqui; si no, amb les de músic i els permisos que hi tingui.
export type GroupArea = "manager" | "artist";
export type MyGroup = {
  id: string; name: string; logo: string; color1: string;
  area: GroupArea;
  mine: boolean; // hi toca o en forma part de la crew; si no, només és de l'agència
  role: string;  // què hi fa, p. ex. «Baix, Veu»
  sections: GroupTab[];
  coming?: Record<string, number>; // quants esdeveniments de cada tipus té per fer, dels que pot veure
};
// Quants n'hi ha per fer de cada tipus, sense els cancel·lats ni els acabats.
export function countComing(events: { kind?: string; date: string; time: string }[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) if (!isConcertOver(e.date, e.time)) { const k = kindOfEvent(e); out[k] = (out[k] || 0) + 1; }
  return out;
}
export function sumComing(groups: MyGroup[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const g of groups) for (const [k, n] of Object.entries(g.coming || {})) out[k] = (out[k] || 0) + n;
  return out;
}

export const baseOf = (area: GroupArea) => (area === "manager" ? "" : "/artista");

// El que hi fa una persona, o null si no en forma part. A qui porta l'agència se'l
// posa sol a la crew de tots els grups com a mànager (ensureManagerCrew): això no
// vol dir que en formi part, si no hi està vinculat amb el seu compte.
export function partIn(band: { members?: Person[] | null; crew?: Person[] | null }, name: string, linkedAs = "", autoRoles: string[] = []): { role: string } | null {
  const key = normalize(linkedAs || name).trim();
  if (!key) return null;
  const is = (p: Person) => normalize(p.name).trim() === key;
  const music = (band.members || []).find(is), crew = (band.crew || []).find(is);
  const auto = ["mànager", ...autoRoles].map((r) => normalize(r).trim());
  const crewCounts = !!crew && (!!linkedAs || !auto.includes(normalize(crew.role || "Mànager").trim()));
  if (!music && !crewCounts) return linkedAs ? { role: "" } : null;
  return { role: [music && instrumentsFor(music).join(", "), crewCounts && (crew!.role || "Crew")].filter(Boolean).join(", ") };
}

export const sectionsFor = (area: GroupArea, perms: MemberPerms) => groupTabs(perms).filter((t) => area === "manager" || t !== "permisos" || perms.admin);

// ---- Quin grup hi ha obert ----

/** El de la cookie, si encara hi és. Amb un sol grup, sempre aquell. "" = tots. */
export function currentGroup(groups: MyGroup[], cookie: string): string {
  if (groups.length === 1) return groups[0].id;
  return groups.some((g) => g.id === cookie) ? cookie : "";
}
/** El grup amb què s'entra a l'app: l'últim que es va fer servir i, si ja no hi és, el primer dels seus. */
export function entryGroup(groups: MyGroup[], cookie: string, last: string): MyGroup | null {
  const by = (id: string) => (id ? groups.find((g) => g.id === id) : undefined);
  return by(cookie) || by(last) || groups.find((g) => g.mine) || groups[0] || null;
}

// ---- La barra de pestanyes ----

export type MainTab = "inici" | "esdeveniments" | "cancons" | "equip" | "recursos" | "estadistiques";
export type TabLink = { key: MainTab; label: string; icon: IconName; href: string; soon?: boolean };
/** Les parts de «Recursos» (?tab=…): totes juntes, els riders, els cotxes i els contactes. */
export type ResourceTab = "recursos" | "documents" | "cotxes" | "contactes";
const RESOURCE_TABS = ["recursos", "documents", "cotxes", "contactes"];
/** Les seccions del grup que van dins de cada pestanya. */
export const TAB_SECTIONS: Partial<Record<MainTab, GroupTab[]>> = { cancons: ["cancons"], equip: ["equip"], recursos: ["documents", "contactes"] };

const section = (group: MyGroup, tab: MainTab) => TAB_SECTIONS[tab]?.find((s) => group.sections.includes(s));

/** Les pestanyes d'un grup, o les de «Tots els grups» (null). Les que no pot veure no hi surten. */
export function mainTabs(group: MyGroup | null, all: GroupArea): TabLink[] {
  const base = baseOf(group ? group.area : all), out: TabLink[] = [];
  if (group) out.push({ key: "inici", label: "Inici", icon: "home", href: base + "/grup" });
  out.push({ key: "esdeveniments", label: "Esdeveniments", icon: "calendar", href: base + "/concerts" });
  if (group) for (const [key, label, icon] of [["cancons", "Cançons", "music"], ["equip", "Equip", "users"], ["recursos", "Recursos", "file"]] as [MainTab, string, IconName][]) {
    const s = section(group, key);
    if (s) out.push({ key, label, icon, href: `${base}/grup?tab=${key === "recursos" ? key : s}` });
  }
  out.push({ key: "estadistiques", label: "Estadístiques", icon: "pie", href: base + "/estadistiques", soon: SOON.stats });
  return out;
}

/** La pestanya on s'és, o null en una pantalla personal (perfil, biblioteca, agència…). */
export function tabAt(path: string, tab: string | null): MainTab | null {
  const p = path.replace(/^\/artista(?=\/|$)/, ""), at = (href: string) => p === href || p.startsWith(href + "/");
  if (at("/concerts") || at("/rutes")) return "esdeveniments";
  if (at("/estadistiques")) return "estadistiques";
  if (p === "/grup" && RESOURCE_TABS.includes(tab || "")) return "recursos";
  if (p === "/grup") return (Object.keys(TAB_SECTIONS) as MainTab[]).find((k) => TAB_SECTIONS[k]!.includes(tab as GroupTab)) || "inici";
  return at("/grup") ? "inici" : null;
}

/** La pestanya del costat (1, la següent), si s'és a la portada d'una: des d'una pantalla
 * de dins (la configuració, els riders…) o una de personal no n'hi ha cap. */
export function tabBeside(tabs: TabLink[], path: string, tab: string | null, by: 1 | -1): TabLink | undefined {
  const open = tabs.filter((t) => !t.soon), here = path + (tab ? "?tab=" + tab : ""), i = open.findIndex((t) => t.href === here);
  return i < 0 ? undefined : open[i + by];
}

/** On es va en canviar de grup: a la mateixa pestanya, si hi és; si no, a la primera. */
export function hrefIn(group: MyGroup | null, all: GroupArea, tab: MainTab | null): string {
  const tabs = mainTabs(group, all);
  return (tabs.find((t) => t.key === tab && !t.soon) || tabs[0]).href;
}
