// Els càlculs del selector de rodes (WheelPicker), sense res de pantalla.
// Cada roda és un comptador que no s'acaba: passar del minut 59 al 00 puja
// una hora i passar de les 23 a les 00 va a l'endemà, i a la inversa.

// El dia, comptat des de l'1 de gener de 1970; "min", els minuts des de les
// 00:00 (pot ser negatiu o passar de 1440: compta les voltes que s'han fet).
export type WheelState = { day: number; min: number };

export const mod = (n: number, m: number) => ((n % m) + m) % m;
const two = (n: number) => String(n).padStart(2, "0");

export const dayNumber = (iso: string) => Math.round(Date.parse(iso + "T00:00:00Z") / 86400000);
export const dayIso = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);
export const isDate = (v: string | null | undefined): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v || "") && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
export const isTime = (v: string | null | undefined): v is string => /^([01]\d|2[0-3]):[0-5]\d/.test(v || "");

export const timeOf = (s: WheelState) => `${two(Math.floor(mod(s.min, 1440) / 60))}:${two(mod(s.min, 60))}`;

export function wheelState(date: string, time: string): WheelState {
  const [h, m] = time.split(":").map(Number);
  return { day: dayNumber(date), min: h * 60 + m };
}

export function stepMinutes(s: WheelState, by: number): WheelState {
  const min = s.min + by;
  return { day: s.day + Math.floor(min / 1440) - Math.floor(s.min / 1440), min };
}

export const stepDays = (s: WheelState, by: number): WheelState => ({ ...s, day: s.day + by });

// El 31 de gener més un mes és l'últim dia de febrer.
export function stepMonths(s: WheelState, by: number): WheelState {
  const d = new Date(s.day * 86400000);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + by;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { ...s, day: Math.round(Date.UTC(y, m, Math.min(d.getUTCDate(), last)) / 86400000) };
}

// L'hora en punt que es proposa quan la casella és buida.
export function roundHour(time: string | null | undefined, plus = 0): string {
  return isTime(time) ? `${two(mod(Number(time.slice(0, 2)) + plus, 24))}:00` : "12:00";
}
