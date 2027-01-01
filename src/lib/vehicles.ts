// Els vehicles del grup: com es diuen i quina icona porten, igual a tot arreu.
import type { Vehicle } from "@/lib/types";
import { normalize } from "@/lib/text";
import { MAX_SEATS } from "@/lib/trips";

type Saved = Partial<Vehicle>;

/** «Renault Trafic blanca». Ara s'escriu tot en un camp (brand); els d'abans tenen el color a part. */
export const vehicleName = (v: Saved): string => [v.brand || v.type, v.color].map((x) => (x || "").trim()).filter(Boolean).join(" ") || "Vehicle";

/** El que es posa en un viatge en triar-lo: el nom i la matrícula. */
export const vehicleLine = (v: Saved): string => [v.brand || v.type, v.color, v.plate].filter(Boolean).join(" · ");

/** La icona surt de les places, i si no se saben, del que digui el nom o el tipus d'abans. */
export function vehicleIcon(v: Saved): "bus" | "car" | "van" {
  const t = normalize([v.type, v.brand].filter(Boolean).join(" "));
  if (/\b(auto|mini|micro)?bus\b|autocar/.test(t) || (v.seats || 0) > 9) return "bus";
  if (/furgo|camio|\bvan\b/.test(t)) return "van";
  return /cotxe|turisme|coche/.test(t) || (v.seats && v.seats <= 5) ? "car" : "van";
}

/** Les places, d'1 a 60. Qualsevol altra cosa és que no se saben. */
export const cleanSeats = (n: unknown): number | undefined => (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_SEATS ? n : undefined);
