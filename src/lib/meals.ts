import type { HospitalitatItem, RouteSheet, ScheduleItem } from "./route-sheet";
import { mapsLinkIn } from "./maps-url";
import { mapsHrefFor } from "./nav-app";
import { endFor } from "./phase-times";
import { normalize } from "./text";
import { isTime } from "./wheel";

// Els restaurants de Dietes: on es menja, quin àpat i qui ho porta. Es desen a la
// mateixa fila de Dietes. L'hora no s'hi desa mai: és l'inici de la fase del
// mateix nom («Esmorzar», «Dinar» o «Sopar») d'Horaris, una sola dada.
export const MEALS = ["esmorzar", "dinar", "sopar"] as const;
export type MealKind = (typeof MEALS)[number];
export const MEAL_NAMES: Record<MealKind, string> = { esmorzar: "Esmorzar", dinar: "Dinar", sopar: "Sopar" };
export const MEAL_HOURS: Record<MealKind, string> = { esmorzar: "09:00", dinar: "14:00", sopar: "21:00" };

export type MealPlace = {
  id: string;
  value: string; // el nom, l'adreça o un text lliure
  // Triat del cercador o d'un enllaç de Google Maps, com a l'Allotjament.
  location?: string; lat?: number; lon?: number; placeId?: string;
  asText?: boolean; // «Pizzes al camerino»: ni s'ha de comprovar ni té mapa
  meal?: MealKind;
  arrangedBy?: "grup" | "promotor";
  // L'hora d'arribada dels viatges no surt d'aquest àpat (vegeu defaultArrival).
  noArrival?: boolean;
  hidden?: string[]; // només al formulari del promotor (vegeu promoterView)
};

// Quina fila és la de Dietes: la que en porta la marca (es pot dir d'una altra
// manera) o, si cap no la té, la que se'n diu. -1 si s'ha tret.
export function dietesIndex(items: HospitalitatItem[] | undefined | null): number {
  const list = Array.isArray(items) ? items : [], marked = list.findIndex((it) => it?.dietes === true);
  return marked >= 0 ? marked : list.findIndex((it) => it?.dietes === undefined && normalize(it?.label || "").trim() === "dietes");
}

// El que hi ha desat o arriba de fora, posat en net: un per àpat com a màxim.
export function cleanMeals(raw: unknown): MealPlace[] {
  const out: MealPlace[] = [], text = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");
  for (const m of (Array.isArray(raw) ? raw : []) as Partial<MealPlace>[]) {
    if (!m || typeof m !== "object" || out.length === MEALS.length) continue;
    const meal = MEALS.find((k) => k === m.meal && !out.some((o) => o.meal === k)), location = text(m.location).trim();
    let id = text(m.id).slice(0, 40);
    for (let n = out.length + 1; !id || out.some((o) => o.id === id); n++) id = `m${n}`;
    out.push({
      id, value: text(m.value), ...(meal ? { meal } : {}),
      ...(location ? { location, ...(Number.isFinite(m.lat) && Number.isFinite(m.lon) ? { lat: m.lat, lon: m.lon } : {}), ...(text(m.placeId) ? { placeId: text(m.placeId) } : {}) } : {}),
      ...(m.asText === true && !location ? { asText: true } : {}),
      ...(m.arrangedBy === "grup" || m.arrangedBy === "promotor" ? { arrangedBy: m.arrangedBy } : {}),
      ...(m.noArrival === true ? { noArrival: true } : {}),
      ...(Array.isArray(m.hidden) ? { hidden: m.hidden.filter((k) => typeof k === "string") } : {}),
    });
  }
  return out;
}

// ---- El vincle amb Horaris ----
// «Sopar músics» o «Dinar (equip)» també són aquell àpat; «Després de sopar», no.
export const mealOf = (phase?: string): MealKind | undefined => {
  const name = normalize(phase || "").trim();
  return MEALS.find((k) => name === k || (name.startsWith(k) && " ,:/(".includes(name[k.length])));
};
const exactly = (p: ScheduleItem, meal: MealKind) => normalize(p.phase || "").trim() === meal;
// La fase d'un àpat: si n'hi ha més d'una, la que se'n diu sense res més.
const phaseAt = (schedule: ScheduleItem[], meal: MealKind): number => {
  const same = schedule.findIndex((p) => exactly(p, meal));
  return same >= 0 ? same : schedule.findIndex((p) => mealOf(p.phase) === meal);
};
export function mealTime(schedule: ScheduleItem[] | undefined, meal?: MealKind): string {
  const start = meal && (schedule || [])[phaseAt(schedule || [], meal)]?.start;
  return isTime(start) ? start!.slice(0, 5) : "";
}
// L'hora d'un àpat, posada des del restaurant: canvia l'inici de la seva fase. Si
// no hi és, la crea al lloc que li toca per hora, sense inventar-ne la fi. La
// fase no s'esborra mai des d'aquí. "exactTime": l'hora del concert, que no viu a
// la fila (vegeu withLiveConcertStart).
export function withMealTime(schedule: ScheduleItem[], meal: MealKind, time: string, exactTime: string): ScheduleItem[] {
  const at = phaseAt(schedule, meal);
  if (at >= 0) return settleMeals(schedule.map((p, i) => (i === at ? { ...p, start: time, end: p.end ? endFor(time, p.end) : p.end } : p)), exactTime);
  return isTime(time) ? placed(schedule, { phase: MEAL_NAMES[meal], start: time, end: "" }, time, exactTime) : schedule;
}
// Posa una fase al lloc dels horaris que li toca per l'hora.
function placed(schedule: ScheduleItem[], phase: ScheduleItem, time: string, exactTime: string): ScheduleItem[] {
  // De matinada és al final del dia, no al principi.
  const key = (t: string) => (t < "06:00" ? "1" : "0") + t;
  const start = (p: ScheduleItem) => (normalize(p.phase || "").trim() === "concert" ? exactTime || p.start : p.start);
  const timed = schedule.map((p, i) => ({ i, t: start(p) })).filter((x) => isTime(x.t));
  const next = timed.find((x) => key(x.t) > key(time));
  const place = next ? next.i : timed.length ? timed[timed.length - 1].i + 1 : schedule.length;
  return [...schedule.slice(0, place), phase, ...schedule.slice(place)];
}
// Un àpat creat sol neix sense hora, allà on sol anar al llarg del dia. Quan se n'hi
// posa per primer cop, va al lloc que li toca, si ningú no l'ha mogut a mà abans.
export function settleMeals(schedule: ScheduleItem[], exactTime: string): ScheduleItem[] {
  const at = schedule.findIndex((p) => p.auto && isTime(p.start));
  if (at < 0) return schedule;
  const { auto, ...phase } = schedule[at], rest = schedule.filter((_, i) => i !== at);
  return settleMeals(auto === "placed" && mealOf(phase.phase) ? placed(rest, phase, phase.start, exactTime) : schedule.map((p, i) => (i === at ? phase : p)), exactTime);
}
// Creada sola i encara tal com va néixer: és l'única que es pot treure sola.
const untouched = (p: ScheduleItem, meal: MealKind) => !!p.auto && exactly(p, meal) && !p.start && !p.end && !p.highlight && !(p.notes || "").trim();
// Els restaurants que compten: els de Dietes, si s'ha dit que n'hi ha.
export const servedMeals = (it?: HospitalitatItem): MealPlace[] => (it?.included === true ? it.meals || [] : []);
// En triar l'àpat d'un restaurant, la seva fase surt als horaris, sense hora; en
// canviar-lo o treure el restaurant, marxa la que s'havia creat sola i ningú no ha
// omplert. Només mira el que ha canviat entre «before» i «after».
export function withMealPhases(schedule: ScheduleItem[], before: MealPlace[], after: MealPlace[], exactTime: string): ScheduleItem[] {
  const has = (list: MealPlace[], k: MealKind) => list.some((m) => m.meal === k);
  let next = schedule;
  for (const k of MEALS) if (has(before, k) && !has(after, k) && next.some((p) => untouched(p, k))) next = next.filter((p) => !untouched(p, k));
  for (const k of MEALS) if (has(after, k) && !has(before, k) && phaseAt(next, k) < 0) next = placed(next, { phase: MEAL_NAMES[k], start: "", end: "", auto: "placed" }, MEAL_HOURS[k], exactTime);
  return next;
}
// La fase que es queda als horaris en treure el restaurant, per dir-ho abans.
export const phaseLeft = (schedule: ScheduleItem[], meal?: MealKind): string => {
  const p = meal && schedule[phaseAt(schedule, meal)];
  return p && !untouched(p, meal) ? (p.phase || "").trim() : "";
};
const newId = () => "m" + Math.random().toString(36).slice(2, 12);
// Els àpats que hi ha a Horaris i encara no tenen restaurant.
const pending = (schedule: ScheduleItem[], meals: MealPlace[]) =>
  MEALS.filter((k) => schedule.some((p) => mealOf(p.phase) === k) && !meals.some((m) => m.meal === k));
// En marcar el «sí» de Dietes no s'obre cap casella sola: surten els restaurants
// que ja s'havien posat, però no les caselles que van quedar en blanc.
export function filledMeals(meals: MealPlace[]): MealPlace[] {
  return meals.filter((m) => m.value.trim() || m.location || m.arrangedBy || m.noArrival);
}
// «+ Afegir restaurant»: d'entrada, el primer àpat d'Horaris que no en té.
export function newMeal(schedule: ScheduleItem[], meals: MealPlace[]): MealPlace {
  const meal = pending(schedule, meals)[0];
  return { id: newId(), value: "", ...(meal ? { meal } : {}) };
}

// ---- Per ensenyar-los (full de ruta, dia de bolo i viatges) ----
const mealsOf = (rs: Partial<RouteSheet> | null | undefined): MealPlace[] => {
  const it = rs?.hospitalitat?.[dietesIndex(rs?.hospitalitat)];
  return it?.included === true ? cleanMeals(it.meals) : [];
};
// Els que tenen lloc, amb l'àpat, l'hora i l'enllaç al mapa si és una adreça.
export function shownMeals(rs: Partial<RouteSheet> | null | undefined, navApp?: string): { id: string; name: string; time: string; value: string; href: string }[] {
  const order = (m: MealPlace) => (m.meal ? MEALS.indexOf(m.meal) : MEALS.length);
  return mealsOf(rs).filter((m) => m.value.trim()).sort((a, b) => order(a) - order(b)).map((m) => {
    const value = m.value.trim();
    return {
      id: m.id, name: m.meal ? MEAL_NAMES[m.meal] : "Restaurant", time: mealTime(rs?.schedule, m.meal), value,
      href: m.asText ? "" : m.location ? mapsHrefFor(navApp, m.location, m) : mapsLinkIn(value) || mapsHrefFor(navApp, value),
    };
  });
}
// Els que tenen adreça, per anar-hi amb un viatge. Un text lliure («Pizzes al
// camerino») no és cap lloc.
export function mealStops(rs: Partial<RouteSheet> | null | undefined): { goal: MealKind | "restaurant"; name: string; address: string; city: string; lat?: number; lon?: number }[] {
  const order = (m: MealPlace) => (m.meal ? MEALS.indexOf(m.meal) : MEALS.length);
  return mealsOf(rs).filter((m) => m.location && !m.asText && !/^https?:\/\//i.test(m.location)).sort((a, b) => order(a) - order(b))
    .map((m) => ({ goal: m.meal || "restaurant", name: mapsLinkIn(m.value) ? "" : m.value.trim(), address: m.location!, city: "", ...(m.lat != null && m.lon != null ? { lat: m.lat, lon: m.lon } : {}) }));
}
// Els que es poden situar al mapa: amb l'adreça triada, o amb un enllaç enganxat.
// Un nom escrit a mà, sense adreça, no: el cercador el podria posar on no és.
export function mealPins(rs: Partial<RouteSheet> | null | undefined): { id: string; label: string; query: string; link: boolean; lat?: number; lon?: number; placeId?: string }[] {
  const order = (m: MealPlace) => (m.meal ? MEALS.indexOf(m.meal) : MEALS.length);
  return mealsOf(rs).filter((m) => !m.asText).sort((a, b) => order(a) - order(b)).flatMap((m) => {
    const query = m.location || mapsLinkIn(m.value) || "", link = /^https?:\/\//i.test(query);
    if (!query) return [];
    const label = m.meal ? MEAL_NAMES[m.meal] : mapsLinkIn(m.value) ? "Restaurant" : m.value.trim() || "Restaurant";
    return [{ id: m.id, label, query, link, ...(m.lat != null && m.lon != null ? { lat: m.lat, lon: m.lon } : {}), ...(m.placeId ? { placeId: m.placeId } : {}) }];
  });
}
// Els àpats que no compten per a l'hora d'arribada d'aquest bolo.
export const mealsOffArrival = (rs: Partial<RouteSheet> | null | undefined): MealKind[] => mealsOf(rs).flatMap((m) => (m.noArrival && m.meal ? [m.meal] : []));

// ---- El que porta el grup, al formulari del promotor ----
// Si l'allotjament o un restaurant va a càrrec del grup, el promotor només en veu
// el nom: la resta no li arriba ("hidden" diu què hi ha i no veu), i en desar es
// conserva (vegeu keepHidden).
const HOTEL_PRIVATE = ["phone", "location", "lat", "lon", "placeId", "checkIn", "checkOut", "breakfastAvailable", "breakfastTime", "parkingAvailable", "parkingPlates"] as const;
const MEAL_PRIVATE = ["location", "lat", "lon", "placeId", "asText"] as const;
type Owned = { value: string; arrangedBy?: "grup" | "promotor"; hidden?: string[] };
function hide<T extends Owned>(it: T, keys: readonly string[]): T {
  if (it.arrangedBy !== "grup") return it;
  const has = (k: string) => { const v = (it as Record<string, unknown>)[k]; return v !== undefined && v !== null && v !== ""; };
  return { ...(Object.fromEntries(Object.entries(it).filter(([k]) => !keys.includes(k))) as T), hidden: keys.filter(has) };
}
export function promoterView(rs: RouteSheet): RouteSheet {
  return { ...rs, hospitalitat: rs.hospitalitat.map((it) => {
    const own = hide(it, HOTEL_PRIVATE);
    // Si compta per a l'arribada és cosa dels viatges del grup.
    return Array.isArray(it.meals) ? { ...own, meals: it.meals.map(({ noArrival: _, ...m }) => hide(m as MealPlace, MEAL_PRIVATE)) } : own;
  }) };
}
// Un canvi del promotor en un que era del grup i ara porta ell: el que hi escriu
// ja és seu, i un altre nom vol dir un altre lloc.
export function patchOwned<T extends Owned>(it: T, patch: Partial<T>): T {
  const { hidden, ...next } = { ...it, ...patch } as T;
  const left = !it.hidden || (patch.value !== undefined && patch.value !== it.value) ? [] : it.hidden.filter((k) => !(k in patch));
  return (left.length ? { ...next, hidden: left } : next) as T;
}
export function keepHidden<T extends Owned>(cur: T | undefined, sent: T, kind: "hotel" | "meal"): T {
  const { hidden, ...it } = sent;
  if (!cur) return it as T;
  // Mentre el porta el grup, el promotor només pot dir si n'hi ha i qui el porta.
  if (cur.arrangedBy === "grup" && sent.arrangedBy !== "promotor") return { ...cur, ...("included" in sent ? { included: (sent as { included?: boolean }).included } : {}) };
  const keys: readonly string[] = kind === "hotel" ? HOTEL_PRIVATE : MEAL_PRIVATE;
  if (Array.isArray(hidden) && sent.value === cur.value) for (const k of keys) if (hidden.includes(k)) (it as Record<string, unknown>)[k] = (cur as Record<string, unknown>)[k];
  return it as T;
}
export function mergeMeals(cur: MealPlace[] | undefined, sent: unknown): MealPlace[] {
  const had = cur || [];
  const list = cleanMeals(sent).map((m): MealPlace => {
    const c = had.find((x) => x.id === m.id), { noArrival: _, ...it } = keepHidden(c, m, "meal");
    return { ...it, ...(c?.noArrival ? { noArrival: true } : {}) };
  });
  // Els del grup no els pot treure.
  return cleanMeals([...had.filter((c) => c.arrangedBy === "grup" && !list.some((m) => m.id === c.id)), ...list]);
}
