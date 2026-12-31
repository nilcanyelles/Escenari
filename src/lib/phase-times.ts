import { isTime, mod } from "./wheel";

// Les hores d'una fase dels horaris: com es posen soles la fi i les fases noves.
// Les fan servir la fitxa i el formulari del promotor, al mòbil i a l'ordinador.
// Mai en obrir un bolo: només quan algú hi canvia una hora.
export const QUARTER = 15;
const LONGEST = 12 * 60; // més de 12 hores vol dir que l'inici ha passat la fi
const DAY = 24 * 60;

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const clock = (min: number) => { const m = mod(min, DAY); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

export const addMinutes = (time: string, by: number): string => (isTime(time) ? clock(minutes(time) + by) : "");
export const isConcertPhase = (p: { phase?: string } | null | undefined): boolean => (p?.phase || "").trim().toLowerCase() === "concert";

// La fi que toca després de posar o canviar l'inici: si no n'hi havia, un quart
// més tard; si n'hi havia, no es mou, tret que la fase passés a durar més de 12
// hores. Una que passa de mitjanit (23:00–01:00) és correcta.
export function endFor(start: string, end: string): string {
  if (!isTime(start)) return end;
  return !isTime(end) || mod(minutes(end) - minutes(start), DAY) > LONGEST ? addMinutes(start, QUARTER) : end;
}
// El botó +15'.
export const laterEnd = (start: string, end: string): string => addMinutes(isTime(end) ? end : start, QUARTER) || end;

// Les hores amb què neix una fase nova: comença quan acaba l'última de la llista.
export function nextPhaseTimes(schedule: { phase?: string; start?: string; end?: string; main?: boolean }[], exactTime: string): { start: string; end: string } {
  const last = schedule[schedule.length - 1];
  const start = [last?.end, last?.main || isConcertPhase(last) ? exactTime || (last?.main ? last.start : "") : last?.start].find(isTime)?.slice(0, 5) || "";
  return { start, end: addMinutes(start, QUARTER) };
}

// ---- La finestra del mòbil, amb la roda d'inici i la de fi (SpanPicker) ----
// Minuts des de les 00:00, sense límit (compten les voltes de la roda); null,
// sense hora. "own" és la fi que hi havia o que s'ha triat: mentre es gira
// l'inici es torna a mirar si val, i en tornar enrere no s'ha perdut.
export type SpanState = { start: number | null; end: number | null; own: number | null; noEnd: boolean };

const fit = (start: number, own: number | null) => (own === null || mod(own - start, DAY) > LONGEST ? start + QUARTER : own);
export const spanStart = (s: SpanState, start: number | null): SpanState =>
  ({ ...s, start, end: s.noEnd ? null : start === null ? s.own : fit(start, s.own) });
export const spanEnd = (s: SpanState, end: number | null): SpanState => ({ ...s, end, own: end, noEnd: end === null });
export function spanLater(s: SpanState): SpanState {
  const from = s.end ?? s.start;
  return from === null ? s : spanEnd(s, from + QUARTER);
}
// "side": quina de les dues caselles s'ha premut. Si és buida, ja surt amb una
// proposta; l'altra es queda com estava.
export function openSpan(start: string, end: string, side: "start" | "end", suggest: string): SpanState {
  const own = isTime(end) ? minutes(end) : null;
  const s: SpanState = { start: isTime(start) ? minutes(start) : null, end: own, own, noEnd: false };
  if (side === "start" && s.start === null) return spanStart(s, minutes(suggest));
  if (side === "end" && s.end === null) return spanEnd(s, s.start === null ? minutes(suggest) : s.start + QUARTER);
  return s;
}
export const spanTimes = (s: SpanState): { start: string; end: string } => ({ start: s.start === null ? "" : clock(s.start), end: s.end === null ? "" : clock(s.end) });
