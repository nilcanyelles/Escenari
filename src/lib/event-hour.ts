import type { ScheduleItem } from "./route-sheet";
import { TIME_PERIOD_REPRESENTATIVE } from "./format";
import { normalize } from "./text";
import { isTime } from "./wheel";

// L'hora d'un esdeveniment. La que es veu surt dels horaris (shownHour). La seva
// pròpia, la de «Concert» o, en un assaig o una reunió, la de la fase que en porta
// el nom, es desa a concerts.exact_time i no a la fila dels horaris: així el
// formulari del promotor, el connector i els horaris canvien una sola dada.
export type HourOf = { kind?: string; time?: string; exactTime?: string };

const MAIN: Record<string, string> = { assaig: "Assaig", reunio: "Reunió", premsa: "Premsa", altre: "Inici" };
export const mainPhaseName = (kind?: string): string => (kind && MAIN[kind]) || "Concert";
const named = (p: { phase?: string }, name: string) => normalize(p.phase || "").trim() === normalize(name);

// Quina fila és la de l'esdeveniment: la que en porta la marca (li poden haver
// canviat el nom), la que se'n diu o, si cap se'n diu, la que ja comença a la seva
// hora («Actuació 22:00»), primer les ressaltades. -1 si no hi és.
export function mainPhaseIndex(schedule: ScheduleItem[] | undefined, c: HourOf): number {
  const list = schedule || [], own = mainPhaseName(c.kind);
  const same = (p: ScheduleItem) => isTime(p.start) && isTime(c.exactTime) && !!(p.phase || "").trim() && p.start.slice(0, 5) === c.exactTime.slice(0, 5);
  for (const is of [
    (p: ScheduleItem) => p.main === true, (p: ScheduleItem) => named(p, own), (p: ScheduleItem) => named(p, "Concert"),
    (p: ScheduleItem) => !!p.highlight && same(p), same,
  ]) { const i = list.findIndex(is); if (i >= 0) return i; }
  return -1;
}

// L'hora que hi ha a la fila mateixa, d'abans que es desés a part. La que només
// representa el tram del dia («Vespre») no l'ha triada ningú: no surt.
const chosen = (start: string | undefined, time?: string) => (start && !(start === time && Object.values(TIME_PERIOD_REPRESENTATIVE).includes(start)) ? start : "");
// En un bolo sense full de ruta, l'hora de «Concert» només pot ser la que hi hagi al
// tram del dia: compta si algú l'hi va posar (els importats d'abans la hi porten), no
// si és la d'un tram ni la que l'app hi posa sola quan no se'n diu cap.
const FILLED = [...Object.values(TIME_PERIOD_REPRESENTATIVE), "20:00", "21:00"];
export const writtenHour = (time?: string): string => (time && !FILLED.includes(time) ? time : "");
export const mainStart = (p: { start?: string } | undefined, c: HourOf): string => c.exactTime || chosen(p?.start, c.time);

// Els horaris amb l'hora de l'esdeveniment posada a la seva fila.
export function withMainStart(schedule: ScheduleItem[] | undefined, c: HourOf): ScheduleItem[] {
  const at = mainPhaseIndex(schedule, c);
  return (schedule || []).map((p, i) => (i === at ? { ...p, start: mainStart(p, c) } : p));
}

// De matinada és al final del dia, no al principi (com momentAt).
export const nightKey = (t: string) => (t < "06:00" ? "1" : "0") + t;

// El mateix i, si hi ha hora i cap fila que la porti, amb la fila: cap hora desada
// no queda amagada. Un assaig o una reunió la porten amb el seu nom, ressaltada.
export function liveSchedule(schedule: ScheduleItem[] | undefined, c: HourOf): ScheduleItem[] {
  const list = withMainStart(schedule, c), at = mainPhaseIndex(schedule, c), name = mainPhaseName(c.kind), gig = name === "Concert";
  if (at >= 0) {
    // Amb el nom d'un altre tipus d'esdeveniment, és que se li ha canviat el tipus.
    const other = ["Concert", ...Object.values(MAIN)].some((n) => n !== name && !(gig && n === "Inici") && named(list[at], n)) && (list[at].main || named(list[at], "Concert"));
    if (!other) return list;
    const { highlight: _, ...row } = list[at], own = { ...row, phase: name, ...(gig ? {} : { highlight: true }) };
    return list.map((p, i) => (i === at ? own : p));
  }
  if (!isTime(c.exactTime)) return list;
  const timed = list.map((p, i) => ({ i, t: p.start })).filter((x) => isTime(x.t));
  const next = timed.find((x) => nightKey(x.t) > nightKey(c.exactTime!)), to = next ? next.i : timed.length ? timed[timed.length - 1].i + 1 : list.length;
  return [...list.slice(0, to), { phase: name, start: c.exactTime, end: "", ...(gig ? {} : { highlight: true }) }, ...list.slice(to)];
}

// L'hora que es veu de l'esdeveniment: la de la fase ressaltada que comença abans;
// si no n'hi ha cap amb hora, la seva. Si és buida, només se'n sap el tram del dia.
export function shownHour(c: HourOf & { routeSheet?: unknown }): string {
  const rows = (c.routeSheet as { schedule?: ScheduleItem[] } | null | undefined)?.schedule;
  const lit = liveSchedule(Array.isArray(rows) ? rows : [], c).filter((p) => p.highlight && isTime(p.start) && (p.phase || "").trim());
  const first = lit.map((p) => p.start.slice(0, 5)).sort((a, b) => nightKey(a).localeCompare(nightKey(b)))[0];
  return first || (c.exactTime || "").slice(0, 5);
}

// ---- Al formulari ----

// Els horaris tal com s'obren: la fila de l'esdeveniment hi és i porta la marca,
// perquè ho continuï sent encara que se li canviï el nom.
export function editSchedule(schedule: ScheduleItem[], c: HourOf): ScheduleItem[] {
  const list = liveSchedule(schedule, c), at = mainPhaseIndex(list, c);
  // Amb hora desada a part, a la fila no n'hi queda cap de vella.
  return list.map(({ main: _, ...p }, i) => (i === at ? { ...p, ...(c.exactTime ? { start: "" } : {}), main: true } : p));
}

// Un canvi a la fila «i»: les files i, si ha canviat, l'hora de l'esdeveniment.
export function patchPhase(schedule: ScheduleItem[], i: number, patch: Partial<ScheduleItem>, c: HourOf): { schedule: ScheduleItem[]; exactTime?: string } {
  const was = mainPhaseIndex(schedule, c), next = schedule.map((p, j) => (j === i ? { ...p, ...patch } : p));
  if (i === was) return { schedule: next.map((p, j) => (j === i && patch.start !== undefined ? { ...p, start: "" } : p)), ...(patch.start !== undefined ? { exactTime: patch.start } : {}) };
  // Se li acaba de posar el nom: la seva hora passa a ser la de l'esdeveniment.
  if (was < 0 && patch.phase !== undefined && mainPhaseIndex(next, c) === i) {
    return { schedule: next.map((p, j) => (j === i ? { ...p, start: "", main: true } : p)), ...(next[i].start ? { exactTime: next[i].start } : {}) };
  }
  return { schedule: next };
}
