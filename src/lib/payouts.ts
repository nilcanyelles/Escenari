import type { Band, Concert, Formation } from "./types";
import type { Transaction, ExpensePayer } from "./finance";
import { calledPeople } from "./callup";
import { normalize } from "./text";

// Aritmètica del repartiment d'un concert, la mateixa que la fitxa del
// gestor (ConcertDetailView) — perquè un músic vegi el que li toca encara
// que el gestor no hagi tocat mai el panell de repartiment (aleshores es
// mostra el repartiment predeterminat que veuria el gestor en obrir-lo).

export const AGENCY_PAYOUT_NAME = "Agència";
export const AGENCY_DEFAULT_PCT = 20;

function round2(x: number): number { return Math.round(x * 100) / 100; }
function toCents(x: number): number { return Math.round(x * 100); }

// Qui paga cada despesa — les d'abans d'existir el camp segueixen el
// criteri antic del concert: "tots dos" si l'agència assumia despeses,
// "grup" si no.
export function expensePayer(t: Transaction, legacyAgencyAssumes: boolean): ExpensePayer {
  const p = t.paidBy;
  if (p === "agencia" || p === "grup" || p === "ambdos" || p === "altre") return p;
  return legacyAgencyAssumes ? "ambdos" : "grup";
}
export function splitExpenses(list: Transaction[], legacyAgencyAssumes: boolean): Record<ExpensePayer, number> {
  const out: Record<ExpensePayer, number> = { agencia: 0, grup: 0, ambdos: 0, altre: 0 };
  list.forEach((t) => { const p = expensePayer(t, legacyAgencyAssumes); out[p] = round2(out[p] + t.amount); });
  return out;
}

export type PayoutSummary = {
  amount: number;
  expenses: Record<ExpensePayer, number>;
  expenseList: { id: string; label: string; amount: number; payer: ExpensePayer }[];
  totalExpenses: number;
  sharedNet: number;
  agencyPct: number;
  agencyAmt: number;
  agencyNet: number;
  bandPool: number;
  // Nom → import (inclou "Agència").
  payouts: Record<string, number>;
  // true si el gestor ja té un repartiment desat; false si és el predeterminat.
  saved: boolean;
};

// Reparteix "pool" entre "names" segons el pes de cadascú (els imports o els
// percentatges d'abans). Qui no en té cap (acaba d'entrar a la convocatòria)
// compta com la mitjana dels altres; sense cap pes, a parts iguals. "fixed" són
// els imports posats a mà, que no es mouen. Tot en cèntims: la suma és exacta.
export function shareOut(names: string[], pool: number, weights: Record<string, number>, fixed: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  const free = names.filter((n) => fixed[n] === undefined);
  names.forEach((n) => { if (fixed[n] !== undefined) out[n] = fixed[n]; });
  const rest = Math.max(0, toCents(pool) - names.reduce((s, n) => s + toCents(fixed[n] || 0), 0));
  const known = free.filter((n) => weights[n] !== undefined);
  const avg = known.length ? known.reduce((s, n) => s + weights[n], 0) / known.length : 0;
  const w = free.map((n) => weights[n] ?? avg), sum = w.reduce((s, x) => s + x, 0);
  const cents = free.map((_, i) => Math.floor((sum > 0 ? w[i] / sum : 1 / free.length) * rest + 1e-6));
  // Els cèntims que sobren de l'arrodoniment, d'un en un entre els que cobren.
  const paid = free.map((_, i) => i).filter((i) => sum <= 0 || w[i] > 0);
  for (let left = rest - cents.reduce((s, x) => s + x, 0), k = 0; left > 0 && paid.length; left--, k++) cents[paid[k % paid.length]]++;
  free.forEach((n, i) => { out[n] = cents[i] / 100; });
  return out;
}

// Els totals d'un bolo: el que se'n va en despeses i comissió, i el que queda per al grup.
function totals(amount: number, expenses: Record<ExpensePayer, number>, agencyPct: number) {
  const sharedNet = Math.max(0, round2(amount - expenses.ambdos)), agencyAmt = round2((agencyPct / 100) * sharedNet);
  return {
    totalExpenses: round2(expenses.agencia + expenses.grup + expenses.ambdos), sharedNet, agencyAmt, agencyNet: round2(agencyAmt - expenses.agencia),
    bandPool: Math.max(0, round2(sharedNet - agencyAmt - expenses.grup)),
  };
}

// El repartiment tornat a quadrar amb el que queda, amb les mateixes proporcions.
export function rescale(m: Pick<PayoutSummary, "bandPool" | "agencyAmt" | "payouts">, names: string[]): Record<string, number> {
  return { ...m.payouts, ...shareOut(names, m.bandPool, m.payouts), [AGENCY_PAYOUT_NAME]: m.agencyAmt };
}

// Com quedaria tot amb una despesa més (o una de menys, amb l'import en negatiu).
export function withExpense(m: PayoutSummary, names: string[], payer: ExpensePayer, amount: number): PayoutSummary {
  const expenses = { ...m.expenses, [payer]: Math.max(0, round2(m.expenses[payer] + amount)) };
  const next = { ...m, expenses, ...totals(m.amount, expenses, m.agencyPct) };
  return { ...next, payouts: next.bandPool === m.bandPool ? { ...m.payouts, [AGENCY_PAYOUT_NAME]: next.agencyAmt } : rescale(next, names) };
}

export function computePayouts(
  concert: Pick<Concert, "attendance" | "substitutes"> & { convocatoriaExcluded?: Record<string, boolean>; amount: number; payouts?: Record<string, number>; agencyPct?: number; agencyAssumesExpenses?: boolean },
  band: Band | null,
  expenseTxs: Transaction[],
  formation?: { formation: Formation; assignments: Record<string, string> } | null,
): PayoutSummary {
  const legacy = concert.agencyAssumesExpenses !== false;
  const expenses = splitExpenses(expenseTxs, legacy);
  const amount = concert.amount || 0;
  const agencyPct = concert.agencyPct ?? AGENCY_DEFAULT_PCT, sums = totals(amount, expenses, agencyPct), { agencyAmt, bandPool } = sums;

  const payouts: Record<string, number> = { ...(concert.payouts || {}) };
  const saved = Object.keys(payouts).some((k) => k !== AGENCY_PAYOUT_NAME);
  if (!saved) {
    const names = calledPeople(band, concert, formation?.formation.slots, formation?.assignments).map((p) => p.name);
    Object.assign(payouts, shareOut(names, bandPool, {})); // sense repartiment desat: a parts iguals
  }
  payouts[AGENCY_PAYOUT_NAME] = agencyAmt;

  return {
    amount, expenses, agencyPct, ...sums, payouts, saved,
    expenseList: expenseTxs.map((t) => ({ id: t.id, label: t.category + (t.notes ? " — " + t.notes : ""), amount: t.amount, payer: expensePayer(t, legacy) })),
  };
}

// El que li toca a una persona (pel nom, sense distingir accents), o null
// si no forma part del repartiment.
export function myPayout(payouts: Record<string, number>, name: string): number | null {
  const key = Object.keys(payouts).find((k) => k !== AGENCY_PAYOUT_NAME && normalize(k) === normalize(name));
  return key !== undefined ? payouts[key] || 0 : null;
}
