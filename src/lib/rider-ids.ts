// Riders triats per a un bolo: la llista (rider_ids) o, si encara és buida,
// l'únic que es podia triar abans (rider_id).
export function riderIdsOf(row: { rider_ids?: unknown; rider_id?: string | null }): string[] {
  const list = Array.isArray(row.rider_ids) ? row.rider_ids.filter((x): x is string => typeof x === "string") : [];
  return list.length ? list : row.rider_id ? [row.rider_id] : [];
}
