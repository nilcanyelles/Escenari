import type { Concert, Invoice } from "./types";

/** El que es preveu facturar en un mes («aaaa-mm»), IVA inclòs: les factures fetes i, dels bolos que encara no en tenen, l'import. */
export function monthBilling(concerts: Concert[], invoices: Invoice[], month: string): number {
  const inMonth = new Map(concerts.filter((c) => c.date.slice(0, 7) === month).map((c) => [c.id, c]));
  const invoiced = new Set(invoices.map((i) => i.concertId));
  const made = invoices.reduce((n, i) => n + (inMonth.has(i.concertId) ? i.amount : 0), 0);
  return [...inMonth.values()].reduce((n, c) => n + (["confirmat", "pendent", "reservat"].includes(c.status) && !invoiced.has(c.id) ? Math.round(c.amount * 1.21) : 0), made);
}
