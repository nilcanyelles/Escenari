import { cookies } from "next/headers";
import { BAND_COOKIE } from "./band-cookie";
import type { Band, Concert, Invoice } from "./types";

// Grup seleccionat a la barra lateral ("" = tots els grups). Es guarda en una
// cookie perquè totes les pàgines de gestor comparteixin la mateixa selecció.
export async function getSelectedBandId(): Promise<string> {
  const store = await cookies();
  return store.get(BAND_COOKIE)?.value || "";
}

// Valida la selecció contra els grups reals del workspace (una cookie envellida
// no ha de deixar la vista buida). "" = tots: amb agència també hi és, encara que només porti un grup.
export function resolveBandScope(bands: Band[], selectedBandId: string): string {
  return bands.some((b) => b.id === selectedBandId) ? selectedBandId : "";
}

export function scopeConcerts(concerts: Concert[], bandId: string): Concert[] {
  return bandId ? concerts.filter((c) => c.bandId === bandId) : concerts;
}

export function scopeInvoices(invoices: Invoice[], concerts: Concert[], bandId: string): Invoice[] {
  if (!bandId) return invoices;
  const ids: Record<string, boolean> = {};
  concerts.forEach((c) => { if (c.bandId === bandId) ids[c.id] = true; });
  return invoices.filter((i) => ids[i.concertId]);
}
