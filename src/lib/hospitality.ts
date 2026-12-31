import { cleanMeals, dietesIndex, filledMeals, MEAL_NAMES, MEALS, withMealPhases, withMealTime, type MealPlace } from "./meals";
import type { HospitalitatItem, RouteSheet } from "./route-sheet";
import { isTime } from "./wheel";

// Afegir un restaurant o l'allotjament des de la pantalla de l'esdeveniment, sense
// obrir el formulari. Es posa a sobre del que hi ha desat en aquell moment: només
// canvia això i la fase de l'àpat a Horaris, que hi surt si no hi era. "time" només
// arriba si s'ha tocat: si no, podria trepitjar la que algú acaba de canviar.

const isHotel = (it: { label?: string }) => ["allotjament", "hotel"].includes((it.label || "").trim().toLowerCase());
export const hotelRow = (rs: RouteSheet): HospitalitatItem | undefined => rs.hospitalitat.find(isHotel);
export const hotelThere = (h?: HospitalitatItem): boolean => !!h && h.included !== false && !!((h.value || "").trim() || (h.location || "").trim());

export function addMeal(rs: RouteSheet, raw: unknown, time: unknown, exactTime: string): RouteSheet | { error: string } {
  const meal = cleanMeals([raw])[0];
  if (!meal?.value.trim()) return { error: "Falta dir on es menja." };
  const at = dietesIndex(rs.hospitalitat), row: HospitalitatItem = rs.hospitalitat[at] || { label: "Dietes", value: "", dietes: true };
  const there = (m: MealPlace) => row.included === true && !!m.value.trim();
  // Una casella del mateix àpat que encara no deia on és el que s'omple.
  const had = row.included === true ? cleanMeals(row.meals) : filledMeals(cleanMeals(row.meals));
  const old = had.find((m) => m.id === meal.id) || had.find((m) => !there(m) && m.meal === meal.meal);
  let rest = had.filter((m) => m !== old);
  if (meal.meal && rest.some((m) => m.meal === meal.meal)) return { error: `Ja hi ha un restaurant per a ${MEAL_NAMES[meal.meal].toLowerCase()}.` };
  if (rest.length >= MEALS.length) rest = rest.filter(there);
  if (rest.length >= MEALS.length) return { error: "Ja hi ha tres restaurants, un per àpat." };
  const next: HospitalitatItem = { ...row, included: true, meals: [...rest, { ...(old?.arrangedBy ? { arrangedBy: old.arrangedBy } : {}), ...meal }] };
  const schedule = withMealPhases(rs.schedule, row.included === true ? had : [], next.meals!, exactTime);
  return {
    ...rs, hospitalitat: at < 0 ? [next, ...rs.hospitalitat] : rs.hospitalitat.map((it, i) => (i === at ? next : it)),
    schedule: meal.meal && (time === "" || isTime(time as string)) ? withMealTime(schedule, meal.meal, time as string, exactTime) : schedule,
  };
}

const TEXTS = ["value", "phone", "location", "placeId", "checkIn", "checkOut", "breakfastTime", "parkingPlates"] as const;
const YES_NO = ["breakfastAvailable", "parkingAvailable"] as const;
export function addHotel(rs: RouteSheet, raw: unknown): RouteSheet | { error: string } {
  const it = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>, now = hotelRow(rs);
  const said: Record<string, unknown> = {};
  for (const k of TEXTS) if (typeof it[k] === "string") said[k] = (it[k] as string).slice(0, 300);
  for (const k of YES_NO) if (typeof it[k] === "boolean") said[k] = it[k];
  if (said.location && Number.isFinite(it.lat) && Number.isFinite(it.lon)) Object.assign(said, { lat: it.lat, lon: it.lon });
  if (it.arrangedBy === "grup" || it.arrangedBy === "promotor") said.arrangedBy = it.arrangedBy;
  const name = String(said.value || "").trim();
  if (!name) return { error: "Falta dir on es dorm." };
  if (now && hotelThere(now) && now.value.trim() !== name) return { error: `Ja hi ha un allotjament: ${now.value.trim() || now.location}. Per canviar-lo, mantén premut l'apartat Hospitalitat.` };
  // El que no arriba és que s'ha buidat; la resta de la fila es conserva.
  const kept = Object.fromEntries(Object.entries(now || { label: "Allotjament" }).filter(([k]) => ![...TEXTS, ...YES_NO, "lat", "lon", "arrangedBy"].includes(k as never)));
  const next = { ...kept, value: name, ...said, included: true } as HospitalitatItem;
  return { ...rs, hospitalitat: now ? rs.hospitalitat.map((x) => (x === now ? next : x)) : [...rs.hospitalitat, next] };
}
