import type { ExpensePayer } from "./finance";

// Els colors del repartiment. En tons neutres, els que no són cap persona.
export const AGENCY_COLOR = "oklch(var(--agency-l) 0.02 280)", EXPENSES_COLOR = "oklch(var(--expenses-l) 0.02 280)", LEFT_COLOR = "oklch(var(--left-l) 0.015 280)";
export const payoutColor = (i: number) => `oklch(0.7 0.14 ${(i * 47 + 250) % 360})`;

// En què se'n va el caixet sencer, per al gràfic del repartiment. No calcula
// res de nou: agafa els imports de lib/payouts i mira si quadren amb el total.
// - Despeses: les compartides i les del grup, que surten del caixet. Les que
//   paga l'agència ja són a dins de la seva comissió, i les de tercers no hi compten.
// - La comissió surt de dins del caixet (no es cobra a part).
export type FeeParts = { expenses: number; commission: number; people: number; left: number; over: number; whole: number };

const cents = (x: number) => Math.round(x * 100) / 100;

export function feeParts(o: { fee: number; expenses: Record<ExpensePayer, number>; commission: number; people: number[] }): FeeParts {
  const expenses = cents(o.expenses.ambdos + o.expenses.grup), commission = cents(o.commission), people = cents(o.people.reduce((t, n) => t + n, 0));
  const used = cents(expenses + commission + people), gap = cents(o.fee - used);
  // Un cèntim amunt o avall és de l'arrodoniment, no pas diners per repartir.
  return { expenses, commission, people, left: gap > 0.01 ? gap : 0, over: gap < -0.01 ? -gap : 0, whole: Math.max(o.fee, used) };
}

export function feePercent(value: number, fee: number): string {
  if (fee <= 0) return "";
  const p = (value / fee) * 100;
  return (p > 0 && p < 0.1 ? "<0,1" : p.toLocaleString("ca-ES", { maximumFractionDigits: 1 })) + " %";
}
