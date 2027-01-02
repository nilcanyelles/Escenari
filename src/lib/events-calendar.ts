import { nightKey, shownHour } from "./event-hour";
import { KIND_ORDER } from "./event-kind";
import { kindOfEvent } from "./event-screen";
import { addDays, capitalize, MONTH_ABBR, MONTH_FULL, WEEKDAY_FULL, WEEKDAY_SHORT } from "./format";
import { dayPending } from "./route-sheet";
import type { Concert } from "./types";
import { dayIso, dayNumber, isDate } from "./wheel";

// El Calendari d'Esdeveniments: quina vista es mira, de quan i amb quin dia triat. Va a l'adreça
// («?vista=mes&dia=2027-01-16», «?vista=any&quan=2028»), per tornar-hi i per compartir-ho.
// Les dates, sempre «aaaa-mm-dd»; les setmanes comencen en dilluns.

export type EventsView = "llista" | "mes" | "setmana" | "any";
/** «at»: un dia qualsevol del que es mira. «day»: el triat; "" = cap. */
export type Place = { view: EventsView; at: string; day: string };
/** Com es pot veure el Calendari; el mes és el que s'obre. */
export const CALENDAR_VIEWS: [EventsView, string][] = [["mes", "Mes"], ["setmana", "Setmana"], ["any", "Any"]];

const isDay = (v: string | null): v is string => isDate(v) && dayIso(dayNumber(v)) === v; // ni el 31 de febrer
const weekday = (day: string) => (new Date(day + "T12:00:00").getDay() + 6) % 7; // dilluns, 0
const monday = (day: string) => addDays(day, -weekday(day));
/** On cau un període: el mes, l'any o, d'una setmana, el seu dilluns. */
const keyOf = (view: EventsView, at: string) => (view === "mes" ? at.slice(0, 7) : view === "any" ? at.slice(0, 4) : monday(at));
/** Un dia d'aquell període: avui, si hi és; si no, el primer (d'una setmana, dijous: diu de quin mes és). */
function dayIn(view: EventsView, key: string, today: string): string {
  if (keyOf(view, today) === key) return today;
  return view === "mes" ? key + "-01" : view === "any" ? key + "-01-01" : addDays(key, 3);
}

/** L'última vista que s'ha mirat en aquest aparell, en una galeta: el servidor ja hi envia la pàgina bona. */
export const VIEW_COOKIE = "escenari_events_view";
const viewOf = (v?: string | null): EventsView | "" => (v === "mes" || v === "setmana" || v === "any" || v === "llista" ? v : v === "calendari" ? "mes" : ""); // «calendari»: com es deia abans
export const seenView = (cookie: string): EventsView => viewOf(new RegExp(`(?:^|;\\s*)${VIEW_COOKIE}=([^;]*)`).exec(cookie)?.[1]) || "llista";

type Query = { get(name: string): string | null };
/** «last»: la que surt si l'adreça no en diu cap. Una guia de l'ajuda i «per confirmar» («?dia=») són de la Llista. */
export function readPlace(q: Query, today: string, last: EventsView = "llista"): Place {
  const view = viewOf(q.get("vista")) || (q.get("ajuda") || q.get("dia") ? "llista" : last);
  if (view === "llista") return { view, at: today, day: "" };
  const dia = q.get("dia"), day = view !== "any" && isDay(dia) ? dia : "", when = (q.get("quan") || "").split("-"), full = [when[0], when[1] || "01", when[2] || "01"].join("-");
  return { view, day, at: day || (isDay(full) ? dayIn(view, keyOf(view, full), today) : today) };
}
/** Els paràmetres de l'adreça d'un lloc, sense tocar els altres que hi hagi. */
export function writePlace(search: string, { view, at, day }: Place, today: string): string {
  const q = new URLSearchParams(search);
  ["vista", "dia", "quan"].forEach((k) => q.delete(k));
  if (view !== "llista") {
    q.set("vista", view);
    if (day) q.set("dia", day);
    else if (keyOf(view, at) !== keyOf(view, today)) q.set("quan", keyOf(view, at));
  }
  return q.size ? "?" + q : "";
}

/** El període d'abans (-1) o el de després (1): sense cap dia triat. */
export function step({ view, at }: Place, n: number, today: string): Place {
  const [y, m] = at.split("-").map(Number), month = y * 12 + m - 1 + n;
  const key = view === "any" ? String(y + n) : view === "mes" ? `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, "0")}` : addDays(monday(at), 7 * n);
  return { view, at: dayIn(view, key, today), day: "" };
}
/** Obrir un mes («2027-01»). */
export const openMonth = (month: string, today: string): Place => ({ view: "mes", at: dayIn("mes", month, today), day: "" });
/** Canviar de vista sense moure's d'on s'és. L'any no té cap dia triat. */
export const switchTo = (place: Place, view: EventsView): Place => ({ ...place, view, day: view === "any" || view === "llista" ? "" : place.day });
/** Tocar un dia el tria; si ja ho era, el deixa. */
export const pick = (place: Place, day: string): Place => ({ ...place, at: day, day: place.day === day ? "" : day });

/** Els set dies de la setmana d'un dia. */
export const weekDays = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(monday(day), i));
/** Els dies que es veuen d'un mes («2027-01»): setmanes senceres, amb els dels mesos del costat. */
export function monthDays(month: string): string[] {
  const out = weekDays(month + "-01");
  while (addDays(out[out.length - 1], 1).startsWith(month)) out.push(...weekDays(addDays(out[out.length - 1], 1)));
  return out;
}
/** El primer dia que es veu. */
export const firstDay = ({ view, at }: Place) => (view === "any" ? at.slice(0, 4) + "-01-01" : view === "mes" ? monthDays(at.slice(0, 7))[0] : monday(at));

/** El que es mira, en dues parts: «Gener» i «2027», «4–10 gen» i «2027», «2027». */
export function titleOfPlace({ view, at }: Place): [string, string] {
  const y = at.slice(0, 4);
  if (view === "any") return [y, ""];
  if (view === "mes") return [capitalize(MONTH_FULL[+at.slice(5, 7) - 1]), y];
  const days = weekDays(at), [a, b] = [days[0], days[6]], d = (x: string) => String(+x.slice(8)), m = (x: string) => MONTH_ABBR[+x.slice(5, 7) - 1];
  return [a.slice(0, 7) === b.slice(0, 7) ? `${d(a)}–${d(b)} ${m(b)}` : `${d(a)} ${m(a)} – ${d(b)} ${m(b)}`, a.slice(0, 4) === b.slice(0, 4) ? b.slice(0, 4) : `${a.slice(0, 4)}–${b.slice(0, 4)}`];
}
export const shortDay = (day: string) => WEEKDAY_SHORT[weekday(day)];
/** «Dissabte 16». */
export const dayName = (day: string) => `${WEEKDAY_FULL[(weekday(day) + 1) % 7]} ${+day.slice(8)}`;
/** «Dissabte 16 de gener»: per a qui ho escolta. */
export const wholeDay = (day: string) => `${dayName(day)} ${/^[ao]/.test(MONTH_FULL[+day.slice(5, 7) - 1]) ? "d'" : "de "}${MONTH_FULL[+day.slice(5, 7) - 1]}`;

export const isOff = (c: { status: string }) => c.status === "cancel·lat";
/** Els esdeveniments de cada dia, per hora i sense els tipus amagats. Els que tenen el dia per decidir no en són de cap. */
export function byDay(concerts: Concert[], hidden: string[] = []): Map<string, Concert[]> {
  const out = new Map<string, Concert[]>();
  const hour = (c: Concert) => nightKey(shownHour(c) || c.time || "");
  concerts.filter((c) => !hidden.includes(kindOfEvent(c)) && !dayPending(c)).forEach((c) => out.set(c.date, [...(out.get(c.date) || []), c]));
  out.forEach((list) => list.sort((a, b) => hour(a).localeCompare(hour(b))));
  return out;
}
/** L'any: com de fort és el color de cada dia, de 0 (el dia que en té menys) a 1 (el que en té més). Una mica
 *  corbat: així els dies amb pocs també es distingeixen quan n'hi ha un amb molts. Si tots en tenen els mateixos, al
 *  mig. Els cancel·lats no hi sumen. */
export function heatScale(days: Concert[][]): (list: Concert[]) => number {
  const count = (list: Concert[]) => list.filter((c) => !isOff(c)).length, all = days.map(count).filter(Boolean), low = Math.min(...all), high = Math.max(...all);
  return (list) => (high > low ? Math.round((Math.max(0, count(list) - low) / (high - low)) ** 0.7 * 100) / 100 : 0.5);
}
/** Els d'un dia, tipus per tipus (els cancel·lats, a part): cada grup és una rodoneta. */
export function marks(list: Concert[]): { off: boolean; list: Concert[] }[] {
  const of = (off: boolean) => KIND_ORDER.map((k) => ({ off, list: list.filter((c) => kindOfEvent(c) === k && isOff(c) === off) }));
  return [...of(false), ...of(true)].filter((m) => m.list.length);
}
/** Les rodonetes d'un dia, al mòbil: primer els tipus amb més d'un, cadascun sol a la seva línia; els altres, junts a sota. */
export const dotLines = (list: Concert[]) => { const all = marks(list); return [...all.filter((m) => m.list.length > 1), ...all.filter((m) => m.list.length === 1)]; };
/** El que mana en un dia amb més d'un: un bolo que es fa; si no n'hi ha cap, el primer que es fa. */
export const chief = (list: Concert[]): Concert | undefined => list.find((c) => kindOfEvent(c) === "bolo" && !isOff(c)) || list.find((c) => !isOff(c)) || list[0];
