import { groupTabs, type GroupTab } from "./perms";
import { instrumentsFor, splitInstruments } from "./tags";
import { normalize } from "./text";
import type { MemberPerms, Person } from "./types";
import { SOON } from "./soon";
import { isConcertOver } from "./format";
import { kindOfEvent } from "./event-screen";
import type { IconName } from "@/components/Icon";
import { isIn, paths, placeIn, type GroupPlace } from "./paths";
import { PLACE_NAME } from "./titles";

// Tots els grups d'un compte, tant si els gestiona (són de la seva agència) com
// si hi toca o en és crew, i les pestanyes que hi té a cadascun. Lògica pura:
// la consulta és a my-groups-data.ts i qui ho pinta, a components/shell.

// «manager»: l'agència del grup és la seva, i hi entra amb les pantalles de gestor
// encara que també hi toqui; si no, amb les de músic i els permisos que hi tingui.
export type GroupArea = "manager" | "artist";
/** Un instrument («Baix») o, si «crew», una funció («Mànager»). */
export type Doing = { name: string; crew: boolean };
export type MyGroup = {
  id: string; name: string; logo: string; color1: string;
  area: GroupArea;
  mine: boolean; // hi toca o en forma part de la crew; si no, només és de l'agència
  does: Doing[]; // què hi fa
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

/** Quants n'hi ha de tots els tipus. */
export const allComing = (g: Pick<MyGroup, "coming">) => Object.values(g.coming || {}).reduce((n, x) => n + x, 0);
/** Els grups, pel que tenen per fer: primer els que tenen més esdeveniments; si en tenen els mateixos, com venien. */
export const byActivity = (groups: MyGroup[]) => [...groups].sort((a, b) => allComing(b) - allComing(a));

// El que hi fa una persona, o null si no en forma part. A qui porta l'agència se'l
// posa sol a la crew de tots els grups com a mànager (ensureManagerCrew): això no
// vol dir que en formi part, si no hi està vinculat amb el seu compte.
export function partIn(band: { members?: Person[] | null; crew?: Person[] | null }, name: string, linkedAs = "", autoRoles: string[] = []): Doing[] | null {
  const key = normalize(linkedAs || name).trim();
  if (!key) return null;
  const is = (p: Person) => normalize(p.name).trim() === key;
  const music = (band.members || []).find(is), crew = (band.crew || []).find(is);
  const auto = ["mànager", ...autoRoles].map((r) => normalize(r).trim());
  const crewCounts = !!crew && (!!linkedAs || !auto.includes(normalize(crew.role || "Mànager").trim()));
  if (!music && !crewCounts) return linkedAs ? [] : null;
  return [...(music ? instrumentsFor(music) : []).map((name) => ({ name, crew: false })), ...(crewCounts ? splitInstruments(crew!.role || "Crew") : []).map((name) => ({ name, crew: true }))];
}

export const sectionsFor = (area: GroupArea, perms: MemberPerms) => groupTabs(perms).filter((t) => area === "manager" || t !== "permisos" || perms.admin);

// ---- Quin grup hi ha obert ----

/** On s'és: a un grup, a l'agència (tots els que porta) o, qui no en té cap, a «Tots els grups» (null). */
export type Where = MyGroup | "agencia" | null;

/** El de la cookie, si encara hi és. "" = tots. Sense agència i amb un sol grup, sempre aquell. */
export function currentGroup(groups: MyGroup[], cookie: string, agency = false): string {
  if (groups.length === 1 && !agency) return groups[0].id;
  return groups.some((g) => g.id === cookie) ? cookie : "";
}
/** On s'entra a l'app: a l'últim lloc on s'era (un grup o l'agència) i, si ja no hi és, al primer dels seus grups.
 * «cookie»: undefined si no s'ha triat mai res en aquest aparell; "" si l'últim que es va triar és «Tots els grups». */
export function entryGroup(groups: MyGroup[], cookie: string | undefined, last: string, agency = false): Where {
  if (agency && (cookie === "" || !groups.length)) return "agencia";
  const by = (id?: string) => (id ? groups.find((g) => g.id === id) : undefined);
  return by(cookie) || by(last) || groups.find((g) => g.mine) || groups[0] || null;
}
/** Els grups de l'agència. Els altres són de fora: s'hi toca, però els porta algú altre. */
export const ofAgency = (groups: MyGroup[]) => groups.filter((g) => g.area === "manager");

// ---- La barra de pestanyes ----

export type MainTab = "inici" | "esdeveniments" | "cancons" | "equip" | "recursos" | "estadistiques";
export type TabLink = { key: MainTab; label: string; icon: IconName; href: string; soon?: boolean };
/** De quina pestanya penja cada pantalla del grup: les que no hi són, d'Inici. */
const TAB_OF: Partial<Record<GroupPlace, MainTab>> = { cancons: "cancons", equip: "equip", recursos: "recursos", documents: "recursos", cotxes: "recursos", contactes: "recursos" };
/** Les seccions del grup que van dins de cada pestanya. */
export const TAB_SECTIONS: Partial<Record<MainTab, GroupTab[]>> = { cancons: ["cancons"], equip: ["equip"], recursos: ["documents", "contactes"] };

const section = (group: MyGroup, tab: MainTab) => TAB_SECTIONS[tab]?.find((s) => group.sections.includes(s));

/** Les pestanyes d'un grup, les de l'agència (els seus grups són a l'Inici) o les de «Tots els grups» sense agència. Les que no pot veure no hi surten. */
export function mainTabs(where: Where): TabLink[] {
  const group = where === "agencia" ? null : where, all = where === "agencia"; // l'agència les té totes
  const out: TabLink[] = [], place = (key: "inici" | "cancons" | "equip" | "recursos", icon: IconName) => out.push({ key, label: PLACE_NAME[key], icon, href: paths.home(key) });
  if (where) place("inici", "home");
  out.push({ key: "esdeveniments", label: "Esdeveniments", icon: "calendar", href: paths.events });
  if (where) {
    if (all || section(group!, "cancons")) place("cancons", "music");
    if (all || section(group!, "equip")) place("equip", "users");
    place("recursos", "file"); // Documents, el drive, el veu tothom
  }
  out.push({ key: "estadistiques", label: "Estadístiques", icon: "pie", href: paths.stats, soon: SOON.stats });
  return out;
}

/** La pestanya on s'és, o null en una pantalla personal (perfil, biblioteca…). */
export function tabAt(path: string): MainTab | null {
  const at = (root: string) => isIn(path, root), place = placeIn(path);
  if (at(paths.events) || at(paths.trips)) return "esdeveniments";
  if (at(paths.stats)) return "estadistiques";
  if (place) return TAB_OF[place] || "inici";
  return at(paths.groups) || at(paths.socials) || at(paths.plan) ? "inici" : at(paths.subs) ? "equip" : at(paths.contacts()) ? "recursos" : null;
}

/** La pestanya de la qual s'és a la portada (no en una pantalla de dins). */
export const rootTab = (tabs: TabLink[], path: string): TabLink | undefined => tabs.find((t) => !t.soon && t.href === path);

/** On es va en canviar de grup: a la mateixa pestanya, si hi és; si no, a la primera. */
export function hrefIn(where: Where, tab: MainTab | null): string {
  const tabs = mainTabs(where);
  return (tabs.find((t) => t.key === tab && !t.soon) || tabs[0]).href;
}
