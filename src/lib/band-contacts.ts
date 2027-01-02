import { normalizeRouteSheet, type RouteSheet } from "./route-sheet";
import { normalize } from "./text";
import type { Band, Concert, Contact } from "./types";

/** Els contactes d'un grup, d'entre tots els de l'agència: els músics i la crew, i qui surti al full de ruta d'algun
 * dels seus esdeveniments («concerts», els d'aquest grup). */
export function contactsIn(band: Band, concerts: Concert[], contacts: Contact[]): Contact[] {
  const names = new Set([...(band.members || []), ...(band.crew || [])].map((p) => normalize(p.name)));
  for (const c of concerts) for (const x of normalizeRouteSheet(c.routeSheet as RouteSheet | null, c).contacts) if (x.name.trim()) names.add(normalize(x.name));
  return contacts.filter((c) => names.has(normalize(c.name)));
}
